import type { ProgramDocument } from '../program-json'
import type { CoachChip } from './chips'
import type { EditState } from './coach-outcome'
import {
  AI_CHAT_SCHEMA_VERSION,
  type AiChatMode,
  type ChatTurn,
} from './parse-sentinels'
import type { PlanChangeCard } from './plan-diff'
import type { ProfileUpdate } from '../profile/training-profile'

/** Chats are kept on this device only, one localStorage entry each. */
const STORAGE_PREFIX = 'cinderblock_ai_chat_'

const DROPPED_EDITS_NOTICE =
  'The edits in this chat were never saved, and they no longer match your current plan, so I left them out. Ask again if you still want them.'
const DROPPED_EDITS_SUMMARY =
  'Edits made earlier in this chat were never saved and have been dropped. The program context is the current plan.'

export type AiChatSessionState = {
  sessionId: string
  mode: AiChatMode
  schemaVersion: string
  /** When the last message or save happened. Missing on chats stored by older versions. */
  updatedAt?: number
  runningSummary: string
  recentTurns: ChatTurn[]
  programDraft: ProgramDocument
  hasProgramChanges: boolean
  chatHistoryFull: ChatTurn[]
}

export type AiChatUiMessage = {
  id: string
  role: 'user' | 'assistant' | 'system'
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
  /** Version these edits were saved in. Later undos go through the version history. */
  savedVersion?: string
  chips?: CoachChip[]
  clarification?: { question: string; options: string[] }
  /** A lasting fact the coach offered to save to the profile. */
  profileSuggestion?: { update: ProfileUpdate; status: 'open' | 'saved' | 'dismissed' }
}

type StoredChat = Omit<AiChatSessionState, 'programDraft'> & {
  /** Account the chat belongs to. Missing on chats stored by older versions. */
  userId?: string
  messages?: AiChatUiMessage[]
  /** The unsaved draft and the saved plan it was built on. Only kept while there are edits. */
  programDraft?: ProgramDocument
  draftBase?: ProgramDocument
}

export type ChatHistoryEntry = {
  sessionId: string
  title: string
  messageCount: number
  updatedAt?: number
}

export type RestoredChat = {
  session: AiChatSessionState
  messages: AiChatUiMessage[]
}

function isChatTurn(value: unknown): value is ChatTurn {
  if (!value || typeof value !== 'object') return false
  const turn = value as ChatTurn
  return (turn.role === 'user' || turn.role === 'assistant') && typeof turn.content === 'string'
}

function isUiMessage(value: unknown): value is AiChatUiMessage {
  if (!value || typeof value !== 'object') return false
  const message = value as AiChatUiMessage
  return (
    typeof message.id === 'string' &&
    typeof message.content === 'string' &&
    ['user', 'assistant', 'system'].includes(message.role)
  )
}

function readChat(key: string): StoredChat | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<StoredChat> | null
    if (!parsed || typeof parsed.sessionId !== 'string') return null
    return {
      ...parsed,
      sessionId: parsed.sessionId,
      mode: parsed.mode === 'create' || parsed.mode === 'edit' ? parsed.mode : 'discuss',
      schemaVersion: AI_CHAT_SCHEMA_VERSION,
      runningSummary: typeof parsed.runningSummary === 'string' ? parsed.runningSummary : '',
      recentTurns: Array.isArray(parsed.recentTurns) ? parsed.recentTurns.filter(isChatTurn) : [],
      chatHistoryFull: Array.isArray(parsed.chatHistoryFull)
        ? parsed.chatHistoryFull.filter(isChatTurn)
        : [],
      messages: Array.isArray(parsed.messages) ? parsed.messages.filter(isUiMessage) : undefined,
      hasProgramChanges: parsed.hasProgramChanges === true,
    }
  } catch {
    return null
  }
}

function storedKeys(): string[] {
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '')
  } catch {
    return []
  }
}

/**
 * Older chats carry no account. They are only shown while nobody else has used this device,
 * which shows up as another account's `key::userId` entries.
 */
function canClaimUntagged(keys: string[], userId: string): boolean {
  return !keys.some((key) => key.includes('::') && !key.endsWith(`::${userId}`))
}

/** Key order changes on a round trip through the database, so it must not count. */
function samePlan(a: ProgramDocument, b: ProgramDocument): boolean {
  const canonical = (plan: ProgramDocument) =>
    JSON.stringify(plan, (_key, value: unknown) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).sort(([x], [y]) => (x < y ? -1 : 1)))
        : value,
    )
  return canonical(a) === canonical(b)
}

export function persistChat(
  session: AiChatSessionState,
  messages: AiChatUiMessage[],
  userId: string,
  draftBase: ProgramDocument,
): void {
  // Opening the page is not a chat yet.
  if (session.chatHistoryFull.length === 0) return
  const { programDraft, ...rest } = session
  const stored: StoredChat = {
    ...rest,
    userId,
    messages,
    ...(session.hasProgramChanges ? { programDraft, draftBase } : {}),
  }
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${session.sessionId}`, JSON.stringify(stored))
  } catch {
    // Ignore quota / private-mode failures.
  }
}

/** This account's chats on this device, newest first. */
export function listChats(userId: string): ChatHistoryEntry[] {
  const keys = storedKeys()
  const claimUntagged = canClaimUntagged(keys, userId)
  return keys
    .filter((key) => key.startsWith(STORAGE_PREFIX))
    .flatMap((key) => {
      const chat = readChat(key)
      const first = chat?.chatHistoryFull.find((turn) => turn.role === 'user')
      if (!chat || !first) return []
      if (chat.userId ? chat.userId !== userId : !claimUntagged) return []
      return {
        sessionId: chat.sessionId,
        title: first.content,
        messageCount: chat.chatHistoryFull.length,
        updatedAt: chat.updatedAt,
      }
    })
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
}

/**
 * Reopens a stored chat on top of the current plan. Unsaved edits only come back if the plan
 * they were made on is still the saved one; otherwise saving would overwrite newer changes.
 */
export function restoreChat(
  sessionId: string,
  userId: string,
  currentProgram: ProgramDocument,
): RestoredChat | null {
  const chat = readChat(`${STORAGE_PREFIX}${sessionId}`)
  if (!chat || (chat.userId && chat.userId !== userId)) return null

  const keepDraft =
    chat.hasProgramChanges &&
    !!chat.programDraft &&
    !!chat.draftBase &&
    samePlan(chat.draftBase, currentProgram)
  const dropped = chat.hasProgramChanges && !keepDraft

  let messages: AiChatUiMessage[] =
    chat.messages ??
    chat.chatHistoryFull.map((turn, index) => ({ id: `${sessionId}-${index}`, ...turn }))
  // Cards can only be switched on and off against the plan they were made for.
  if (!keepDraft) {
    messages = messages.map((message) =>
      message.changeCards && !message.savedVersion
        ? { ...message, changeCards: undefined }
        : message,
    )
  }
  if (dropped) {
    messages = [
      ...messages,
      { id: `${sessionId}-dropped-${messages.length}`, role: 'system', content: DROPPED_EDITS_NOTICE },
    ]
  }

  return {
    session: {
      sessionId: chat.sessionId,
      mode: chat.mode,
      schemaVersion: AI_CHAT_SCHEMA_VERSION,
      updatedAt: chat.updatedAt,
      runningSummary: dropped
        ? [chat.runningSummary, DROPPED_EDITS_SUMMARY].filter(Boolean).join('\n')
        : chat.runningSummary,
      recentTurns: chat.recentTurns,
      programDraft: structuredClone(keepDraft ? chat.programDraft! : currentProgram),
      hasProgramChanges: keepDraft,
      chatHistoryFull: chat.chatHistoryFull,
    },
    messages,
  }
}
