export const ONBOARDING_COMPLETE_KEY = 'cinderblock_onboarding_complete_v2'
export const ONBOARDING_PROFILE_KEY = 'cinderblock_onboarding_profile_v2'

export type StoredOnboardingProfile = {
  completedAt: string
  daysPerWeek: number
  programId: string
  /** Free-text injuries / goals box. Local copy; the plan document is the source Home reads. */
  notes?: string
}

export function onboardingCompleteStorageKey(userId: string): string {
  return `${ONBOARDING_COMPLETE_KEY}:${userId}`
}

export function onboardingProfileStorageKey(userId: string): string {
  return `${ONBOARDING_PROFILE_KEY}:${userId}`
}

function canUseStorage(): boolean {
  return typeof localStorage !== 'undefined'
}

export function isOnboardingComplete(userId: string | null | undefined): boolean {
  if (!userId || !canUseStorage()) return false
  return localStorage.getItem(onboardingCompleteStorageKey(userId)) === 'true'
}

export function markOnboardingComplete(userId: string, profile: StoredOnboardingProfile): void {
  if (!canUseStorage()) return
  localStorage.setItem(onboardingCompleteStorageKey(userId), 'true')
  localStorage.setItem(onboardingProfileStorageKey(userId), JSON.stringify(profile))
}

/** Remember a pre-existing remote plan so later 403s do not send this account through setup again. */
export function markOnboardingCompleteFromServer(userId: string): void {
  if (!canUseStorage()) return
  const key = onboardingCompleteStorageKey(userId)
  if (localStorage.getItem(key) === 'true') return
  localStorage.setItem(key, 'true')
}

export function readStoredOnboardingProfile(userId: string): StoredOnboardingProfile | null {
  if (!canUseStorage()) return null
  try {
    const raw = localStorage.getItem(onboardingProfileStorageKey(userId))
    if (!raw) return null
    return JSON.parse(raw) as StoredOnboardingProfile
  } catch {
    return null
  }
}

/**
 * The old flag was one per browser. Copy it only when this sign-in owns that browser state,
 * then delete it so the next account cannot inherit "already onboarded".
 */
export function adoptLegacyOnboardingFlag(userId: string, adopt: boolean): void {
  if (!canUseStorage()) return
  const legacyComplete = localStorage.getItem(ONBOARDING_COMPLETE_KEY) === 'true'
  const legacyProfile = localStorage.getItem(ONBOARDING_PROFILE_KEY)
  if (adopt && legacyComplete) {
    localStorage.setItem(onboardingCompleteStorageKey(userId), 'true')
    if (legacyProfile && !localStorage.getItem(onboardingProfileStorageKey(userId))) {
      localStorage.setItem(onboardingProfileStorageKey(userId), legacyProfile)
    }
  }
  if (legacyComplete || legacyProfile) {
    localStorage.removeItem(ONBOARDING_COMPLETE_KEY)
    localStorage.removeItem(ONBOARDING_PROFILE_KEY)
  }
}

export function resetOnboardingForDev(): void {
  if (!canUseStorage()) return
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i)
    if (!key) continue
    if (
      key === ONBOARDING_COMPLETE_KEY ||
      key === ONBOARDING_PROFILE_KEY ||
      key.startsWith(`${ONBOARDING_COMPLETE_KEY}:`) ||
      key.startsWith(`${ONBOARDING_PROFILE_KEY}:`)
    ) {
      keys.push(key)
    }
  }
  for (const key of keys) localStorage.removeItem(key)
}
