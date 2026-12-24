// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'
import { markOnboardingComplete } from '@/lib/onboarding/storage'
import { fetchV2Profile, upsertV2Profile } from '@/lib/v2/client'
import type { V2ProfileRow } from '@/lib/v2/database.types'
import { loadProfile, saveOnboardingProfile, saveProfile } from './profile-store'

vi.mock('@/utils/supabase', () => ({ isSupabaseConfigured: () => true, supabase: {} }))
vi.mock('@/lib/v2/client', () => ({ fetchV2Profile: vi.fn(), upsertV2Profile: vi.fn() }))

const ME = 'user-me'
/** A stand-in table that, like the real upsert, only touches the columns it is given. */
let table: Record<string, V2ProfileRow>

beforeEach(() => {
  localStorage.clear()
  table = {}
  vi.mocked(fetchV2Profile).mockReset().mockImplementation(async (id) => table[id] ?? null)
  vi.mocked(upsertV2Profile).mockReset().mockImplementation(async (row) => {
    table[row.user_id] = { ...table[row.user_id], ...row } as V2ProfileRow
    return table[row.user_id]!
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

it('saves onboarding answers', async () => {
  await saveOnboardingProfile(ME, { daysPerWeek: 5, equipment: 'machines' })
  expect(table[ME]).toMatchObject({ training_days_per_week: 5, equipment: ['machines'] })
  expect(table[ME]!.onboarding_completed_at).toBeTruthy()
})

it('keeps answers that fail to save and sends them on the next load, for that user only', async () => {
  vi.mocked(upsertV2Profile).mockRejectedValueOnce(new Error('offline'))
  await saveOnboardingProfile(ME, { daysPerWeek: 5 })
  expect(table[ME]).toBeUndefined()

  expect(await loadProfile('someone-else')).toBeNull()
  expect((await loadProfile(ME))?.daysPerWeek).toBe(5)
  await loadProfile(ME)
  expect(upsertV2Profile).toHaveBeenCalledTimes(2)
})

it('fills a missing profile from an earlier onboarding, but never overwrites a saved one', async () => {
  const earlier = { completedAt: '2026-01-01T00:00:00Z', daysPerWeek: 6, programId: 'p', notes: 'Bad knee' }
  markOnboardingComplete(ME, earlier)
  expect(await loadProfile(ME)).toMatchObject({ daysPerWeek: 6, notes: 'Bad knee' })

  await saveProfile(ME, { daysPerWeek: 2 })
  expect((await loadProfile(ME))?.daysPerWeek).toBe(2)
})

it('works changes out from the latest saved profile', async () => {
  await saveProfile(ME, { notes: 'First' })
  table[ME]!.notes = 'Edited elsewhere'
  const saved = await saveProfile(ME, (current) => ({ notes: `${current?.notes}\nSecond` }))
  expect(saved.notes).toBe('Edited elsewhere\nSecond')
})
