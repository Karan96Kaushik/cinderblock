// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_PROGRAM_ID, getActiveProgram, getActiveProgramId, getDefaultFoundationProgram,
  invalidateActiveProgramCache, normalizeActivePlanPayload, subscribeActiveProgram, writeActiveProgram,
} from './active-plan'
import { activateLocalDataScope } from './local-user-scope'
import { getWorkoutLabel, getWorkoutLogLabel, isWorkoutKey, program } from './program'
import { DEFAULT_RUNNING_PLAN } from './running'

const custom = { ...getDefaultFoundationProgram(), name: 'Custom' }
const running = { warmupMinutes: 3, runMinutes: 20, cooldownMinutes: 3 }

beforeEach(() => {
  localStorage.clear()
  activateLocalDataScope(null, 'session')
  activateLocalDataScope('me', 'session')
  invalidateActiveProgramCache()
})

describe('reading a plan from the cloud', () => {
  it('keeps a valid plan', () => {
    expect(normalizeActivePlanPayload({ programId: ' mine ', program: custom, running })).toEqual({
      programId: 'mine', program: custom, running,
    })
  })

  it('upgrades an old row that held only run times', () => {
    expect(normalizeActivePlanPayload(running)).toMatchObject({ programId: DEFAULT_PROGRAM_ID, running })
  })

  it('falls back to the built-in plan for a broken program but keeps the run times', () => {
    const plan = normalizeActivePlanPayload({ programId: 'mine', program: { name: 'x' }, running })
    expect(plan).toMatchObject({ programId: DEFAULT_PROGRAM_ID, running })
    expect(plan.program).toEqual(getDefaultFoundationProgram())
    expect(normalizeActivePlanPayload(null).running).toEqual(DEFAULT_RUNNING_PLAN)
  })
})

describe('the active plan', () => {
  it('survives a reload', () => {
    writeActiveProgram('mine', custom)
    invalidateActiveProgramCache()
    expect(getActiveProgramId()).toBe('mine')
    expect(getActiveProgram().name).toBe('Custom')
  })

  it('refuses an invalid plan and keeps the current one', () => {
    writeActiveProgram('mine', custom)
    writeActiveProgram('bad', { name: 'Bad' } as never)
    expect(getActiveProgramId()).toBe('mine')
  })

  it('uses the built-in plan when the stored one is broken', () => {
    localStorage.setItem('cinderblock_active_program::me', '{oops')
    invalidateActiveProgramCache()
    expect(getActiveProgramId()).toBe(DEFAULT_PROGRAM_ID)
  })

  it('tells listeners about a change until they unsubscribe', () => {
    const heard = vi.fn()
    const stop = subscribeActiveProgram(heard)
    writeActiveProgram('mine', custom)
    writeActiveProgram('mine', custom, { silent: true })
    stop()
    writeActiveProgram('mine', custom)
    expect(heard).toHaveBeenCalledTimes(1)
  })
})

describe('workout names', () => {
  it('follow the active plan', () => {
    writeActiveProgram('mine', { ...custom, workouts: { legs: { name: 'Leg day', exercises: [] } } })
    expect(program.name).toBe('Custom')
    expect(getWorkoutLabel('legs')).toBe('Leg day')
    expect(getWorkoutLabel('rest')).toBe('Rest day')
    expect(getWorkoutLabel('gone')).toBe('gone')
    expect(['legs', 'rest', 'upperA', 'toString'].map(isWorkoutKey)).toEqual([true, true, false, false])
  })

  it('stay as they were when an old workout was logged', () => {
    expect(getWorkoutLogLabel({ workoutKey: 'upperA', workoutName: 'Old name' })).toBe('Old name')
    const old = { ...custom, workouts: { gone: { name: 'Retired', exercises: [] } } }
    expect(getWorkoutLogLabel({ workoutKey: 'gone' }, old)).toBe('Retired')
  })
})
