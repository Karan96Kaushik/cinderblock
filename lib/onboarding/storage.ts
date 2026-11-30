export const ONBOARDING_COMPLETE_KEY = 'cinderblock_onboarding_complete_v2'
export const ONBOARDING_PROFILE_KEY = 'cinderblock_onboarding_profile_v2'

export type StoredOnboardingProfile = {
  completedAt: string
  daysPerWeek: number
  programId: string
}

export function isOnboardingComplete(): boolean {
  if (typeof window === 'undefined') return true
  return localStorage.getItem(ONBOARDING_COMPLETE_KEY) === 'true'
}

export function markOnboardingComplete(profile: StoredOnboardingProfile): void {
  if (typeof window === 'undefined') return
  localStorage.setItem(ONBOARDING_COMPLETE_KEY, 'true')
  localStorage.setItem(ONBOARDING_PROFILE_KEY, JSON.stringify(profile))
}

export function readStoredOnboardingProfile(): StoredOnboardingProfile | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(ONBOARDING_PROFILE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as StoredOnboardingProfile
  } catch {
    return null
  }
}

export function resetOnboardingForDev(): void {
  if (typeof window === 'undefined') return
  localStorage.removeItem(ONBOARDING_COMPLETE_KEY)
  localStorage.removeItem(ONBOARDING_PROFILE_KEY)
}