import { fetchV2Profile, upsertV2Profile } from '@/lib/v2/client'
import { readStoredOnboardingProfile } from '@/lib/onboarding/storage'
import type { V2ProfileRow } from '@/lib/v2/database.types'
import { isSupabaseConfigured } from '@/utils/supabase'
import {
  profileFromRow,
  profileToColumns,
  PROFILE_NOTES_MAX,
  type TrainingProfile,
} from './training-profile'

/** Onboarding answers that have not reached the database yet. */
const PENDING_KEY = 'cinderblock_profile_pending'

type PendingProfile = { patch: Partial<TrainingProfile>; completedAt: string }

const pendingKey = (userId: string) => `${PENDING_KEY}::${userId}`

function readPending(userId: string): PendingProfile | null {
  try {
    const value = JSON.parse(localStorage.getItem(pendingKey(userId)) ?? 'null') as PendingProfile | null
    return value?.patch ? value : null
  } catch {
    return null
  }
}

/** People who onboarded before profiles were saved still have two of their answers on the device. */
function earlierOnboarding(userId: string): PendingProfile | null {
  const stored = readStoredOnboardingProfile(userId)
  if (!stored?.daysPerWeek) return null
  const notes = stored.notes?.trim().slice(0, PROFILE_NOTES_MAX)
  return {
    patch: { daysPerWeek: stored.daysPerWeek, ...(notes ? { notes } : {}) },
    completedAt: stored.completedAt,
  }
}

async function write(
  userId: string,
  current: V2ProfileRow | null,
  patch: Partial<TrainingProfile>,
  completedAt?: string,
): Promise<V2ProfileRow> {
  return upsertV2Profile({
    user_id: userId,
    ...profileToColumns(patch, current?.metadata),
    ...(completedAt ? { onboarding_completed_at: completedAt } : {}),
  })
}

async function loadRow(userId: string): Promise<V2ProfileRow | null> {
  if (!isSupabaseConfigured()) throw new Error('Cloud sync is not set up.')
  const row = await fetchV2Profile(userId)
  const pending = readPending(userId) ?? (row ? null : earlierOnboarding(userId))
  if (!pending) return row
  const saved = await write(userId, row, pending.patch, pending.completedAt)
  localStorage.removeItem(pendingKey(userId))
  return saved
}

/** Null when nothing has been saved yet. Throws when the profile could not be read. */
export async function loadProfile(userId: string): Promise<TrainingProfile | null> {
  const row = await loadRow(userId)
  return row && profileFromRow(row)
}

/** Works out the change from the latest saved profile, so an old screen cannot undo a newer edit. */
export async function saveProfile(
  userId: string,
  change: Partial<TrainingProfile> | ((current: TrainingProfile | null) => Partial<TrainingProfile>),
): Promise<TrainingProfile> {
  const row = await loadRow(userId)
  const patch = typeof change === 'function' ? change(row && profileFromRow(row)) : change
  return profileFromRow(await write(userId, row, patch))
}

/** Never throws: answers that cannot be saved now are kept and sent on the next profile load. */
export async function saveOnboardingProfile(
  userId: string,
  patch: Partial<TrainingProfile>,
): Promise<void> {
  try {
    const pending: PendingProfile = { patch, completedAt: new Date().toISOString() }
    localStorage.setItem(pendingKey(userId), JSON.stringify(pending))
    await loadRow(userId)
  } catch (err) {
    console.error('Profile sync failed; answers kept on this device', err)
  }
}
