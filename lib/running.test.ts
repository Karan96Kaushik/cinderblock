// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { activateLocalDataScope } from '@/lib/local-user-scope'
import {
  buildLoggedRunPlan, DEFAULT_RUNNING_PLAN, deleteRunSession, formatTimer, getCurrentWeekRuns,
  groupRunsByDate, hasResumableRunSession, readActiveRunSession, readDefaultRunningPlan, readRunLog,
  removeRunsOlderThan, restoreActiveRunSession, saveRunSession, writeActiveRunSession,
  writeDefaultRunningPlan, writeRunLog, type ActiveRunSession, type RunSessionLog,
} from './running'

const plan = { warmupMinutes: 5, runMinutes: 30, cooldownMinutes: 5 }
const NOW = new Date('2026-03-11T12:00:00').getTime() // a Wednesday
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const run = (id: string, completedAt = NOW, date = '2026-03-11'): RunSessionLog => ({ id, date, plan, completedAt })
const session = (patch: Partial<ActiveRunSession> = {}): ActiveRunSession => ({
  plan, phaseIndex: 0, phaseStartedAt: NOW, remainingSeconds: 300, running: true, started: true, updatedAt: NOW, ...patch,
})

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  localStorage.clear()
  activateLocalDataScope('me', 'session')
})
afterEach(() => vi.useRealTimers())

describe('resuming a run after a refresh', () => {
  it('counts the time that passed while the page was closed', () => {
    vi.setSystemTime(NOW + 2 * MINUTE)
    expect(restoreActiveRunSession(session())).toMatchObject({ phaseIndex: 0, remaining: 180, running: true })
  })

  it('does not count time while paused', () => {
    vi.setSystemTime(NOW + 60 * MINUTE)
    const paused = session({ running: false, phaseStartedAt: null, remainingSeconds: 120 })
    expect(restoreActiveRunSession(paused)).toMatchObject({ remaining: 120, running: false, finished: false })
  })

  it('moves on to the next phase when the current one ran out', () => {
    vi.setSystemTime(NOW + 5 * MINUTE)
    expect(restoreActiveRunSession(session())).toMatchObject({ phaseIndex: 1, remaining: 1800, running: true })
  })

  it('finishes and forgets the run once the cooldown ran out', () => {
    writeActiveRunSession(session({ phaseIndex: 2 }))
    expect(hasResumableRunSession()).toBe(true)
    vi.setSystemTime(NOW + 5 * MINUTE)
    expect(hasResumableRunSession()).toBe(false)
    expect(readActiveRunSession()).toBeNull()
  })

  it('goes back to the start when the run was never started', () => {
    expect(restoreActiveRunSession(session({ started: false, phaseIndex: 2 }))).toMatchObject({
      phaseIndex: 0, remaining: 300, running: false, started: false,
    })
  })

  it('has nothing to resume from missing or broken data', () => {
    expect(hasResumableRunSession()).toBe(false)
    localStorage.setItem('cinderblock_active_run::me', '{oops')
    expect(readActiveRunSession()).toBeNull()
  })
})

describe('what gets logged when a run ends early', () => {
  it.each([
    ['during warmup', 0, 100, 0],
    ['as the run starts', 1, 1800, 0],
    ['seconds into the run', 1, 1790, 1],
    ['part-way through the run', 1, 1800 - 12 * 60, 12],
    ['during cooldown', 2, 60, 30],
  ])('%s', (_name, phase, remaining, runMinutes) => {
    expect(buildLoggedRunPlan(plan, phase, remaining)).toEqual({ ...plan, runMinutes })
  })
})

describe('the run log', () => {
  it('saves newest first and deletes by id', () => {
    const first = saveRunSession(plan, '2026-03-11')
    vi.setSystemTime(NOW + 1000)
    const second = saveRunSession(plan, '2026-03-11', { endedEarly: true })
    expect(readRunLog()).toEqual([second, first])
    expect(first).not.toHaveProperty('endedEarly')
    deleteRunSession(second.id)
    expect(readRunLog()).toEqual([first])
  })

  it('removes only runs older than the limit', () => {
    writeRunLog([run('new'), run('edge', NOW - 30 * DAY), run('old', NOW - 31 * DAY)])
    removeRunsOlderThan(30)
    expect(readRunLog().map((item) => item.id)).toEqual(['new', 'edge'])
  })

  it('counts Monday to Sunday as this week', () => {
    const days = ['2026-03-08', '2026-03-09', '2026-03-15', '2026-03-16']
    const runs = days.map((date) => run(date, NOW, date))
    expect(getCurrentWeekRuns(runs).map((item) => item.date)).toEqual(['2026-03-09', '2026-03-15'])
  })

  it('groups runs by day, latest first', () => {
    const grouped = groupRunsByDate([run('a', 1), run('b', 2), run('c', 3, '2026-03-10')])
    expect(grouped['2026-03-11']!.map((item) => item.id)).toEqual(['b', 'a'])
    expect(grouped['2026-03-10']).toHaveLength(1)
  })
})

describe('the default run plan', () => {
  it('remembers a valid plan', () => {
    writeDefaultRunningPlan({ ...plan, runMinutes: 45 })
    expect(readDefaultRunningPlan().runMinutes).toBe(45)
  })

  it('refuses impossible times and ignores broken stored ones', () => {
    writeDefaultRunningPlan({ ...plan, runMinutes: 0 })
    writeDefaultRunningPlan({ ...plan, runMinutes: 181 })
    expect(readDefaultRunningPlan()).toEqual(DEFAULT_RUNNING_PLAN)
    localStorage.setItem('cinderblock_default_running_plan::me', '{"runMinutes":"x"}')
    expect(readDefaultRunningPlan()).toEqual(DEFAULT_RUNNING_PLAN)
  })

  it('formats the timer', () => {
    expect([0, 65, 3600].map(formatTimer)).toEqual(['0:00', '1:05', '60:00'])
  })
})
