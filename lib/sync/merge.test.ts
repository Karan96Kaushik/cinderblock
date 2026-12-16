// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GymStore } from '@/components/gym/gym-tracker'
import type { MetricsStore } from '@/components/metrics/metrics-tracker'
import { activateLocalDataScope } from '@/lib/local-user-scope'
import { mergeBodyMetrics, mergeGymLogs } from './merge'
import { readBodyMetrics, readGymLog, writeBodyMetrics, writeGymLog } from './storage'

describe('merging logs', () => {
  it('keeps days from both sides and the newer copy of a shared day', () => {
    const merged = mergeGymLogs(
      { mon: { updatedAt: 5, v: 'local' }, tue: { updatedAt: 1, v: 'local' } } as never,
      { tue: { updatedAt: 2, v: 'remote' }, wed: { updatedAt: 1, v: 'remote' } } as never,
    )
    expect(merged).toMatchObject({ mon: { v: 'local' }, tue: { v: 'remote' }, wed: { v: 'remote' } })
  })

  it('merges measurements by date, newest first, and skips undated ones', () => {
    const merged = mergeBodyMetrics<{ date?: string; updatedAt?: number; kg: number }>(
      [{ date: '2026-01-01', updatedAt: 2, kg: 80 }, { kg: 1 }],
      [{ date: '2026-01-01', updatedAt: 1, kg: 81 }, { date: '2026-02-01', kg: 79 }],
    )
    expect(merged.map((item) => item.kg)).toEqual([79, 80])
  })
})

describe('edit times', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    activateLocalDataScope('a', 'session')
  })
  afterEach(() => vi.useRealTimers())

  it('logging one day does not make other days look newly edited', () => {
    const day = (note: string) => ({ workout: 'upperA', note }) as never
    vi.setSystemTime(1000)
    writeGymLog({ '2026-01-01': day('old') } as GymStore)
    vi.setSystemTime(2000)
    writeGymLog({ ...readGymLog(), '2026-01-02': day('new') } as GymStore)
    const log = readGymLog() as Record<string, { updatedAt?: number }>
    expect(log['2026-01-01']!.updatedAt).toBe(1000)
    expect(log['2026-01-02']!.updatedAt).toBe(2000)

    // Another device edited the old day in between, so its copy must win.
    const merged = mergeGymLogs(log, { '2026-01-01': { updatedAt: 1500 } })
    expect(merged['2026-01-01']!.updatedAt).toBe(1500)
  })

  it('keeps the time of a merged-in copy, but a restored older copy counts as a new edit', () => {
    const day = (note: string, updatedAt?: number) =>
      ({ '2026-01-01': { note, updatedAt } }) as unknown as GymStore
    const time = () => (readGymLog()['2026-01-01'] as { updatedAt?: number }).updatedAt
    vi.setSystemTime(1000)
    writeGymLog(day('mine'))
    vi.setSystemTime(3000)
    writeGymLog(day('merged', 2000))
    expect(time()).toBe(2000)
    writeGymLog(day('from backup', 500))
    expect(time()).toBe(3000)
  })

  it('does the same for measurements, and stamps the one that changed', () => {
    const entry = (date: string, weight: number) => ({ date, weight }) as never
    vi.setSystemTime(1000)
    writeBodyMetrics([entry('2026-01-01', 80), entry('2026-01-02', 81)] as MetricsStore)
    vi.setSystemTime(2000)
    writeBodyMetrics(
      readBodyMetrics().map((item) =>
        item.date === '2026-01-02' ? ({ ...item, weight: 79 } as never) : item,
      ),
    )
    const times = readBodyMetrics().map((item) => (item as { updatedAt?: number }).updatedAt)
    expect(times).toEqual([2000, 1000])
  })
})
