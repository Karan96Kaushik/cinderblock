import { BODY_METRICS_STORAGE_KEY, GYM_LOG_STORAGE_KEY } from '@/lib/scoped-local-keys'

export const STORAGE_KEYS = {
  gymLog: GYM_LOG_STORAGE_KEY,
  bodyMetrics: BODY_METRICS_STORAGE_KEY,
  authToken: 'cinderblock_auth_token',
  authUser: 'cinderblock_auth_user',
} as const

export type AuthUser = {
  id: string
  email: string
}

export type SyncPayload = {
  gymLog: Record<string, unknown>
  bodyMetrics: unknown[]
  updatedAt: string | null
}

export type Timestamped = { updatedAt?: number; date?: string }
