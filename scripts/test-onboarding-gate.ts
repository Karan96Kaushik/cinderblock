import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { shouldRedirectToOnboarding } from '../lib/onboarding/gate'
import { shouldAdoptUnscopedData, userScopedStorageKey } from '../lib/local-user-scope'
import { isPermissionDeniedError } from '../lib/supabase/permission-error'
import {
  ACTIVE_PROGRAM_STORAGE_KEY,
  ACTIVE_RUN_STORAGE_KEY,
  GYM_LOG_STORAGE_KEY,
  SCOPED_LOCAL_BASE_KEYS,
} from '../lib/scoped-local-keys'

export function runOnboardingGateTests() {
  console.log('Onboarding gate tests…')

  assert.equal(
    shouldRedirectToOnboarding({
      isAuthenticated: true,
      pathname: '/',
      localComplete: false,
      server: 'unknown',
    }),
    true,
  )
  assert.equal(
    shouldRedirectToOnboarding({
      isAuthenticated: true,
      pathname: '/',
      localComplete: false,
      server: 'absent',
    }),
    true,
  )
  assert.equal(
    shouldRedirectToOnboarding({
      isAuthenticated: true,
      pathname: '/',
      localComplete: true,
      server: 'unknown',
    }),
    false,
  )
  assert.equal(
    shouldRedirectToOnboarding({
      isAuthenticated: true,
      pathname: '/',
      localComplete: false,
      server: 'complete',
    }),
    false,
  )
  assert.equal(
    shouldRedirectToOnboarding({
      isAuthenticated: true,
      pathname: '/',
      localComplete: false,
      server: 'pending',
    }),
    false,
  )
  assert.equal(
    shouldRedirectToOnboarding({
      isAuthenticated: true,
      pathname: '/onboarding',
      localComplete: false,
      server: 'absent',
    }),
    false,
  )
  assert.equal(
    shouldRedirectToOnboarding({
      isAuthenticated: true,
      pathname: '/login',
      localComplete: false,
      server: 'absent',
    }),
    false,
  )
  assert.equal(
    shouldRedirectToOnboarding({
      isAuthenticated: false,
      pathname: '/',
      localComplete: false,
      server: 'absent',
    }),
    false,
  )

  assert.equal(
    shouldAdoptUnscopedData({ boundUserId: null, nextUserId: 'new', reason: 'sign-in' }),
    false,
  )
  assert.equal(
    shouldAdoptUnscopedData({ boundUserId: null, nextUserId: 'current', reason: 'session' }),
    true,
  )
  assert.equal(
    shouldAdoptUnscopedData({ boundUserId: 'same', nextUserId: 'same', reason: 'sign-in' }),
    true,
  )
  assert.equal(
    shouldAdoptUnscopedData({ boundUserId: 'old', nextUserId: 'new', reason: 'sign-in' }),
    false,
  )
  assert.equal(
    shouldAdoptUnscopedData({ boundUserId: 'old', nextUserId: 'new', reason: 'session' }),
    false,
  )

  assert.equal(userScopedStorageKey(GYM_LOG_STORAGE_KEY, 'user-b'), 'cinderblock_gym_log::user-b')
  assert.ok(SCOPED_LOCAL_BASE_KEYS.includes(ACTIVE_PROGRAM_STORAGE_KEY))
  assert.ok(SCOPED_LOCAL_BASE_KEYS.includes(ACTIVE_RUN_STORAGE_KEY))
  assert.ok(SCOPED_LOCAL_BASE_KEYS.includes(GYM_LOG_STORAGE_KEY))

  assert.equal(
    isPermissionDeniedError(new Error('permission denied for table user_active_plan')),
    true,
  )
  assert.equal(isPermissionDeniedError(new Error('42501')), true)
  assert.equal(isPermissionDeniedError(new Error('network down')), false)
}

const isDirectRun = import.meta.url === pathToFileURL(process.argv[1] ?? '').href
if (isDirectRun) {
  runOnboardingGateTests()
  console.log('Onboarding gate tests passed.')
}
