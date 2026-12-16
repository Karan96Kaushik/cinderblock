import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createProgramTemplate, type ProgramDocument } from '../program-json'
import {
  listChats,
  persistChat,
  restoreChat,
  type AiChatSessionState,
  type AiChatUiMessage,
} from './chat-storage'
import type { PlanChangeCard } from './plan-diff'

const ME = 'user-me'
const plan = (name: string): ProgramDocument => createProgramTemplate({ name, version: '1.0' })
const card = { id: 'c', label: 'Added Dips', accepted: true, order: 0 } as PlanChangeCard

function chat(id: string, over: Partial<AiChatSessionState> = {}): AiChatSessionState {
  return {
    sessionId: id,
    mode: 'discuss',
    schemaVersion: '2.0',
    updatedAt: 1,
    runningSummary: 'summary',
    recentTurns: [],
    programDraft: plan('Draft'),
    hasProgramChanges: false,
    chatHistoryFull: [
      { role: 'user', content: `Question ${id}` },
      { role: 'assistant', content: 'Answer' },
    ],
    ...over,
  }
}
const messages: AiChatUiMessage[] = [
  { id: 'u', role: 'user', content: 'Add dips' },
  { id: 'a', role: 'assistant', content: 'Added dips', changeCards: [card] },
]

beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    get length() {
      return store.size
    },
    key: (i: number) => [...store.keys()][i] ?? null,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  })
})

describe('listing chats', () => {
  it('lists newest first and skips chats with no messages', () => {
    persistChat(chat('old', { updatedAt: 1 }), [], ME, plan('A'))
    persistChat(chat('new', { updatedAt: 2 }), [], ME, plan('A'))
    persistChat(chat('empty', { chatHistoryFull: [] }), [], ME, plan('A'))
    expect(listChats(ME).map((item) => item.title)).toEqual(['Question new', 'Question old'])
  })

  it("never shows or opens another account's chats", () => {
    persistChat(chat('theirs'), [], 'user-other', plan('A'))
    expect(listChats(ME)).toEqual([])
    expect(restoreChat('theirs', ME, plan('A'))).toBeNull()
  })

  it('shows chats from older versions only if nobody else used the device', () => {
    localStorage.setItem('cinderblock_ai_chat_legacy', JSON.stringify(chat('legacy', { updatedAt: undefined })))
    localStorage.setItem('cinderblock_ai_chat_broken', '{oops')
    localStorage.setItem(`plan::${ME}`, '{}')
    expect(listChats(ME).map((item) => item.sessionId)).toEqual(['legacy'])
    expect(restoreChat('legacy', ME, plan('A'))!.messages.map((item) => item.content)).toEqual([
      'Question legacy',
      'Answer',
    ])
    localStorage.setItem('plan::user-other', '{}')
    expect(listChats(ME)).toEqual([])
  })
})

describe('reopening a chat with unsaved edits', () => {
  beforeEach(() => persistChat(chat('x', { hasProgramChanges: true }), messages, ME, plan('A')))

  it('keeps them while the saved plan is the same, whatever its key order', () => {
    const reordered = Object.fromEntries(Object.entries(plan('A')).reverse()) as ProgramDocument
    const restored = restoreChat('x', ME, reordered)!
    expect(restored.session).toMatchObject({ hasProgramChanges: true, programDraft: { name: 'Draft' } })
    expect(restored.messages).toEqual(messages)
  })

  it('drops them, and says so, once the plan has moved on', () => {
    const restored = restoreChat('x', ME, plan('B'))!
    expect(restored.session).toMatchObject({ hasProgramChanges: false, programDraft: { name: 'B' } })
    expect(restored.session.runningSummary).toContain('never saved')
    expect(restored.messages[1]!.changeCards).toBeUndefined()
    expect(restored.messages.at(-1)).toMatchObject({ role: 'system' })
  })
})

it('keeps saved edit cards and starts from the current plan', () => {
  const saved = messages.map((item) => (item.changeCards ? { ...item, savedVersion: '1.1' } : item))
  persistChat(chat('s'), saved, ME, plan('A'))
  const restored = restoreChat('s', ME, plan('B'))!
  expect(restored.messages).toEqual(saved)
  expect(restored.session.programDraft.name).toBe('B')
})
