import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '@supabase/supabase-js'
import { isSyncAvailable, loginUser, registerUser } from '@/lib/sync/api-client'
import { pullAndMerge } from '@/lib/sync/storage'
import { STORAGE_KEYS, type AuthUser } from '@/lib/sync/types'
import { supabase, isSupabaseConfigured } from '@/utils/supabase'
import { pullAndMergeCloudConfig } from '@/lib/supabase/cloud-sync'
import { paths } from '@/lib/routes'
import { activateLocalDataScope, type LocalScopeReason } from '@/lib/local-user-scope'
import { invalidateActiveProgramCache } from '@/lib/active-plan'
import { notifyTrainingLogChanged } from '@/lib/sync/events'
import { resolveOnboardingServerSignal } from '@/lib/onboarding/server-status'
import {
  clearStoredLastSyncedAt,
  readStoredLastSyncedAt,
  reportSyncFailure,
  reportSyncSuccess,
  SYNC_STATUS_EVENT,
  type SyncStatusDetail,
} from '@/lib/sync-status'

export type AuthBackend = 'supabase' | 'api' | null

function formatAuthError(err: { message?: string; code?: string } | Error | null): string {
  const message = err instanceof Error ? err.message : (err?.message ?? 'Authentication failed')
  if (/PGRST125|Invalid path/i.test(message)) {
    return 'Invalid Supabase URL. Use the project URL only (https://xxxx.supabase.co), not .../rest/v1.'
  }
  return message
}
type AuthContextValue = {
  user: AuthUser | null
  token: string | null
  authBackend: AuthBackend
  isAuthenticated: boolean
  /** Existing gym/metrics API sync (VITE_API_URL) */
  isSyncEnabled: boolean
  /** Supabase cloud (settings, plan, backups) */
  isSupabaseEnabled: boolean
  /** Either cloud backend is available for optional sign-in */
  isCloudEnabled: boolean
  /** User opened the app from a password-recovery email link */
  isPasswordRecovery: boolean
  isLoading: boolean
  isSyncing: boolean
  /** Epoch ms of the last successful cloud sync, if this device has one. */
  lastSyncedAt: number | null
  error: string | null
  login: (email: string, password: string) => Promise<void>
  /** Resolves `needsEmailConfirmation: true` when the account exists but must be confirmed by email first. */
  register: (email: string, password: string) => Promise<{ needsEmailConfirmation: boolean }>
  requestPasswordReset: (email: string) => Promise<void>
  updatePassword: (password: string) => Promise<void>
  logout: () => Promise<void>
  syncNow: () => Promise<void>
  clearError: () => void
}

/**
 * Where Supabase email links (confirm sign-up, reset password) send the user.
 * Hardcoded to the beta deployment for now; override with VITE_AUTH_REDIRECT_URL.
 * Sign-up confirmation goes to /onboarding and password reset to /login on this origin,
 * so Supabase → Authentication → URL Configuration → Redirect URLs must allow both
 * (for example https://beta.d1yasqjuytnxh5.amplifyapp.com/**).
 */
const DEFAULT_AUTH_REDIRECT_URL = 'https://beta.d1yasqjuytnxh5.amplifyapp.com/'

function authRedirectUrl(): string {
  const override = (import.meta.env.VITE_AUTH_REDIRECT_URL as string | undefined)?.trim()
  return override || DEFAULT_AUTH_REDIRECT_URL
}

const AuthContext = createContext<AuthContextValue | null>(null)

function readStoredApiAuth(): { user: AuthUser | null; token: string | null } {
  try {
    const token = localStorage.getItem(STORAGE_KEYS.authToken)
    const userRaw = localStorage.getItem(STORAGE_KEYS.authUser)
    if (!token || !userRaw) return { user: null, token: null }
    return { user: JSON.parse(userRaw) as AuthUser, token }
  } catch {
    return { user: null, token: null }
  }
}

function persistApiAuth(user: AuthUser, token: string) {
  localStorage.setItem(STORAGE_KEYS.authToken, token)
  localStorage.setItem(STORAGE_KEYS.authUser, JSON.stringify(user))
}

function clearApiAuth() {
  localStorage.removeItem(STORAGE_KEYS.authToken)
  localStorage.removeItem(STORAGE_KEYS.authUser)
}

function userFromSession(session: Session): AuthUser {
  return {
    id: session.user.id,
    email: session.user.email ?? '',
  }
}

function switchLocalUser(userId: string | null, reason: LocalScopeReason) {
  const changed = activateLocalDataScope(userId, reason)
  if (!changed) return
  invalidateActiveProgramCache()
  notifyTrainingLogChanged()
}

async function prepareAccountScope(userId: string, reason: LocalScopeReason) {
  switchLocalUser(userId, reason)
  await resolveOnboardingServerSignal(userId)
}

function preferredBackend(): AuthBackend {
  if (isSupabaseConfigured()) return 'supabase'
  if (isSyncAvailable()) return 'api'
  return null
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [authBackend, setAuthBackend] = useState<AuthBackend>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isSyncing, setIsSyncing] = useState(false)
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(() => readStoredLastSyncedAt())

  useEffect(() => {
    const onStatus = (event: Event) => {
      const detail = (event as CustomEvent<SyncStatusDetail>).detail
      if (!detail) return
      if (detail.ok) {
        setLastSyncedAt(detail.at)
        setError(null)
      } else {
        setError(detail.message)
      }
    }
    window.addEventListener(SYNC_STATUS_EVENT, onStatus)
    return () => window.removeEventListener(SYNC_STATUS_EVENT, onStatus)
  }, [])

  useEffect(() => {
    let cancelled = false
    let unsubscribe: (() => void) | undefined

    async function init() {
      if (isSupabaseConfigured()) {
        const { data } = await supabase.auth.getSession()
        if (cancelled) return

        if (data.session) {
          await prepareAccountScope(data.session.user.id, 'session')
          if (cancelled) return
          setUser(userFromSession(data.session))
          setToken(data.session.access_token)
          setAuthBackend('supabase')
          setIsSyncing(true)
          try {
            await pullAndMergeCloudConfig(data.session.user.id)
            if (!cancelled) reportSyncSuccess()
          } catch (err) {
            console.error('Initial Supabase sync failed:', err)
            if (!cancelled) reportSyncFailure(err)
          } finally {
            if (!cancelled) setIsSyncing(false)
          }
        } else {
          switchLocalUser(null, 'session')
        }

        let firstAuthEvent = true
        const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
          if (cancelled) return

          const isFirst = firstAuthEvent
          firstAuthEvent = false

          if (event === 'PASSWORD_RECOVERY') {
            setIsPasswordRecovery(true)
          }

          if (!session) {
            if (event === 'SIGNED_OUT') switchLocalUser(null, 'session')
            if (preferredBackend() === 'supabase') {
              setUser(null)
              setToken(null)
              setAuthBackend(null)
              setIsPasswordRecovery(false)
            }
            return
          }

          // The first event is the restored session. Later SIGNED_IN is an account switch
          // and must not inherit the previous account's local plan or onboarding flag.
          if (event === 'SIGNED_IN' || isFirst) {
            const reason: LocalScopeReason = isFirst ? 'session' : 'sign-in'
            void (async () => {
              await prepareAccountScope(session.user.id, reason)
              if (cancelled) return
              setUser(userFromSession(session))
              setToken(session.access_token)
              setAuthBackend('supabase')
            })()
            return
          }

          setUser(userFromSession(session))
          setToken(session.access_token)
          setAuthBackend('supabase')
        })
        unsubscribe = () => listener.subscription.unsubscribe()
      } else {
        switchLocalUser(null, 'session')
        const stored = readStoredApiAuth()
        if (cancelled) return
        setUser(stored.user)
        setToken(stored.token)
        if (stored.token) setAuthBackend('api')

        if (stored.token && isSyncAvailable()) {
          pullAndMerge(stored.token)
            .then(() => {
              if (!cancelled) reportSyncSuccess()
            })
            .catch((err) => {
              console.error('Initial sync failed:', err)
              if (!cancelled) reportSyncFailure(err)
            })
        }
      }

      if (!cancelled) setIsLoading(false)
    }

    init()

    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [])

  const syncNow = useCallback(async () => {
    if (!user) return
    setIsSyncing(true)
    setError(null)
    try {
      if (authBackend === 'supabase') {
        await pullAndMergeCloudConfig(user.id)
      } else if (authBackend === 'api' && token && isSyncAvailable()) {
        await pullAndMerge(token)
      } else {
        return
      }
      reportSyncSuccess()
    } catch (err) {
      console.error('Sync failed:', err)
      reportSyncFailure(err)
      throw err
    } finally {
      setIsSyncing(false)
    }
  }, [authBackend, token, user])

  const login = useCallback(async (email: string, password: string) => {
    setError(null)
    const backend = preferredBackend()

    if (backend === 'supabase') {
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      })
      if (authError) throw new Error(formatAuthError(authError))
      if (!data.session) throw new Error('Sign in failed')

      const nextUser = userFromSession(data.session)
      await prepareAccountScope(nextUser.id, 'sign-in')
      setUser(nextUser)
      setToken(data.session.access_token)
      setAuthBackend('supabase')
      setIsSyncing(true)
      try {
        await pullAndMergeCloudConfig(nextUser.id)
        reportSyncSuccess()
      } catch (err) {
        // Auth succeeded — surface sync failure without failing the login
        console.error('Cloud sync after login failed:', err)
        reportSyncFailure(err)
      } finally {
        setIsSyncing(false)
      }
      return
    }

    if (backend === 'api') {
      const result = await loginUser(email, password)
      persistApiAuth(result.user, result.token)
      setUser(result.user)
      setToken(result.token)
      setAuthBackend('api')
      setIsSyncing(true)
      try {
        await pullAndMerge(result.token)
        reportSyncSuccess()
      } catch (err) {
        console.error('Cloud sync after login failed:', err)
        reportSyncFailure(err)
      } finally {
        setIsSyncing(false)
      }
      return
    }

    throw new Error('Cloud sync is not configured')
  }, [])

  const register = useCallback(async (email: string, password: string) => {
    setError(null)
    const backend = preferredBackend()

    if (backend === 'supabase') {
      const { data, error: authError } = await supabase.auth.signUp({
        email,
        password,
        // Land confirmed accounts on setup, not Home. The route sends anyone already onboarded home.
        options: { emailRedirectTo: new URL(paths.onboarding(), authRedirectUrl()).toString() },
      })
      if (authError) throw new Error(formatAuthError(authError))

      // Email confirmation enabled: user exists but no session yet
      if (!data.session) {
        if (data.user) return { needsEmailConfirmation: true }
        throw new Error('Sign up failed')
      }

      const nextUser = userFromSession(data.session)
      await prepareAccountScope(nextUser.id, 'sign-in')
      setUser(nextUser)
      setToken(data.session.access_token)
      setAuthBackend('supabase')
      setIsSyncing(true)
      try {
        await pullAndMergeCloudConfig(nextUser.id)
        reportSyncSuccess()
      } catch (err) {
        console.error('Cloud sync after register failed:', err)
        reportSyncFailure(err)
      } finally {
        setIsSyncing(false)
      }
      return { needsEmailConfirmation: false }
    }

    if (backend === 'api') {
      const result = await registerUser(email, password)
      persistApiAuth(result.user, result.token)
      setUser(result.user)
      setToken(result.token)
      setAuthBackend('api')
      setIsSyncing(true)
      try {
        await pullAndMerge(result.token)
        reportSyncSuccess()
      } catch (err) {
        console.error('Cloud sync after register failed:', err)
        reportSyncFailure(err)
      } finally {
        setIsSyncing(false)
      }
      return { needsEmailConfirmation: false }
    }

    throw new Error('Cloud sync is not configured')
  }, [])

  const requestPasswordReset = useCallback(async (email: string) => {
    setError(null)
    if (!isSupabaseConfigured()) {
      throw new Error('Password reset requires Supabase')
    }

    const redirectTo = new URL(paths.login(), authRedirectUrl()).toString()
    const { error: authError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo,
    })
    if (authError) throw new Error(formatAuthError(authError))
  }, [])

  const updatePassword = useCallback(async (password: string) => {
    setError(null)
    if (!isSupabaseConfigured()) {
      throw new Error('Password reset requires Supabase')
    }

    const { data, error: authError } = await supabase.auth.updateUser({ password })
    if (authError) throw new Error(formatAuthError(authError))
    if (!data.user) throw new Error('Could not update password')

    setIsPasswordRecovery(false)

    const { data: sessionData } = await supabase.auth.getSession()
    if (sessionData.session) {
      const nextUser = userFromSession(sessionData.session)
      await prepareAccountScope(nextUser.id, 'session')
      setUser(nextUser)
      setToken(sessionData.session.access_token)
      setAuthBackend('supabase')
      setIsSyncing(true)
      try {
        await pullAndMergeCloudConfig(nextUser.id)
        reportSyncSuccess()
      } catch (err) {
        console.error('Cloud sync after password update failed:', err)
        reportSyncFailure(err)
      } finally {
        setIsSyncing(false)
      }
    }
  }, [])

  const logout = useCallback(async () => {
    if (authBackend === 'supabase' && isSupabaseConfigured()) {
      await supabase.auth.signOut()
    }
    clearApiAuth()
    switchLocalUser(null, 'session')
    clearStoredLastSyncedAt()
    setLastSyncedAt(null)
    setUser(null)
    setToken(null)
    setAuthBackend(null)
    setIsPasswordRecovery(false)
    setError(null)
  }, [authBackend])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      authBackend,
      isAuthenticated: Boolean(user && token),
      isSyncEnabled: isSyncAvailable(),
      isSupabaseEnabled: isSupabaseConfigured(),
      isCloudEnabled: isSupabaseConfigured() || isSyncAvailable(),
      isPasswordRecovery,
      isLoading,
      isSyncing,
      lastSyncedAt,
      error,
      login,
      register,
      requestPasswordReset,
      updatePassword,
      logout,
      syncNow,
      clearError: () => setError(null),
    }),
    [
      user,
      token,
      authBackend,
      isPasswordRecovery,
      isLoading,
      isSyncing,
      lastSyncedAt,
      error,
      login,
      register,
      requestPasswordReset,
      updatePassword,
      logout,
      syncNow,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return ctx
}
