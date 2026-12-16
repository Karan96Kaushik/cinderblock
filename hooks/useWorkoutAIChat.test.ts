// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getActiveProgram, invalidateActiveProgramCache } from '@/lib/active-plan'
import { useActiveProgram } from '@/hooks/use-active-program'
import { useWorkoutAIChat } from '@/hooks/useWorkoutAIChat'
import { listChats } from '@/lib/ai-chat'
import { requestAiCoach } from '@/lib/amplify/ai-functions'
import { activateLocalDataScope } from '@/lib/local-user-scope'
import { pushCloudActiveProgramPlan } from '@/lib/supabase/cloud-sync'

vi.mock('@/lib/amplify/ai-functions', () => ({
  AuthRequiredError: class AuthRequiredError extends Error {},
  isAiChatConfigured: () => true,
  isReportIssueConfigured: () => false,
  reportAiChatIssue: vi.fn(),
  requestAiCoach: vi.fn(),
}))
vi.mock('@/lib/supabase/cloud-sync', () => ({ pushCloudActiveProgramPlan: vi.fn() }))

const ME = 'user-me'
const coach = vi.mocked(requestAiCoach)
const push = vi.mocked(pushCloudActiveProgramPlan)
type CoachReply = Awaited<ReturnType<typeof requestAiCoach>>

const ANSWER: CoachReply = { intent: 'question', say: 'Two minutes.', changes: [], chips: [] }
const SWAP: CoachReply = {
  intent: 'edit',
  say: 'Swapped.',
  changes: [
    { op: 'swap', workout: 'upperA', from: 'Row Machine', to: 'Seated Cable Row', reason: 'Asked' },
  ],
  chips: [{ label: 'Save plan', action: 'save' }],
}
const ASK_SWAP = 'Swap row machine for seated cable row in upper A'

const names = (program = getActiveProgram()) =>
  program.workouts.upperA!.exercises.map((exercise) => exercise.name)

function openCoach() {
  return renderHook(() => {
    const { program } = useActiveProgram()
    return useWorkoutAIChat({ mode: 'discuss', currentProgram: program, userId: ME })
  }).result
}

async function say(chat: ReturnType<typeof openCoach>, message: string, reply: CoachReply) {
  coach.mockResolvedValueOnce(reply)
  await act(() => chat.current.sendMessage(message))
}

beforeEach(() => {
  localStorage.clear()
  activateLocalDataScope(null, 'session')
  activateLocalDataScope(ME, 'session')
  invalidateActiveProgramCache()
  coach.mockReset()
  push.mockReset().mockResolvedValue(undefined)
})
afterEach(cleanup)

describe('saving', () => {
  it('applies the plan and lets the chat carry on', async () => {
    const chat = openCoach()
    await say(chat, ASK_SWAP, SWAP)
    expect(names()).toContain('Row Machine')

    await act(() => chat.current.saveDraft())
    expect(names()).toContain('Seated Cable Row')
    expect(chat.current.canSave).toBe(false)
    const saved = getActiveProgram().version
    expect(chat.current.messages.at(-1)!.savedVersion).toBe(saved)

    await say(chat, 'How long should I rest?', ANSWER)
    expect(chat.current.messages).toHaveLength(4)
    expect(chat.current.session.programDraft.version).toBe(saved)
  })

  it('changes nothing when the cloud save fails, and can be retried', async () => {
    const before = getActiveProgram()
    const chat = openCoach()
    await say(chat, ASK_SWAP, SWAP)

    push.mockRejectedValueOnce(new Error('offline'))
    await act(() => chat.current.saveDraft())
    expect(chat.current.error).toBe('offline')
    expect(getActiveProgram()).toEqual(before)
    expect(chat.current.canSave).toBe(true)

    await act(() => chat.current.saveDraft())
    expect(names()).toContain('Seated Cable Row')
    // The failed attempt must not use up a version number.
    expect(push.mock.calls[1]![1].program.version).toBe(push.mock.calls[0]![1].program.version)
  })
})

describe('history', () => {
  it('stores a chat once the coach replies, and not before', async () => {
    const chat = openCoach()
    expect(listChats(ME)).toEqual([])
    await say(chat, 'How long should I rest?', ANSWER)
    expect(listChats(ME)).toMatchObject([{ title: 'How long should I rest?', messageCount: 2 }])
  })

  it('does not store a message the coach never answered', async () => {
    const chat = openCoach()
    coach.mockRejectedValueOnce(new Error('down'))
    await act(() => chat.current.sendMessage('Hello'))
    expect(chat.current.error).toBe('down')
    expect(chat.current.messages).toEqual([])
    expect(listChats(ME)).toEqual([])
  })

  it('keeps chats apart when switching between them', async () => {
    const chat = openCoach()
    await say(chat, 'First question?', ANSWER)
    const first = chat.current.session.sessionId
    act(() => chat.current.startNewChat())
    expect(chat.current.messages).toEqual([])
    await say(chat, 'Second question?', ANSWER)
    expect(coach.mock.lastCall![0].recentTurns).toEqual([])

    act(() => chat.current.openChat(first))
    await say(chat, 'Follow up?', ANSWER)
    expect(coach.mock.lastCall![0].recentTurns[0]).toMatchObject({ content: 'First question?' })
    expect(listChats(ME).map((item) => [item.title, item.messageCount]).sort()).toEqual([
      ['First question?', 4],
      ['Second question?', 2],
    ])
  })

  it('brings back an unsaved edit after a restart, still undoable', async () => {
    const before = openCoach()
    await say(before, ASK_SWAP, SWAP)
    const id = before.current.session.sessionId
    cleanup()

    const chat = openCoach()
    act(() => chat.current.openChat(id))
    expect(chat.current.canSave).toBe(true)
    const message = chat.current.messages.at(-1)!
    act(() => chat.current.setCardsAccepted(message.id, [message.changeCards![0]!.id], false))
    expect(chat.current.canSave).toBe(false)
    expect(names(chat.current.session.programDraft)).toContain('Row Machine')
  })

  it('will not let an old draft overwrite a plan saved from another chat', async () => {
    const chat = openCoach()
    await say(chat, ASK_SWAP, SWAP)
    const stale = chat.current.session.sessionId
    act(() => chat.current.startNewChat())
    await say(chat, ASK_SWAP, SWAP)
    await act(() => chat.current.saveDraft())

    act(() => chat.current.openChat(stale))
    expect(chat.current.canSave).toBe(false)
    expect(chat.current.messages.at(-1)!.role).toBe('system')
    expect(chat.current.session.programDraft).toEqual(getActiveProgram())
  })

  it('cannot switch chats while the coach is replying', async () => {
    const chat = openCoach()
    let answer!: (reply: CoachReply) => void
    coach.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    let sending!: Promise<boolean>
    act(() => void (sending = chat.current.sendMessage('First question?')))
    const id = chat.current.session.sessionId
    act(() => chat.current.startNewChat())
    expect(chat.current.session.sessionId).toBe(id)
    await act(async () => {
      answer(ANSWER)
      await sending
    })
    expect(chat.current.messages).toHaveLength(2)
  })
})
