// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getDeviceId, isLegacyDeviceId, migrateLegacyDeviceIdIfNeeded, peekPreviousDeviceId } from './device-id'

type Row = { device_id: string; payload: unknown; updated_at: string }
const db = vi.hoisted(() => ({ logs: [] as Row[], error: null as { message: string } | null }))

/** Just enough of the client for the training-log rows; backups have nothing to assert. */
vi.mock('@/utils/supabase', () => ({
  supabase: {
    from: (table: string) => {
      let run = () => ({ data: db.logs.map((row) => ({ ...row })) as Row[] | null, error: null as unknown })
      const filters: Record<string, string> = {}
      const matching = (row: Row) => row.device_id === filters.device_id
      const query = {
        select: () => query,
        in: () => query,
        eq: (column: string, value: string) => ((filters[column] = value), query),
        insert: (row: Row) => ((run = () => (db.logs.push(row), { data: null, error: null })), query),
        update: (patch: Partial<Row>) => {
          run = () => {
            if (table === 'user_training_logs') db.logs.filter(matching).forEach((row) => Object.assign(row, patch))
            return { data: null, error: db.error }
          }
          return query
        },
        delete: () => {
          run = () => ((db.logs = db.logs.filter((row) => !matching(row))), { data: null, error: null })
          return query
        },
        then: (resolve: (value: unknown) => void) => resolve(run()),
      }
      return query
    },
  },
}))

const OLD = '3f2504e0-4f89-41d3-9a0c-0305e82c3301'
const row = (device_id: string, payload: string, updated_at = '2026-01-01T00:00:00Z'): Row => ({ device_id, payload, updated_at })

beforeEach(() => {
  localStorage.clear()
  db.logs = []
  db.error = null
})

describe('device id', () => {
  it('is the same again after the browser data is cleared', () => {
    const id = getDeviceId()
    localStorage.clear()
    expect(getDeviceId()).toBe(id)
    expect(isLegacyDeviceId(id)).toBe(false)
    expect(isLegacyDeviceId(OLD)).toBe(true)
  })

  it('remembers an older id so its data can be moved', () => {
    localStorage.setItem('cinderblock_device_id', OLD)
    expect(getDeviceId()).not.toBe(OLD)
    expect(peekPreviousDeviceId()).toBe(OLD)
  })
})

describe('moving data from an older device id', () => {
  beforeEach(() => localStorage.setItem('cinderblock_device_id', OLD))

  it('moves the old row to the new id', async () => {
    db.logs = [row(OLD, 'old')]
    await migrateLegacyDeviceIdIfNeeded('me')
    expect(db.logs).toMatchObject([{ device_id: getDeviceId(), payload: 'old' }])
    expect(peekPreviousDeviceId()).toBeNull()
  })

  it.each([
    ['2026-02-01T00:00:00Z', 'old'],
    ['2025-12-01T00:00:00Z', 'new'],
  ])('keeps the newer of two rows (old one from %s)', async (oldTime, kept) => {
    const id = getDeviceId()
    db.logs = [row(OLD, 'old', oldTime), row(id, 'new')]
    await migrateLegacyDeviceIdIfNeeded('me')
    expect(db.logs).toMatchObject([{ device_id: id, payload: kept }])
  })

  it('tries again later when the cloud refuses', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    db.logs = [row(OLD, 'old')]
    db.error = { message: 'offline' }
    await migrateLegacyDeviceIdIfNeeded('me')
    expect(db.logs).toMatchObject([{ device_id: OLD }])
    expect(peekPreviousDeviceId()).toBe(OLD)
  })
})
