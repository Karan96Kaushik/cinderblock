import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AI_CHAT_MAX_MESSAGE_CHARS,
  AI_CHAT_SCHEMA_VERSION,
  applyPlanChangeOps,
  checkOpsScope,
  foldOverflowIntoSummary,
  normalizeChips,
  planChangeCardsFromOps,
  programToCoachContext,
  trimRecentTurns,
  type AiChatMode,
  type ChatTurn,
  type CoachChip,
  type PlanChangeCard,
} from '@/lib/ai-chat'
import {
  AuthRequiredError,
  isAiChatConfigured,
  isReportIssueConfigured,
  reportAiChatIssue,
  requestAiCoach,
} from '@/lib/amplify/ai-functions'
import { writeActiveProgram, getActiveProgram, getActiveProgramId } from '@/lib/active-plan'
import { getDefaultFoundationProgram } from '@/lib/active-plan'
import { createProgramTemplate } from '@/lib/program-json/template'
import { validateProgramDocument, type ProgramDocument, type ProgramIssue } from '@/lib/program-json'
import { pushCloudActiveProgramPlan } from '@/lib/supabase/cloud-sync'
import { readDefaultRunningPlan } from '@/lib/running'
import { assignNextProgramVersion } from '@/lib/program-version'

const STORAGE_PREFIX = 'cinderblock_ai_chat_'

export type AiChatSessionState = {
  sessionId: string
  mode: AiChatMode
  schemaVersion: string
  runningSummary: string
  recentTurns: ChatTurn[]
  programDraft: ProgramDocument
  hasProgramChanges: boolean
  chatHistoryFull: ChatTurn[]
}

export type AiChatUiMessage = {
  id: string
  role: ChatRoleUi
  content: string
  streaming?: boolean
  detail?: string
  changeCards?: PlanChangeCard[]
  chips?: CoachChip[]
  clarification?: { question: string; options: string[] }
}

type ChatRoleUi = 'user' | 'assistant' | 'system'

type TurnCheckpoint = {
  session: AiChatSessionState
  messages: AiChatUiMessage[]
  programBeforeTurn: ProgramDocument
  turnOps: PlanChangeCard[]
}

function storageKey(sessionId: string) {
  return `${STORAGE_PREFIX}${sessionId}`
}

function createSessionId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `ai-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function isChatTurn(value: unknown): value is ChatTurn {
  if (!value || typeof value !== 'object') return false
  const turn = value as ChatTurn
  return (
    (turn.role === 'user' || turn.role === 'assistant') && typeof turn.content === 'string'
  )
}

function isProgramDocument(value: unknown): value is ProgramDocument {
  const validated = validateProgramDocument(value)
  return validated.ok
}

function migrateSession(
  parsed: Record<string, unknown>,
  mode: AiChatMode,
  currentProgram?: ProgramDocument | null,
): AiChatSessionState | null {
  if (parsed.schemaVersion === AI_CHAT_SCHEMA_VERSION && isProgramDocument(parsed.programDraft)) {
    return parsed as unknown as AiChatSessionState
  }

  const baseProgram =
    mode === 'create'
      ? createProgramTemplate({ name: 'New program' })
      : currentProgram ?? getDefaultFoundationProgram()

  if (typeof parsed.sessionId !== 'string') return null
  const chatMode = parsed.mode === 'edit' || parsed.mode === 'discuss' || parsed.mode === 'create'
    ? parsed.mode
    : mode

  return {
    sessionId: parsed.sessionId,
    mode: chatMode,
    schemaVersion: AI_CHAT_SCHEMA_VERSION,
    runningSummary: typeof parsed.runningSummary === 'string' ? parsed.runningSummary : '',
    recentTurns: Array.isArray(parsed.recentTurns) ? parsed.recentTurns.filter(isChatTurn) : [],
    programDraft: baseProgram,
    hasProgramChanges: false,
    chatHistoryFull: Array.isArray(parsed.chatHistoryFull)
      ? parsed.chatHistoryFull.filter(isChatTurn)
      : [],
  }
}

function isValidSessionState(value: unknown): value is AiChatSessionState {
  if (!value || typeof value !== 'object') return false
  const state = value as AiChatSessionState
  return (
    typeof state.sessionId === 'string' &&
    (state.mode === 'create' || state.mode === 'edit' || state.mode === 'discuss') &&
    typeof state.runningSummary === 'string' &&
    typeof state.hasProgramChanges === 'boolean' &&
    Array.isArray(state.recentTurns) &&
    state.recentTurns.every(isChatTurn) &&
    Array.isArray(state.chatHistoryFull) &&
    state.chatHistoryFull.every(isChatTurn) &&
    isProgramDocument(state.programDraft)
  )
}

function loadSession(
  sessionId: string,
  mode: AiChatMode,
  currentProgram?: ProgramDocument | null,
): AiChatSessionState | null {
  try {
    const raw = localStorage.getItem(storageKey(sessionId))
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (isValidSessionState(parsed)) return parsed
    if (parsed && typeof parsed === 'object') {
      return migrateSession(parsed as Record<string, unknown>, mode, currentProgram)
    }
    return null
  } catch {
    return null
  }
}

function persistSession(state: AiChatSessionState) {
  try {
    localStorage.setItem(storageKey(state.sessionId), JSON.stringify(state))
  } catch {
    // Ignore quota / private-mode failures.
  }
}

function slugProgramId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  return `ai-${slug || 'plan'}-${Date.now()}`
}

function initialProgram(mode: AiChatMode, currentProgram?: ProgramDocument | null): ProgramDocument {
  if (mode === 'create') {
    return createProgramTemplate({ name: 'New program' })
  }
  return structuredClone(currentProgram ?? getDefaultFoundationProgram())
}

export type UseWorkoutAIChatOptions = {
  mode: AiChatMode
  currentProgram?: ProgramDocument | null
  userId: string | null
  sessionId?: string
}

export type SaveDraftResult =
  | { ok: true; plan: ProgramDocument; programId: string }
  | {
      ok: false
      reason: 'validation_failed' | 'client_validation_failed' | 'scope_rejected' | 'auth'
      message: string
      validatorErrors?: ProgramIssue[]
    }

export function useWorkoutAIChat(options: UseWorkoutAIChatOptions) {
  const { mode, currentProgram, userId } = options
  const [session, setSession] = useState<AiChatSessionState>(() => {
    const sessionId = options.sessionId ?? createSessionId()
    const existing =
      typeof window !== 'undefined' ? loadSession(sessionId, mode, currentProgram) : null
    if (existing) return existing

    return {
      sessionId,
      mode,
      schemaVersion: AI_CHAT_SCHEMA_VERSION,
      runningSummary: '',
      recentTurns: [],
      programDraft: initialProgram(mode, currentProgram),
      hasProgramChanges: false,
      chatHistoryFull: [],
    }
  })

  const [messages, setMessages] = useState<AiChatUiMessage[]>(() => {
    if (session.chatHistoryFull.length === 0) return []
    return session.chatHistoryFull.map((turn, index) => ({
      id: `hist-${index}`,
      role: turn.role,
      content: turn.content,
    }))
  })

  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isReporting, setIsReporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needsReauth, setNeedsReauth] = useState(false)
  const [reportSentId, setReportSentId] = useState<string | null>(null)
  const [hardFailure, setHardFailure] = useState<{
    validatorErrors?: ProgramIssue[]
    message: string
  } | null>(null)
  const [checkpoint, setCheckpoint] = useState<TurnCheckpoint | null>(null)

  const abortRef = useRef<AbortController | null>(null)
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  const baselineProgramRef = useRef(initialProgram(mode, currentProgram))

  useEffect(() => {
    persistSession(session)
  }, [session])

  // The active plan can arrive after mount (e.g. a full page load starts on the default
  // program). Follow it while the coach has no unsaved edits, so we never edit a stale plan.
  const draftIsStale =
    mode !== 'create' &&
    !!currentProgram &&
    !isLoading &&
    !session.hasProgramChanges &&
    JSON.stringify(session.programDraft) !== JSON.stringify(currentProgram)

  useEffect(() => {
    if (!draftIsStale || !currentProgram) return
    baselineProgramRef.current = structuredClone(currentProgram)
    setCheckpoint(null)
    setSession((prev) =>
      prev.hasProgramChanges ? prev : { ...prev, programDraft: structuredClone(currentProgram) },
    )
  }, [draftIsStale, currentProgram])

  const updateSession = useCallback((patch: Partial<AiChatSessionState>) => {
    setSession((prev) => ({ ...prev, ...patch }))
  }, [])

  const sendMessage = useCallback(
    async (rawMessage: string): Promise<boolean> => {
      const newMessage = rawMessage.trim()
      if (!newMessage || isLoading || isSaving) return false

      if (newMessage.length > AI_CHAT_MAX_MESSAGE_CHARS) {
        setError(
          `Message is too long (${newMessage.length} characters, max ${AI_CHAT_MAX_MESSAGE_CHARS}). Try splitting it up.`,
        )
        return false
      }

      if (!isAiChatConfigured()) {
        setError('AI chat is not configured yet. Deploy Amplify sandbox to get function URLs.')
        return false
      }

      setError(null)
      setNeedsReauth(false)
      setHardFailure(null)
      setReportSentId(null)

      const programBeforeTurn = structuredClone(session.programDraft)
      const undoSnapshot: TurnCheckpoint = {
        session: structuredClone(session),
        messages: messagesRef.current.map((message) => ({ ...message })),
        programBeforeTurn,
        turnOps: [],
      }

      const userTurn: ChatTurn = { role: 'user', content: newMessage }
      const nextHistory = [...session.chatHistoryFull, userTurn]
      const withUser = [...session.recentTurns, userTurn]
      const trimmed = trimRecentTurns(withUser)
      let runningSummary = foldOverflowIntoSummary(session.runningSummary, trimmed.overflow)

      const programContext = programToCoachContext(session.programDraft)

      setMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', content: newMessage },
        { id: `a-${Date.now()}`, role: 'assistant', content: '', streaming: true },
      ])

      setIsLoading(true)
      const controller = new AbortController()
      abortRef.current = controller

      try {
        const reply = await requestAiCoach({
          mode: session.mode,
          runningSummary,
          programContext,
          recentTurns: trimmed.recentTurns.slice(0, -1),
          newMessage,
          signal: controller.signal,
        })

        if (reply.runningSummary?.trim()) {
          runningSummary = reply.runningSummary.trim()
        }

        let nextProgram = session.programDraft
        let hasProgramChanges = session.hasProgramChanges
        const changeCards = planChangeCardsFromOps(reply.changes, `turn-${Date.now()}`)
        undoSnapshot.turnOps = changeCards

        const scope = checkOpsScope({
          mode: session.mode,
          userMessage: newMessage,
          changes: reply.changes,
        })

        let scopeMessage: string | null = null
        if (!scope.ok && reply.changes.length > 0) {
          scopeMessage = `${scope.reason}\n\n${scope.extraChanges.map((line) => `- ${line}`).join('\n')}`
          nextProgram = programBeforeTurn
        } else if (reply.changes.length > 0) {
          const applied = applyPlanChangeOps(programBeforeTurn, reply.changes)
          if (!applied.ok) {
            scopeMessage = applied.issues.map((issue) => issue.message).join('\n')
            nextProgram = programBeforeTurn
          } else {
            nextProgram = applied.program
            hasProgramChanges = true
          }
        }

        const assistantTurn: ChatTurn = { role: 'assistant', content: reply.say }
        const afterAssistant = [...trimmed.recentTurns, assistantTurn]
        const finalTrim = trimRecentTurns(afterAssistant)
        runningSummary = foldOverflowIntoSummary(runningSummary, finalTrim.overflow)

        updateSession({
          runningSummary,
          recentTurns: finalTrim.recentTurns,
          programDraft: nextProgram,
          hasProgramChanges,
          chatHistoryFull: [...nextHistory, assistantTurn],
        })

        setMessages((prev) => {
          const copy = [...prev]
          const last = copy[copy.length - 1]
          if (last?.role === 'assistant') {
            copy[copy.length - 1] = {
              ...last,
              content: reply.say,
              streaming: false,
              detail: reply.detail,
              changeCards:
                scope.ok && reply.changes.length > 0 ? changeCards : undefined,
              chips: normalizeChips(reply.chips),
              clarification: reply.needsClarification,
            }
          }
          if (scopeMessage) {
            copy.push({
              id: `sys-${Date.now()}`,
              role: 'system',
              content: scopeMessage,
            })
          }
          return copy
        })

        if (!scopeMessage) {
          setCheckpoint(undoSnapshot)
        }
        return true
      } catch (err) {
        if (err instanceof AuthRequiredError) {
          setNeedsReauth(true)
          setError(err.message)
        } else if ((err as { name?: string })?.name === 'AbortError') {
          setError('Message cancelled.')
        } else {
          setError(err instanceof Error ? err.message : 'AI chat failed')
        }
        setMessages((prev) => {
          const copy = [...prev]
          const last = copy[copy.length - 1]
          if (last?.role === 'assistant') copy.pop()
          const maybeUser = copy[copy.length - 1]
          if (maybeUser?.role === 'user' && maybeUser.content === newMessage) copy.pop()
          return copy
        })
        return false
      } finally {
        setIsLoading(false)
        abortRef.current = null
      }
    },
    [isLoading, isSaving, session, updateSession],
  )

  const canSave =
    session.hasProgramChanges && validateProgramDocument(session.programDraft).ok && !isLoading && !isSaving

  const saveDraft = useCallback(async (): Promise<SaveDraftResult> => {
    if (!canSave) {
      return { ok: false, reason: 'validation_failed', message: 'Plan is not ready to save yet.' }
    }
    if (!userId) {
      setNeedsReauth(true)
      return { ok: false, reason: 'auth', message: 'Sign in to save your plan.' }
    }

    setIsSaving(true)
    setError(null)
    setHardFailure(null)

    try {
      const clientValidation = validateProgramDocument(session.programDraft)
      if (!clientValidation.ok) {
        const failure = {
          validatorErrors: clientValidation.issues,
          message: 'The program draft failed validation.',
        }
        setHardFailure(failure)
        return {
          ok: false,
          reason: 'validation_failed',
          message: failure.message,
          validatorErrors: clientValidation.issues,
        }
      }

      const recentUser = session.chatHistoryFull
        .filter((turn) => turn.role === 'user')
        .slice(-4)
        .map((turn) => turn.content)
      const lastUser = recentUser[recentUser.length - 1] ?? ''
      const scope = checkOpsScope({
        mode: session.mode,
        userMessage: lastUser,
        changes: [],
        recentUserMessages: recentUser,
      })
      if (!scope.ok && session.mode === 'discuss') {
        const validatorErrors: ProgramIssue[] = [
          {
            severity: 'error',
            path: 'scope',
            code: 'overreach',
            message: scope.reason,
          },
        ]
        const failure = { validatorErrors, message: scope.reason }
        setHardFailure(failure)
        return { ok: false, reason: 'scope_rejected', message: scope.reason, validatorErrors }
      }

      const isCreate = session.mode === 'create'
      const programId = isCreate
        ? slugProgramId(clientValidation.data.name)
        : getActiveProgramId()
      const previous = isCreate ? null : getActiveProgram()
      const versionedProgram = assignNextProgramVersion(clientValidation.data, previous)

      writeActiveProgram(programId, versionedProgram)
      await pushCloudActiveProgramPlan(
        userId,
        {
          programId,
          program: versionedProgram,
          running: readDefaultRunningPlan(),
        },
        { source: 'ai-chat', note: `Saved from AI ${session.mode}` },
      )

      updateSession({ hasProgramChanges: false, programDraft: versionedProgram })
      baselineProgramRef.current = structuredClone(versionedProgram)
      setCheckpoint(null)

      return { ok: true, plan: versionedProgram, programId }
    } catch (err) {
      if (err instanceof AuthRequiredError) {
        setNeedsReauth(true)
        return { ok: false, reason: 'auth', message: err.message }
      }
      const message = err instanceof Error ? err.message : 'Save failed'
      setError(message)
      return { ok: false, reason: 'validation_failed', message }
    } finally {
      setIsSaving(false)
    }
  }, [canSave, session, updateSession, userId])

  const undoChangeCard = useCallback(
    (messageId: string, cardId: string) => {
      if (!checkpoint) return

      let nextCards: PlanChangeCard[] | undefined
      setMessages((prev) =>
        prev.map((message) => {
          if (message.id !== messageId || !message.changeCards) return message
          const cards = message.changeCards.map((card) =>
            card.id === cardId ? { ...card, accepted: false } : card,
          )
          nextCards = cards
          return { ...message, changeCards: cards }
        }),
      )

      const acceptedOps =
        nextCards?.filter((card) => card.accepted).map((card) => card.op) ?? []

      const next =
        acceptedOps.length > 0
          ? applyPlanChangeOps(checkpoint.programBeforeTurn, acceptedOps)
          : { ok: true as const, program: checkpoint.programBeforeTurn }
      if (!next.ok) return

      updateSession({
        programDraft: next.program,
        hasProgramChanges:
          acceptedOps.length > 0 ||
          JSON.stringify(next.program) !== JSON.stringify(baselineProgramRef.current),
      })
    },
    [checkpoint, updateSession],
  )

  const acceptChangeCard = useCallback(
    (messageId: string, cardId: string) => {
      if (!checkpoint) return

      let nextCards: PlanChangeCard[] | undefined
      setMessages((prev) =>
        prev.map((message) => {
          if (message.id !== messageId || !message.changeCards) return message
          const cards = message.changeCards.map((card) =>
            card.id === cardId ? { ...card, accepted: true } : card,
          )
          nextCards = cards
          return { ...message, changeCards: cards }
        }),
      )

      const acceptedOps = nextCards?.filter((card) => card.accepted).map((card) => card.op) ?? []

      const applied = applyPlanChangeOps(checkpoint.programBeforeTurn, acceptedOps)
      if (!applied.ok) return

      updateSession({
        programDraft: applied.program,
        hasProgramChanges: true,
      })
    },
    [checkpoint, updateSession],
  )

  const reportIssue = useCallback(async () => {
    if (!hardFailure || !isReportIssueConfigured()) return
    setIsReporting(true)
    setError(null)
    try {
      const result = await reportAiChatIssue({
        chatHistoryFull: session.chatHistoryFull,
        plaintextDraft: programToCoachContext(session.programDraft),
        runningSummary: session.runningSummary,
        jsonAttempts: [],
        validatorErrors: hardFailure.validatorErrors ?? [],
        schemaVersion: AI_CHAT_SCHEMA_VERSION,
      })
      setReportSentId(result.reportId)
    } catch (err) {
      if (err instanceof AuthRequiredError) {
        setNeedsReauth(true)
        setError(err.message)
      } else {
        setError(err instanceof Error ? err.message : 'Failed to send report')
      }
    } finally {
      setIsReporting(false)
    }
  }, [hardFailure, session])

  const cancelStream = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const canRevert = Boolean(checkpoint) && !isLoading && !isSaving

  const revertLastChanges = useCallback(() => {
    if (!checkpoint || isLoading || isSaving) return
    setSession(checkpoint.session)
    setMessages(checkpoint.messages)
    setCheckpoint(null)
    setError(null)
    setHardFailure(null)
    setReportSentId(null)
  }, [checkpoint, isLoading, isSaving])

  return {
    session,
    messages,
    isStreaming: isLoading,
    isJudging: false,
    isSaving,
    isReporting,
    error,
    needsReauth,
    hardFailure,
    reportSentId,
    canSave,
    canRevert,
    sendMessage,
    saveDraft,
    reportIssue,
    cancelStream,
    revertLastChanges,
    undoChangeCard,
    acceptChangeCard,
    configured: isAiChatConfigured(),
  }
}