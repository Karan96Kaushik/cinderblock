// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadProfile, saveProfile } from '@/lib/profile/profile-store'
import { EMPTY_PROFILE, type TrainingProfile } from '@/lib/profile/training-profile'
import { ProfileScreen } from './profile-screen'

const user = { id: 'user-me' }
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ user, isLoading: false }) }))
vi.mock('@/lib/profile/profile-store', () => ({ loadProfile: vi.fn(), saveProfile: vi.fn() }))

const saved: TrainingProfile = { ...EMPTY_PROFILE, daysPerWeek: 4, notes: 'Sore knee' }

beforeEach(() => {
  vi.mocked(loadProfile).mockReset().mockResolvedValue(saved)
  vi.mocked(saveProfile)
    .mockReset()
    .mockImplementation(async (_id, patch) => ({ ...saved, ...(patch as Partial<TrainingProfile>) }))
})
afterEach(cleanup)

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

it('shows the saved profile and saves only what changed', async () => {
  render(<ProfileScreen />)
  expect((await screen.findByRole('button', { name: '4' })).getAttribute('aria-pressed')).toBe('true')
  press('Friday')
  press('Monday')
  press('Full gym')
  press('Save profile')
  await screen.findByRole('button', { name: 'Saved' })
  expect(saveProfile).toHaveBeenCalledWith('user-me', { preferredDays: ['mon', 'fri'], equipment: 'both' })
})

it('does not show an empty form when the profile could not be read', async () => {
  vi.mocked(loadProfile).mockRejectedValueOnce(new Error('offline'))
  render(<ProfileScreen />)
  await screen.findByRole('alert')
  expect(screen.queryByRole('button', { name: 'Save profile' })).toBeNull()
  press('Try again')
  await screen.findByRole('button', { name: 'Save profile' })
})

it('rejects a bad birth year and keeps edits when saving fails', async () => {
  render(<ProfileScreen />)
  const year = await screen.findByRole('textbox', { name: 'Birth year' })
  fireEvent.change(year, { target: { value: '90' } })
  press('Save profile')
  expect(screen.getByRole('alert').textContent).toContain('four digits')
  expect(saveProfile).not.toHaveBeenCalled()

  vi.mocked(saveProfile).mockRejectedValueOnce(new Error('offline'))
  fireEvent.change(year, { target: { value: '1990' } })
  press('Save profile')
  expect(await screen.findByText(/could not be saved/)).toBeTruthy()
  expect((year as HTMLInputElement).value).toBe('1990')
})

it('keeps edits made while a save is still running', async () => {
  let finish = () => {}
  vi.mocked(saveProfile).mockImplementationOnce(
    (_id, patch) =>
      new Promise((resolve) => {
        finish = () => resolve({ ...saved, ...(patch as Partial<TrainingProfile>) })
      }),
  )
  render(<ProfileScreen />)
  fireEvent.click(await screen.findByRole('button', { name: 'Monday' }))
  press('Save profile')
  press('Friday')
  await act(async () => finish())
  press('Save profile')
  await screen.findByRole('button', { name: 'Saved' })
  expect(saveProfile).toHaveBeenLastCalledWith('user-me', { preferredDays: ['mon', 'fri'] })
})
