import { bindLocalDataToAccount, readBoundAccountId } from '@/lib/supabase/account-scope'
import { adoptLegacyOnboardingFlag } from '@/lib/onboarding/storage'
import { SCOPED_LOCAL_BASE_KEYS } from '@/lib/scoped-local-keys'

export type LocalScopeReason = 'session' | 'sign-in'

let activeUserId: string | null = null
let ready = false

/** Per-user key. Logged-out local mode keeps the unsuffixed base key. */
export function userScopedStorageKey(base: string, userId: string | null): string {
  return userId ? `${base}::${userId}` : base
}

/**
 * Session restore may claim leftover unscoped keys (the signed-in browser owner).
 * A fresh sign-in must not inherit another account's plan or unfinished session.
 * The same account signing back in still adopts, because the bound id matches.
 */
export function shouldAdoptUnscopedData(args: {
  boundUserId: string | null
  nextUserId: string
  reason: LocalScopeReason
}): boolean {
  if (args.boundUserId === args.nextUserId) return true
  return args.boundUserId == null && args.reason === 'session'
}

export function getActiveLocalUserId(): string | null {
  return activeUserId
}

export function isLocalScopeReady(): boolean {
  return ready
}

function physicalKey(base: string): string {
  return userScopedStorageKey(base, activeUserId)
}

export function readScopedItem(base: string): string | null {
  if (!ready || typeof localStorage === 'undefined') return null
  try {
    return localStorage.getItem(physicalKey(base))
  } catch {
    return null
  }
}

export function writeScopedItem(base: string, value: string): void {
  if (!ready || typeof localStorage === 'undefined') return
  localStorage.setItem(physicalKey(base), value)
}

export function removeScopedItem(base: string): void {
  if (!ready || typeof localStorage === 'undefined') return
  localStorage.removeItem(physicalKey(base))
}

function moveUnscopedToUser(userId: string): void {
  for (const base of SCOPED_LOCAL_BASE_KEYS) {
    const legacy = localStorage.getItem(base)
    if (legacy == null) continue
    const dest = userScopedStorageKey(base, userId)
    if (localStorage.getItem(dest) == null) {
      localStorage.setItem(dest, legacy)
    }
    localStorage.removeItem(base)
  }
}

function clearUnscopedKeys(): void {
  for (const base of SCOPED_LOCAL_BASE_KEYS) {
    localStorage.removeItem(base)
  }
}

/**
 * Point plan/session reads at this account. Returns false when the scope did not change.
 * Does not delete the previous account's suffixed keys.
 */
export function activateLocalDataScope(userId: string | null, reason: LocalScopeReason): boolean {
  if (userId === null) {
    const changed = !ready || activeUserId !== null
    activeUserId = null
    ready = true
    return changed
  }

  if (ready && activeUserId === userId) return false

  if (typeof localStorage !== 'undefined') {
    const bound = readBoundAccountId()
    const adopt = shouldAdoptUnscopedData({
      boundUserId: bound,
      nextUserId: userId,
      reason,
    })
    if (adopt) {
      moveUnscopedToUser(userId)
    } else if (bound && bound !== userId) {
      moveUnscopedToUser(bound)
    } else {
      clearUnscopedKeys()
    }
    adoptLegacyOnboardingFlag(userId, adopt)
  }

  activeUserId = userId
  ready = true
  bindLocalDataToAccount(userId)
  return true
}
