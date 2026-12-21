import { describe, expect, it } from 'vitest'
import { onboardingRouteState, shouldRedirectToOnboarding } from './gate'

describe('shouldRedirectToOnboarding', () => {
  const base = { isAuthenticated: true, pathname: '/', localComplete: false } as const

  it('redirects a new account once the plan lookup finds nothing', () => {
    expect(shouldRedirectToOnboarding({ ...base, server: 'absent' })).toBe(true)
  })

  it('waits while the plan lookup is pending', () => {
    expect(shouldRedirectToOnboarding({ ...base, server: 'pending' })).toBe(false)
  })

  it('leaves onboarded accounts alone', () => {
    expect(shouldRedirectToOnboarding({ ...base, localComplete: true, server: 'absent' })).toBe(false)
    expect(shouldRedirectToOnboarding({ ...base, server: 'complete' })).toBe(false)
  })
})

describe('onboardingRouteState', () => {
  const base = { isLoading: false, isAuthenticated: true, localComplete: false } as const

  it('waits while auth and the first sync are loading', () => {
    expect(onboardingRouteState({ ...base, isLoading: true, server: 'absent' })).toBe('wait')
  })

  it('waits for the plan lookup', () => {
    expect(onboardingRouteState({ ...base, server: 'pending' })).toBe('wait')
  })

  it('shows setup to a new account', () => {
    expect(onboardingRouteState({ ...base, server: 'absent' })).toBe('show')
    expect(onboardingRouteState({ ...base, server: 'unknown' })).toBe('show')
  })

  it('sends onboarded accounts home', () => {
    expect(onboardingRouteState({ ...base, server: 'complete' })).toBe('leave')
    expect(onboardingRouteState({ ...base, localComplete: true, server: 'absent' })).toBe('leave')
  })

  it('does not hold signed-out visitors on a splash', () => {
    expect(onboardingRouteState({ ...base, isAuthenticated: false, server: 'pending' })).toBe('show')
  })
})
