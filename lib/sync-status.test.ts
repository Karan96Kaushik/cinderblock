import { describe, expect, it } from 'vitest'
import { friendlySyncMessage, syncStatusLine } from './sync-status'

describe('friendlySyncMessage', () => {
  it('hides raw Postgres permission errors', () => {
    const text = friendlySyncMessage(new Error('permission denied for table user_settings'))
    expect(text.toLowerCase()).not.toContain('permission denied')
    expect(text.toLowerCase()).not.toContain('user_settings')
    expect(text.length).toBeLessThan(80)
  })

  it('hides PostgREST codes', () => {
    const text = friendlySyncMessage('PGRST301: JWT expired')
    expect(text.toLowerCase()).not.toContain('pgrst')
    expect(text.toLowerCase()).not.toContain('jwt')
  })

  it('keeps short human messages', () => {
    expect(friendlySyncMessage(new Error('No training logs found for that device.'))).toBe(
      'No logs found on that device.',
    )
  })
})

describe('syncStatusLine', () => {
  const base = {
    cloudEnabled: true,
    authenticated: true,
    syncing: false,
    error: null,
    lastSyncedAt: null,
    now: 1_700_000_000_000,
  }

  it('shows a relative synced time', () => {
    expect(
      syncStatusLine({ ...base, lastSyncedAt: base.now - 2 * 60 * 1000 }),
    ).toBe('Synced 2 min ago')
  })

  it('prefers a friendly failure over a stale timestamp', () => {
    const line = syncStatusLine({
      ...base,
      error: 'permission denied for table user_backups',
      lastSyncedAt: base.now - 60_000,
    })
    expect(line.startsWith('Not syncing')).toBe(true)
    expect(line.toLowerCase()).not.toContain('permission denied')
  })
})
