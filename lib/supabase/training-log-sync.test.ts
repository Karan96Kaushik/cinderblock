// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDeviceId } from '@/lib/device-id'
import { activateLocalDataScope } from '@/lib/local-user-scope'
import { DEFAULT_RUNNING_PLAN, readRunLog, writeRunLog } from '@/lib/running'
import { DEFAULT_SETTINGS, readSettings } from '@/lib/settings'
import { readBodyMetrics, readGymLog, writeGymLog } from '@/lib/sync/storage'
import { buildTrainingLogsBackup } from '@/lib/training-backup'
import { bindLocalDataToAccount, readBoundAccountId } from './account-scope'
import { uploadCloudBackup } from './backups'
import { isPermissionDeniedError } from './permission-error'
import { restoreTrainingBackupLocally } from './restore'
import { importTrainingLogFromDevice, pullAndMergeTrainingLog, scheduleTrainingLogBackup } from './training-log-sync'

const db = vi.hoisted(() => ({
  /** Stored training logs by device id. */
  rows: {} as Record<string, unknown>,
  upsert: vi.fn(),
  insert: vi.fn(),
  error: null as { message: string } | null,
}))
vi.mock('@/utils/supabase', () => ({
  isSupabaseConfigured: () => true,
  supabase: {
    from: () => {
      const filters: Record<string, string> = {}
      const query = {
        select: () => query,
        eq: (column: string, value: string) => ((filters[column] = value), query),
        maybeSingle: async () => {
          const payload = db.rows[filters.device_id!]
          return { data: payload ? { payload } : null, error: db.error }
        },
        upsert: async (row: unknown) => (db.upsert(row), { error: db.error }),
        insert: db.insert,
      }
      return query
    },
  },
}))

const day = (note: string, updatedAt: number) => ({ note, updatedAt })
const run = (id: string, completedAt: number) => ({ id, date: '2026-01-01', plan: DEFAULT_RUNNING_PLAN, completedAt })
const uploaded = () => db.upsert.mock.lastCall![0] as { device_id: string; payload: Record<string, unknown> }

beforeEach(() => {
  localStorage.clear()
  db.rows = {}
  db.error = null
  vi.clearAllMocks()
  activateLocalDataScope(null, 'session')
  activateLocalDataScope('me', 'session')
  bindLocalDataToAccount('me')
})
afterEach(() => vi.useRealTimers())

describe('syncing logs with the cloud', () => {
  it('uploads this device when the cloud has nothing', async () => {
    writeRunLog([run('a', 1)])
    await pullAndMergeTrainingLog('me')
    expect(uploaded()).toMatchObject({ user_id: 'me', device_id: getDeviceId(), payload: { runLog: [run('a', 1)] } })
  })

  it('combines both sides, stores the result and uploads it', async () => {
    writeGymLog({ mon: day('local', 5), tue: day('local', 1) } as never)
    writeRunLog([run('a', 1), run('b', 9)])
    db.rows[getDeviceId()] = {
      gymLog: { tue: day('cloud', 2) },
      runLog: [run('b', 2), run('c', 3)],
      bodyMetrics: [{ date: '2026-01-01', weight: '80', updatedAt: 1 }],
    }
    await pullAndMergeTrainingLog('me')
    expect(readGymLog()).toMatchObject({ mon: { note: 'local' }, tue: { note: 'cloud' } })
    expect(readRunLog().map((item) => [item.id, item.completedAt])).toEqual([['b', 9], ['c', 3], ['a', 1]])
    expect(readBodyMetrics()).toHaveLength(1)
    expect(uploaded().payload).toMatchObject({ gymLog: { tue: { note: 'cloud' } } })
  })

  it('leaves local logs alone when the cloud cannot be read', async () => {
    writeRunLog([run('a', 1)])
    db.error = { message: 'permission denied' }
    await expect(pullAndMergeTrainingLog('me')).rejects.toThrow('permission denied')
    expect(readRunLog()).toEqual([run('a', 1)])
    expect(db.upsert).not.toHaveBeenCalled()
  })

  it("never uploads another account's logs", async () => {
    vi.useFakeTimers()
    bindLocalDataToAccount('someone-else')
    await pullAndMergeTrainingLog('me')
    scheduleTrainingLogBackup('me')
    await vi.runAllTimersAsync()
    expect(db.upsert).not.toHaveBeenCalled()
    await expect(uploadCloudBackup('me')).rejects.toThrow('different account')
    expect(db.insert).not.toHaveBeenCalled()
  })

  it('uploads once for a burst of changes', async () => {
    vi.useFakeTimers()
    for (let i = 0; i < 3; i += 1) scheduleTrainingLogBackup('me')
    await vi.runAllTimersAsync()
    expect(db.upsert).toHaveBeenCalledTimes(1)
  })
})

describe("importing another device's logs", () => {
  it('adds them to this device', async () => {
    writeRunLog([run('a', 1)])
    db.rows.phone = { gymLog: {}, runLog: [run('b', 2)], bodyMetrics: [] }
    expect(await importTrainingLogFromDevice('me', 'phone')).toEqual({ gymDays: 0, runs: 2, metrics: 0 })
    expect(uploaded().device_id).toBe(getDeviceId())
  })

  it('explains when it cannot', async () => {
    await expect(importTrainingLogFromDevice('me', getDeviceId())).rejects.toThrow('already this device')
    await expect(importTrainingLogFromDevice('me', 'phone')).rejects.toThrow('No training logs')
    bindLocalDataToAccount('someone-else')
    await expect(importTrainingLogFromDevice('me', 'phone')).rejects.toThrow('different account')
  })
})

describe('restoring a backup', () => {
  it('brings back exactly what was saved', () => {
    writeGymLog({ mon: day('kept', 5) } as never)
    writeRunLog([run('a', 1)])
    const backup = buildTrainingLogsBackup()
    backup.settings = { ...DEFAULT_SETTINGS, theme: 'cream' }
    writeRunLog([])
    writeGymLog({})
    localStorage.removeItem('cinderblock_bound_account_id')

    expect(restoreTrainingBackupLocally(backup, 'me')).toMatchObject({ gymDays: 1, runs: 1, metrics: 0 })
    expect(readGymLog()).toMatchObject({ mon: { note: 'kept' } })
    expect(readRunLog()).toEqual([run('a', 1)])
    expect(readSettings().theme).toBe('cream')
    expect(readBoundAccountId()).toBe('me')
  })
})

it('recognises permission errors', () => {
  expect(isPermissionDeniedError(new Error('new row violates row-level security policy'))).toBe(true)
  expect(isPermissionDeniedError('HTTP 403')).toBe(true)
  expect(isPermissionDeniedError(new Error('Failed to fetch'))).toBe(false)
  expect(isPermissionDeniedError(null)).toBe(false)
})
