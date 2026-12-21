import { paths } from '@/lib/routes'

/** Result of reading user_active_plan before this session can seed a row. */
export type OnboardingServerSignal = 'pending' | 'complete' | 'absent' | 'unknown'

/**
 * Send signed-in accounts without a completed onboarding to /onboarding.
 * A server "complete" (plan already stored) or a per-user local flag skips the redirect.
 * Pending waits so a slow read cannot bounce someone who already has a plan.
 * Unknown (403/42501 or any failed read) falls through to the local flag.
 */
export function shouldRedirectToOnboarding(args: {
  isAuthenticated: boolean
  pathname: string
  localComplete: boolean
  server: OnboardingServerSignal
}): boolean {
  if (!args.isAuthenticated) return false
  if (args.pathname === paths.onboarding() || args.pathname === paths.login()) return false
  if (args.localComplete) return false
  if (args.server === 'pending' || args.server === 'complete') return false
  return args.server === 'absent' || args.server === 'unknown'
}

export type OnboardingRouteState = 'wait' | 'show' | 'leave'

/**
 * What /onboarding should do. Sign-up confirmation links land here directly, so:
 * wait (splash) until the session and first sync settle, send accounts that already
 * have a plan home (an old confirm link must not restart setup), otherwise show it.
 */
export function onboardingRouteState(args: {
  isLoading: boolean
  isAuthenticated: boolean
  localComplete: boolean
  server: OnboardingServerSignal
}): OnboardingRouteState {
  if (args.isLoading) return 'wait'
  if (!args.isAuthenticated) return 'show'
  if (args.localComplete || args.server === 'complete') return 'leave'
  if (args.server === 'pending') return 'wait'
  return 'show'
}
