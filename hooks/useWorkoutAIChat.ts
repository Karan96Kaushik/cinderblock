import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AI_CHAT_MAX_MESSAGE_CHARS,
  AI_CHAT_SCHEMA_VERSION,
  applyPlanChangeOps,
  calmReply,
  describeAppliedEdits,
  evaluateCoachReply,
  foldOverflowIntoSummary,
  normalizeChips,
  noteOutcome,
  planChangeCardsFromOps,
  presentCoachReply,
  programToCoachContext,
  trimRecentTurns,
  type AiChatMode,
  type ChatTurn,
  type CoachChip,
  type EditState,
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
  /** The coach's reservation about something it did as asked. */
  advice?: string
  /** What happened to this reply's edits, and what was left out. */
  editState?: EditState
  note?: string
  /** Unsaved edits from earlier replies existed when this reply arrived. */
  hadDraft?: boolean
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
      reason: 'validation_failed' | 'client_validation_failed' | 'auth'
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
        const rawReply = await requestAiCoach({
          mode: session.mode,
          runningSummary,
          programContext,
          recentTurns: trimmed.recentTurns.slice(0, -1),
          newMessage,
          signal: controller.signal,
        })
        const reply = calmReply(rawReply, newMessage)

        const outcome = evaluateCoachReply({
          mode: session.mode,
          userMessage: newMessage,
          recentTurns: trimmed.recentTurns.slice(0, -1),
          program: programBeforeTurn,
          reply,
        })
        const applied = outcome.status === 'applied'
        const rejected = outcome.status === 'rejected'
        const changeCards = applied
          ? planChangeCardsFromOps(outcome.ops, `turn-${Date.now()}`, outcome.program)
          : undefined
        undoSnapshot.turnOps = changeCards ?? []

        const unused = reply.changes.length > 0 && !applied

        // An unused reply may record decisions that never happened, so keep the old summary.
        if (!unused && reply.runningSummary?.trim()) {
          runningSummary = reply.runningSummary.trim()
        }

        // The coach wrote its message before the edits were applied, so anything about the
        // plan is written by the app from the outcome instead.
        const shown = presentCoachReply(outcome, reply, programBeforeTurn)
        const chips = shown.chips ?? normalizeChips(reply.chips)

        const assistantTurn: ChatTurn = {
          role: 'assistant',
          content: noteOutcome(shown, outcome),
        }
        const afterAssistant = [...trimmed.recentTurns, assistantTurn]
        const finalTrim = trimRecentTurns(afterAssistant)
        runningSummary = foldOverflowIntoSummary(runningSummary, finalTrim.overflow)

        updateSession({
          runningSummary,
          recentTurns: finalTrim.recentTurns,
          programDraft: applied ? outcome.program : programBeforeTurn,
          hasProgramChanges: applied || session.hasProgramChanges,
          chatHistoryFull: [
            ...nextHistory,
            { role: 'assistant', content: [shown.content, shown.note].filter(Boolean).join('\n\n') },
          ],
        })

        setMessages((prev) => {
          const copy = [...prev]
          const last = copy[copy.length - 1]
          if (last?.role === 'assistant') {
            copy[copy.length - 1] = {
              ...last,
              content: shown.content,
              streaming: false,
              advice: shown.advice,
              editState: shown.editState,
              note: shown.note,
              hadDraft: session.hasProgramChanges,
              detail: shown.detail,
              changeCards,
              // Save and Undo would act on an earlier turn's edits here.
              chips: applied
                ? chips
                : chips.filter((chip) => chip.action !== 'save' && chip.action !== 'revert'),
              clarification: shown.clarification,
            }
          }
          return copy
        })

        if (!rejected) {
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

  /** Re-applies the latest turn with one card switched on or off. */
  const setCardAccepted = useCallback(
    (messageId: string, cardId: string, accepted: boolean) => {
      // The checkpoint only covers the latest turn, so older cards cannot be toggled.
      if (!checkpoint?.turnOps.some((card) => card.id === cardId)) return

      const message = messagesRef.current.find((item) => item.id === messageId)
      const cards = message?.changeCards?.map((card) => (card.id === cardId ? { ...card, accepted } : card))
      if (!message || !cards) return

      const next = applyPlanChangeOps(
        checkpoint.programBeforeTurn,
        cards.filter((card) => card.accepted).map((card) => card.op),
      )
      if (!next.ok) {
        setError('That change depends on another one in this reply, so it could not be switched on its own.')
        return
      }

      // Keep the message, and what the coach remembers of it, in step with the cards.
      const content = describeAppliedEdits(
        next.program,
        cards.filter((card) => card.accepted).map((card) => card.op),
      )
      const rewrite = (turns: ChatTurn[]): ChatTurn[] => {
        const index = turns
          .map((turn) => turn.role === 'assistant' && turn.content.startsWith(message.content))
          .lastIndexOf(true)
        return turns.map((turn, i) =>
          i === index
            ? { ...turn, content: turn.content.replace(message.content, () => content) }
            : turn,
        )
      }

      setError(null)
      setMessages((prev) =>
        prev.map((item) =>
          item.id === messageId ? { ...item, content, changeCards: cards } : item,
        ),
      )
      setSession((prev) => ({
        ...prev,
        recentTurns: rewrite(prev.recentTurns),
        chatHistoryFull: rewrite(prev.chatHistoryFull),
        programDraft: next.program,
        hasProgramChanges:
          JSON.stringify(next.program) !== JSON.stringify(baselineProgramRef.current),
      }))
    },
    [checkpoint],
  )

  const undoChangeCard = useCallback(
    (messageId: string, cardId: string) => setCardAccepted(messageId, cardId, false),
    [setCardAccepted],
  )

  const acceptChangeCard = useCallback(
    (messageId: string, cardId: string) => setCardAccepted(messageId, cardId, true),
    [setCardAccepted],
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