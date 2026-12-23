import { describe, expect, it } from 'vitest'
import foundation from '@/foundation-7-june.json'
import { createProgramTemplate, diagnoseProgramDocument, ProgramJsonManager, ProgramValidationError, setProgramPath, updateProgramDocument, validateProgramDocument, type ProgramDocument } from './index'
import { phaseLabel, workoutDays, workoutsInOrder, workoutTitle } from './week'

const exercise = (name: string, patch = {}) => ({ name, sets: 3, reps: '8-10', muscles: ['Chest'], notes: ['Slow'], ...patch })
const plan = (patch = {}): ProgramDocument =>
  createProgramTemplate({
    name: 'Plan',
    goal: ['Strength'],
    successMetrics: ['Add weight'],
    progression: { method: 'Double progression' },
    schedule: { day1: 'Push', day2: 'Rest', day3: 'Push B', day4: 'Rest', day5: 'Push + Run', day6: 'Rest', day7: 'Rest' },
    workouts: {
      pushB: { name: 'Push B', exercises: [exercise('Dips')] },
      spare: { name: 'Spare', exercises: [exercise('Curl')] },
      push: { name: 'Push', exercises: [exercise('Bench')] },
    },
    ...patch,
  })
const codes = (raw: unknown) => diagnoseProgramDocument(raw).map((issue) => issue.code)
const oneWorkout = (...exercises: unknown[]) => ({ ...plan(), workouts: { push: { name: 'Push', exercises } } })

describe('validating a plan', () => {
  it('accepts the built-in plan', () => {
    expect(validateProgramDocument(foundation).ok).toBe(true)
    expect(diagnoseProgramDocument(foundation).filter((issue) => issue.severity === 'error')).toEqual([])
  })

  it.each([
    ['unknown fields', { ...plan(), extra: 1 }, '$'],
    ['zero sets', oneWorkout(exercise('Bench', { sets: 0 })), 'workouts.push.exercises.0.sets'],
    ['half sets', oneWorkout(exercise('Bench', { sets: 2.5 })), 'workouts.push.exercises.0.sets'],
    ['a missing day', { ...plan(), schedule: { day1: 'Push' } }, 'schedule.day2'],
  ])('rejects %s and says where', (_name, raw, path) => {
    const result = validateProgramDocument(raw)
    expect(result.ok).toBe(false)
    expect(result.issues.map((issue) => issue.path)).toContain(path)
  })

  it('loads a JSON string and explains one it cannot read', () => {
    expect(ProgramJsonManager.from(JSON.stringify(plan())).get()).toEqual(plan())
    expect(() => ProgramJsonManager.from('{oops')).toThrow(ProgramValidationError)
    expect(() => ProgramJsonManager.from({})).toThrow(ProgramValidationError)
  })
})

describe('finding content problems', () => {
  it('finds none in a complete plan', () => {
    expect(codes(plan())).toEqual([])
  })

  it.each([
    ['no reps or duration', exercise('Bench', { reps: ' ' }), 'missing_reps_or_duration'],
    ['no name', exercise(' '), 'empty_name'],
    ['no muscles', exercise('Bench', { muscles: [] }), 'empty_muscles'],
    ['a blank note', exercise('Bench', { notes: [''] }), 'blank_note'],
    ['a bad video link', exercise('Bench', { refVideo: 'javascript:1' }), 'invalid_ref_video'],
  ])('reports an exercise with %s', (_name, item, code) => {
    expect(codes(oneWorkout(item))).toContain(code)
  })

  it('reports duplicates, empty workouts and days that match no workout', () => {
    expect(codes(oneWorkout(exercise('Bench'), exercise(' bench ')))).toContain('duplicate_exercise')
    expect(codes(oneWorkout())).toContain('empty_exercises')
    expect(codes({ ...plan(), workouts: {} })).toContain('no_workouts')
    expect(codes(plan({ schedule: { day1: 'Legs' } }))).toContain('schedule_workout_mismatch')
  })
})

describe('editing a plan', () => {
  it('sets a nested value without touching the original', () => {
    const before = plan()
    const after = setProgramPath(before, 'workouts.push.exercises.0.sets', 5)
    expect(after.workouts.push!.exercises[0]!.sets).toBe(5)
    expect(before).toEqual(plan())
  })

  it('rejects an empty path or one through a plain value', () => {
    expect(() => setProgramPath(plan(), '', 1)).toThrow('empty')
    expect(() => setProgramPath(plan(), 'name.first', 1)).toThrow('non-object')
  })

  it('merges objects, replaces lists and ignores undefined', () => {
    const after = updateProgramDocument(plan(), { name: undefined, goal: ['Size'], schedule: { day2: 'Run' } })
    expect(after).toMatchObject({ name: 'Plan', goal: ['Size'], schedule: { day1: 'Push', day2: 'Run' } })
  })

  it('hands out copies, so a caller cannot change the stored plan', () => {
    const manager = ProgramJsonManager.from(plan())
    manager.get().name = 'Changed'
    expect(manager.get().name).toBe('Plan')
  })
})

describe('the training week', () => {
  it('orders workouts by day, unscheduled last', () => {
    expect(workoutsInOrder(plan()).map(([key]) => key)).toEqual(['push', 'pushB', 'spare'])
  })

  it('does not mistake "Push B" for "Push"', () => {
    expect(workoutDays(plan(), 'push')).toEqual(['day1', 'day5'])
    expect(workoutDays(plan(), 'pushB')).toEqual(['day3'])
  })

  it('labels workouts and phases for people', () => {
    expect(workoutTitle(plan(), 'push')).toBe('Monday & Friday – Push')
    expect(workoutTitle(plan(), 'spare')).toBe('Spare')
    expect(['week1-2', 'week9+', 'Week 3', 'Deload'].map(phaseLabel)).toEqual([
      'Weeks 1–2', 'Week 9 onwards', 'Week 3', 'Deload',
    ])
  })
})
