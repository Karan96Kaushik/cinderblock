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
