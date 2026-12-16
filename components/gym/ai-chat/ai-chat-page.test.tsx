// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AiChatPage } from '@/components/gym/ai-chat/ai-chat-page'
import { invalidateActiveProgramCache } from '@/lib/active-plan'
import { requestAiCoach } from '@/lib/amplify/ai-functions'
import { activateLocalDataScope } from '@/lib/local-user-scope'

vi.mock('@/hooks/use-auth', () => ({
  useAuth: () => ({
    user: { id: 'user-me' },
    isAuthenticated: true,
    isSupabaseEnabled: true,
    isLoading: false,
  }),
}))
vi.mock('@/lib/amplify/ai-functions', () => ({
  AuthRequiredError: class AuthRequiredError extends Error {},
  isAiChatConfigured: () => true,
  isReportIssueConfigured: () => false,
  requestAiCoach: vi.fn(),
}))
vi.mock('@/lib/supabase/cloud-sync', () => ({ pushCloudActiveProgramPlan: vi.fn() }))

const onBack = vi.fn()

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  localStorage.clear()
  activateLocalDataScope('user-me', 'session')
  invalidateActiveProgramCache()
  onBack.mockReset()
  vi.mocked(requestAiCoach).mockResolvedValue({
    intent: 'edit',
    say: 'Swapped.',
    changes: [
      { op: 'swap', workout: 'upperA', from: 'Row Machine', to: 'Seated Cable Row', reason: 'Asked' },
    ],
    chips: [],
  })
  render(
    <MemoryRouter initialEntries={['/ai-chat/discuss']}>
      <AiChatPage mode="discuss" onBack={onBack} onRequestLogin={vi.fn()} />
    </MemoryRouter>,
  )
})
afterEach(cleanup)

const ASK = 'Swap row machine for seated cable row in upper A'
const button = (name: string) => screen.getByRole('button', { name })

async function askForEdit() {
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: ASK } })
  fireEvent.click(button('Send'))
  await screen.findByText(/Applied to draft/)
}

it('stays on the chat after saving, from the footer or the plan preview', async () => {
  await askForEdit()
  fireEvent.click(button('View Plan'))
  const preview = screen.getByRole('dialog', { name: 'Plan preview' })
  fireEvent.click(within(preview).getByRole('button', { name: 'Save' }))

  expect((await screen.findByRole('status')).textContent).toContain('Plan saved')
  expect(screen.queryByRole('dialog')).toBeNull()
  // Longer than the old auto-close delay.
  await new Promise((resolve) => setTimeout(resolve, 1000))
  expect(screen.getByText(ASK)).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  expect(onBack).not.toHaveBeenCalled()
})

it('opens past chats from the history icon', async () => {
  fireEvent.click(button('Chat history'))
  expect(screen.getByText(/No chats yet/)).toBeTruthy()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()

  await askForEdit()
  fireEvent.click(button('Chat history'))
  fireEvent.click(button('New chat'))
  await waitFor(() => expect(screen.queryByText(ASK)).toBeNull())

  fireEvent.click(button('Chat history'))
  fireEvent.click(screen.getByRole('button', { name: new RegExp(ASK) }))
  expect(screen.getByText(/Applied to draft/)).toBeTruthy()
  expect(button('Save')).toBeTruthy()
})
