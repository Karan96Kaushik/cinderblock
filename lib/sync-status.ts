/** User-facing cloud sync status. Does not change how settings or backups are stored. */

export const SYNC_STATUS_EVENT = 'cinderblock:sync-status'
const LAST_SYNCED_KEY = 'cinderblock_last_synced_at'

export type SyncStatusDetail = { ok: true; at: number } | { ok: false; message: string }

const TECHNICAL =
  /permission denied|password authentication|pgrst\d*|postgrest|postgres|relation ["']|column ["']|violates |syntax error|duplicate key|row-level security|42501|42p01|23505|jwt|invalid claim|schema cache|for table |for schema |sqlstate|undefined column/i

function rawMessage(err: unknown): string {
  if (err instanceof Error) return err.message.trim()
  if (typeof err === 'string') return err.trim()
  return ''
}

/** Short human copy. Never returns Postgres or PostgREST text. */
export function friendlySyncMessage(err: unknown, fallback = 'Try again in a moment.'): string {
  const text = rawMessage(err)
  const lower = text.toLowerCase()
  if (!text) return fallback

  if (/different account/.test(lower)) return 'This device belongs to another account.'
  if (/already this device/.test(lower)) return 'That is already this device.'
  if (/no training logs found/.test(lower)) return 'No logs found on that device.'

  if (/permission denied|42501|row-level security|policy/.test(lower)) {
    return 'Cloud sync is not enabled for this account yet.'
  }
  if (/jwt|invalid token|refresh token|session missing|not authenticated|unauthorized|\b401\b/.test(lower)) {
    return 'Sign in again to sync.'
  }
  if (/failed to fetch|networkerror|network request failed|load failed|offline|timeout|timed out|econn|fetch failed/.test(lower)) {
    return "Can't reach the server."
  }
  if (TECHNICAL.test(text)) return 'The server rejected the update.'

  if (text.length <= 110 && !/[{}<>]|\n|error:|exception|stack/.test(lower)) return text
  return fallback
}

export function readStoredLastSyncedAt(): number | null {
  try {
    const raw = localStorage.getItem(LAST_SYNCED_KEY)
    if (!raw) return null
    const value = Number(raw)
    return Number.isFinite(value) ? value : null
  } catch {
    return null
  }
}

export function clearStoredLastSyncedAt(): void {
  try {
    localStorage.removeItem(LAST_SYNCED_KEY)
  } catch {
    /* private mode */
  }
}

export function reportSyncSuccess(at = Date.now()): void {
  try {
    localStorage.setItem(LAST_SYNCED_KEY, String(at))
  } catch {
    /* private mode */
  }
  if (typeof window === 'undefined') return
  const detail: SyncStatusDetail = { ok: true, at }
  window.dispatchEvent(new CustomEvent(SYNC_STATUS_EVENT, { detail }))
}

export function reportSyncFailure(err: unknown): void {
  if (typeof window === 'undefined') return
  const detail: SyncStatusDetail = { ok: false, message: friendlySyncMessage(err) }
  window.dispatchEvent(new CustomEvent(SYNC_STATUS_EVENT, { detail }))
}

export function formatSyncedAgo(at: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000))
  if (seconds < 45) return 'Synced just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `Synced ${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `Synced ${hours} hr ago`
  const days = Math.round(hours / 24)
  return `Synced ${days} day ago`
}

export function syncStatusLine(opts: {
  cloudEnabled: boolean
  authenticated: boolean
  syncing: boolean
  error: string | null
  lastSyncedAt: number | null
  now?: number
}): string {
  if (!opts.cloudEnabled || !opts.authenticated) return 'Not syncing'
  if (opts.syncing) return 'Syncing…'
  if (opts.error) return `Not syncing · ${friendlySyncMessage(opts.error)}`
  if (opts.lastSyncedAt) return formatSyncedAgo(opts.lastSyncedAt, opts.now)
  return 'Not syncing'
}
