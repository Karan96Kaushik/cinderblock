import { isSupabaseConfigured } from '@/utils/supabase'
import { fetchRemoteActivePlan } from '@/lib/supabase/plan-sync'
import { markOnboardingCompleteFromServer } from '@/lib/onboarding/storage'
import type { OnboardingServerSignal } from '@/lib/onboarding/gate'

const signals = new Map<string, OnboardingServerSignal>()
const inflight = new Map<string, Promise<void>>()
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((listener) => listener())
}

export function subscribeOnboardingServerSignal(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getOnboardingServerSignal(userId: string): OnboardingServerSignal {
  return signals.get(userId) ?? 'pending'
}

/**
 * Read user_active_plan once, before pullAndMerge can insert the foundation seed.
 * A row means this account already has a plan. A clean miss means they do not.
 * 403/42501 and other failures stay "unknown" so we do not pretend the table was empty.
 */
export function resolveOnboardingServerSignal(userId: string): Promise<void> {
  const existing = inflight.get(userId)
  if (existing) return existing

  const job = (async () => {
    if (!isSupabaseConfigured()) {
      signals.set(userId, 'unknown')
      emit()
      return
    }

    try {
      const plan = await fetchRemoteActivePlan(userId)
      // The automatic foundation seed is not a finished onboarding.
      if (plan && !plan.seeded) {
        markOnboardingCompleteFromServer(userId)
        signals.set(userId, 'complete')
      } else {
        signals.set(userId, 'absent')
      }
    } catch {
      signals.set(userId, 'unknown')
    }
    emit()
  })()

  inflight.set(userId, job)
  return job
}
