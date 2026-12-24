import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AI_CHAT_MAX_MESSAGE_CHARS,
  AI_CHAT_SCHEMA_VERSION,
  calmReply,
  describeAppliedEdits,
  evaluateCoachReply,
  foldOverflowIntoSummary,
  normalizeChips,
  noteOutcome,
  persistChat,
  planChangeCardsFromOps,
  presentCoachReply,
  programToCoachContext,
  replayEdits,
  restoreChat,
  trimRecentTurns,
  type AiChatMode,
  type AiChatSessionState,
  type AiChatUiMessage,
  type ChatTurn,
  type CoachChip,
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
import { loadScanCoachContext } from '@/lib/supabase/body-scans'
import { loadProfile, saveProfile } from '@/lib/profile/profile-store'
import {
  applyProfileUpdate,
  buildProfileCoachContext,
  effectiveProfileUpdate,
  EMPTY_PROFILE,
  type TrainingProfile,
} from '@/lib/profile/training-profile'

/** Scans and the profile change rarely; re-read them at most this often while a chat is open. */
const CONTEXT_TTL_MS = 5 * 60 * 1000

function createSessionId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `ai-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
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

function createSession(
  mode: AiChatMode,
  currentProgram?: ProgramDocument | null,
): AiChatSessionState {
  return {
    sessionId: createSessionId(),
    mode,
    schemaVersion: AI_CHAT_SCHEMA_VERSION,
    runningSummary: '',
    recentTurns: [],
    programDraft: initialProgram(mode, currentProgram),
    hasProgramChanges: false,
    chatHistoryFull: [],
  }
}

export type UseWorkoutAIChatOptions = {
  mode: AiChatMode
  currentProgram?: ProgramDocument | null
  userId: string | null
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
  const [session, setSession] = useState<AiChatSessionState>(() =>
    createSession(mode, currentProgram),
  )
  const [messages, setMessages] = useState<AiChatUiMessage[]>([])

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

  const abortRef = useRef<AbortController | null>(null)
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  const baselineProgramRef = useRef(initialProgram(mode, currentProgram))
  const scanContextRef = useRef<{ userId: string | null; at: number; value: string | null } | null>(null)

  const readScanContext = useCallback(async (): Promise<string | null> => {
    const cached = scanContextRef.current
    if (cached && cached.userId === userId && cached.value !== null && Date.now() - cached.at < CONTEXT_TTL_MS) {
      return cached.value
    }
    const value = await loadScanCoachContext(userId)
    scanContextRef.current = { userId, at: Date.now(), value }
    return value
  }, [userId])

  const profileRef = useRef<{ userId: string; at: number; value: TrainingProfile } | null>(null)

  /** Null when it could not be read, so the coach is told nothing rather than "nothing saved". */
  const readProfile = useCallback(async (): Promise<TrainingProfile | null> => {
    if (!userId) return null
    const cached = profileRef.current
    if (cached?.userId === userId && Date.now() - cached.at < CONTEXT_TTL_MS) return cached.value
    try {
      const value = (await loadProfile(userId)) ?? EMPTY_PROFILE
      profileRef.current = { userId, at: Date.now(), value }
      return value
    } catch {
      return null
    }
  }, [userId])

  // Start reading these as the chat opens so the first message doesn't wait on them.
  useEffect(() => {
    void readScanContext()
    void readProfile()
  }, [readScanContext, readProfile])

  useEffect(() => {
    // Mid-reply the messages are ahead of the session, so wait for the turn to finish.
    if (isLoading || !userId) return
    persistChat(session, messages, userId, baselineProgramRef.current)
  }, [session, messages, isLoading, userId])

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
    setSession((prev) =>
      prev.hasProgramChanges ? prev : { ...prev, programDraft: structuredClone(currentProgram) },
    )
  }, [draftIsStale, currentProgram])

  const updateSession = useCallback((patch: Partial<AiChatSessionState>) => {
    setSession((prev) => ({ ...prev, ...patch }))
  }, [])

  const showChat = useCallback(
    (nextSession: AiChatSessionState, nextMessages: AiChatUiMessage[]) => {
      baselineProgramRef.current = initialProgram(mode, currentProgram)
      setSession(nextSession)
      setMessages(nextMessages)
      setError(null)
      setNeedsReauth(false)
      setHardFailure(null)
      setReportSentId(null)
    },
    [mode, currentProgram],
  )

  /** Leaves the current chat in the history and starts an empty one. */
  const startNewChat = useCallback(() => {
    if (isLoading || isSaving) return
    showChat(createSession(mode, currentProgram), [])
  }, [isLoading, isSaving, showChat, mode, currentProgram])

  /** Reopens a chat from the history so it can be read and continued. */
  const openChat = useCallback(
    (sessionId: string) => {
      if (isLoading || isSaving || !userId || sessionId === session.sessionId) return
      const restored = restoreChat(sessionId, userId, initialProgram(mode, currentProgram))
      if (restored) showChat(restored.session, restored.messages)
      else setError('That chat could not be opened.')
    },
    [isLoading, isSaving, userId, session.sessionId, showChat, mode, currentProgram],
  )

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
        const [scanContext, profile] = await Promise.all([readScanContext(), readProfile()])
        const rawReply = await requestAiCoach({
          mode: session.mode,
          runningSummary,
          programContext,
          scanContext,
          profileContext: profile && buildProfileCoachContext(profile),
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
        const changeCards = applied
          ? planChangeCardsFromOps(outcome.ops, `turn-${Date.now()}`, outcome.program)
          : undefined

        const unused = reply.changes.length > 0 && !applied

        // An unused reply may record decisions that never happened, so keep the old summary.
        if (!unused && reply.runningSummary?.trim()) {
          runningSummary = reply.runningSummary.trim()
        }

        // The coach wrote its message before the edits were applied, so anything about the
        // plan is written by the app from the outcome instead.
        const shown = presentCoachReply(outcome, reply, programBeforeTurn)
        const chips = shown.chips ?? normalizeChips(reply.chips)

        const profileUpdate =
          profile && reply.profileUpdate && effectiveProfileUpdate(profile, reply.profileUpdate)

        const assistantTurn: ChatTurn = {
          role: 'assistant',
          content: noteOutcome(shown, outcome),
        }
        const afterAssistant = [...trimmed.recentTurns, assistantTurn]
        const finalTrim = trimRecentTurns(afterAssistant)
        runningSummary = foldOverflowIntoSummary(runningSummary, finalTrim.overflow)

        updateSession({
          updatedAt: Date.now(),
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
              // Save would act on an earlier turn's edits here.
              chips: applied ? chips : chips.filter((chip) => chip.action !== 'save'),
              clarification: shown.clarification,
              profileSuggestion: profileUpdate
                ? { update: profileUpdate, status: 'open' }
                : undefined,
            }
          }
          return copy
        })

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
    [isLoading, isSaving, session, updateSession, readScanContext, readProfile],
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

      // Cloud first: if it fails, the plan in use stays as it was and Save can be retried.
      await pushCloudActiveProgramPlan(
        userId,
        {
          programId,
          program: versionedProgram,
          running: readDefaultRunningPlan(),
        },
        { source: 'ai-chat', note: `Saved from AI ${session.mode}` },
      )

      writeActiveProgram(programId, versionedProgram)

      baselineProgramRef.current = structuredClone(versionedProgram)
      updateSession({
        updatedAt: Date.now(),
        hasProgramChanges: false,
        programDraft: versionedProgram,
      })
      setMessages((prev) =>
        prev.map((item) =>
          item.changeCards && !item.savedVersion
            ? { ...item, savedVersion: versionedProgram.version }
            : item,
        ),
      )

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

  /** Switches edits in one reply on or off, and rebuilds the draft from the saved plan. */
  const setCardsAccepted = useCallback(
    (messageId: string, cardIds: string[], accepted: boolean) => {
      if (isLoading || isSaving) return
      const message = messagesRef.current.find((item) => item.id === messageId)
      if (!message?.changeCards || message.savedVersion) return

      const cards = message.changeCards.map((card) =>
        cardIds.includes(card.id) ? { ...card, accepted } : card,
      )
      const next = replayEdits(
        baselineProgramRef.current,
        messagesRef.current
          .filter((item) => !item.savedVersion)
          .flatMap((item) => (item.id === messageId ? cards : (item.changeCards ?? []))),
      )
      if (!next.ok) {
        setError(next.message)
        return
      }

      // Keep the message, and what the coach remembers of it, in step with the cards.
      const content = describeAppliedEdits(
        next.program,
        cards.filter((card) => card.accepted).map((card) => card.op),
        baselineProgramRef.current,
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
        hasProgramChanges: next.changed,
      }))
    },
    [isLoading, isSaving],
  )

  /** Saves or dismisses a fact the coach offered to add to the profile. */
  const answerProfileSuggestion = useCallback(
    async (messageId: string, accept: boolean) => {
      const suggestion = messagesRef.current.find((item) => item.id === messageId)?.profileSuggestion
      if (!suggestion || suggestion.status !== 'open' || !userId) return
      setError(null)
      if (accept) {
        try {
          const value = await saveProfile(userId, (current) =>
            applyProfileUpdate(current ?? EMPTY_PROFILE, suggestion.update),
          )
          profileRef.current = { userId, at: Date.now(), value }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Your profile could not be saved.')
          return
        }
      }
      setMessages((prev) =>
        prev.map((item) =>
          item.id === messageId
            ? { ...item, profileSuggestion: { ...suggestion, status: accept ? 'saved' : 'dismissed' } }
            : item,
        ),
      )
    },
    [userId],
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
    sendMessage,
    startNewChat,
    openChat,
    saveDraft,
    reportIssue,
    cancelStream,
    setCardsAccepted,
    answerProfileSuggestion,
    configured: isAiChatConfigured(),
  }
}