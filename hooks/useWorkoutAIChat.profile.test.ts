// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useWorkoutAIChat } from '@/hooks/useWorkoutAIChat'
import { requestAiCoach } from '@/lib/amplify/ai-functions'
import { loadProfile, saveProfile } from '@/lib/profile/profile-store'
import { EMPTY_PROFILE, type TrainingProfile } from '@/lib/profile/training-profile'

vi.mock('@/lib/amplify/ai-functions', () => ({
  AuthRequiredError: class AuthRequiredError extends Error {},
  isAiChatConfigured: () => true,
  isReportIssueConfigured: () => false,
  requestAiCoach: vi.fn(),
}))
vi.mock('@/lib/supabase/cloud-sync', () => ({ pushCloudActiveProgramPlan: vi.fn() }))
vi.mock('@/lib/profile/profile-store', () => ({ loadProfile: vi.fn(), saveProfile: vi.fn() }))

const coach = vi.mocked(requestAiCoach)
const saved: TrainingProfile = { ...EMPTY_PROFILE, equipment: 'machines', notes: 'Prefer cables' }

beforeEach(() => {
  localStorage.clear()
  coach.mockReset().mockResolvedValue({
    intent: 'information', say: 'Sorry to hear that.', changes: [], chips: [],
    profileUpdate: { addNote: 'Sore shoulder', equipment: 'machines' },
  })
  vi.mocked(loadProfile).mockReset().mockResolvedValue(saved)
  vi.mocked(saveProfile).mockReset().mockImplementation(async (_id, change) => ({
    ...saved,
    ...(typeof change === 'function' ? change(saved) : change),
  }))
})
afterEach(cleanup)

const open = () => renderHook(() => useWorkoutAIChat({ mode: 'discuss', userId: 'user-me' })).result
const suggestion = (chat: ReturnType<typeof open>) => chat.current.messages[1]!.profileSuggestion

it('sends the profile, offers only what is new, and saves it when accepted', async () => {
  const chat = open()
  await act(() => chat.current.sendMessage('My shoulder hurts'))
  expect(coach.mock.calls[0]![0].profileContext).toContain('Mostly machines')
  expect(suggestion(chat)).toEqual({ update: { addNote: 'Sore shoulder' }, status: 'open' })
  expect(saveProfile).not.toHaveBeenCalled()

  await act(() => chat.current.answerProfileSuggestion(chat.current.messages[1]!.id, true))
  expect(suggestion(chat)?.status).toBe('saved')
  await act(() => chat.current.sendMessage('Thanks'))
  expect(coach.mock.calls[1]![0].profileContext).toContain('- Prefer cables\n- Sore shoulder')
})

it('keeps the offer open when saving fails, and saves nothing when dismissed', async () => {
  const chat = open()
  await act(() => chat.current.sendMessage('My shoulder hurts'))
  const id = chat.current.messages[1]!.id
  vi.mocked(saveProfile).mockRejectedValueOnce(new Error('offline'))
  await act(() => chat.current.answerProfileSuggestion(id, true))
  expect(chat.current.error).toBe('offline')
  expect(suggestion(chat)?.status).toBe('open')

  await act(() => chat.current.answerProfileSuggestion(id, false))
  expect(suggestion(chat)?.status).toBe('dismissed')
  expect(saveProfile).toHaveBeenCalledTimes(1)
})

it('still answers when the profile cannot be read, without offering to change it', async () => {
  vi.mocked(loadProfile).mockRejectedValue(new Error('offline'))
  const chat = open()
  await act(() => chat.current.sendMessage('My shoulder hurts'))
  expect(coach.mock.calls[0]![0].profileContext).toBeNull()
  expect(chat.current.messages[1]!.content).toContain('Sorry to hear that.')
  expect(suggestion(chat)).toBeUndefined()
})
