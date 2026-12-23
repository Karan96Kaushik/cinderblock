// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadRestTimerState, readActiveRestTimer, writeActiveRestTimer } from './rest-timer'

const NOW = Date.parse('2026-01-01T10:00:00.000Z')
const timer = {
  workoutDate: '2026-01-01', exerciseName: 'Squat', durationSeconds: 120, remainingSeconds: 120,
  running: true, startedAtIso: new Date(NOW).toISOString(), open: true, finished: false,
}
const load = (exercise = 'Squat', date = '2026-01-01') => loadRestTimerState(date, exercise)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  localStorage.clear()
})
afterEach(() => vi.useRealTimers())

describe('rest timer across a refresh', () => {
  it('keeps counting while the page is closed', () => {
    writeActiveRestTimer(timer)
    vi.setSystemTime(NOW + 45_000)
    expect(load()).toMatchObject({ remaining: 75, running: true, finished: false })
  })

  it('holds its time while paused', () => {
    writeActiveRestTimer({ ...timer, running: false, startedAtIso: null, remainingSeconds: 50 })
    vi.setSystemTime(NOW + 600_000)
    expect(load()).toMatchObject({ remaining: 50, running: false, startedAtIso: null })
  })

  it('reports finished once, then clears itself', () => {
    writeActiveRestTimer(timer)
    vi.setSystemTime(NOW + 120_000)
    expect(load()).toMatchObject({ remaining: 0, running: false, finished: true })
    expect(readActiveRestTimer()).toBeNull()
  })

  it('belongs to one exercise on one day', () => {
    writeActiveRestTimer(timer)
    expect(load('Bench')).toMatchObject({ duration: 0, open: false })
    expect(load('Squat', '2026-01-02')).toMatchObject({ duration: 0, open: false })
    expect(load().duration).toBe(120)
  })

  it('ignores broken or incomplete saved data', () => {
    const key = 'cinderblock_active_rest_timer'
    for (const raw of ['{oops', 'null', JSON.stringify({ ...timer, durationSeconds: 0 }), '{"workoutDate":"x"}']) {
      localStorage.setItem(key, raw)
      expect(readActiveRestTimer()).toBeNull()
    }
  })
})
