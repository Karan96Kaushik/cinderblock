// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const PLAN = 'cinderblock_active_program'
let scope: typeof import('./local-user-scope')

beforeEach(async () => {
  localStorage.clear()
  // The active account lives in module state, so start each test as a fresh page load.
  vi.resetModules()
  scope = await import('./local-user-scope')
})

describe('local data per account', () => {
  it('reads nothing until the account is known', () => {
    localStorage.setItem(PLAN, 'mine')
    expect(scope.readScopedItem(PLAN)).toBeNull()
  })

  it('keeps two accounts apart and gives each its data back', () => {
    scope.activateLocalDataScope('a', 'sign-in')
    scope.writeScopedItem(PLAN, 'plan-a')
    scope.activateLocalDataScope('b', 'sign-in')
    expect(scope.readScopedItem(PLAN)).toBeNull()
    scope.writeScopedItem(PLAN, 'plan-b')
    scope.activateLocalDataScope('a', 'sign-in')
    expect(scope.readScopedItem(PLAN)).toBe('plan-a')
  })

  it('hands leftover data to the account that owns it, not the one signing in', () => {
    localStorage.setItem('cinderblock_bound_account_id', 'a')
    localStorage.setItem(PLAN, 'plan-a')
    scope.activateLocalDataScope('b', 'sign-in')
    expect(scope.readScopedItem(PLAN)).toBeNull()
    expect(localStorage.getItem(PLAN)).toBeNull()
    expect(localStorage.getItem(`${PLAN}::a`)).toBe('plan-a')
  })

  it('adopts unowned data on session restore but not on a fresh sign-in', () => {
    const adopt = (reason: 'session' | 'sign-in') =>
      scope.shouldAdoptUnscopedData({ boundUserId: null, nextUserId: 'a', reason })
    expect(adopt('session')).toBe(true)
    expect(adopt('sign-in')).toBe(false)
  })

  it('never overwrites scoped data with older leftovers', () => {
    localStorage.setItem(PLAN, 'old')
    localStorage.setItem(`${PLAN}::a`, 'new')
    scope.activateLocalDataScope('a', 'session')
    expect(scope.readScopedItem(PLAN)).toBe('new')
  })
})
