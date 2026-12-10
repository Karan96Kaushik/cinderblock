import { describe, expect, it } from 'vitest'
import { validateProgramDocument, type ProgramDocument } from '@/lib/program-json'
import { applyCoachPatch, type CoachPatch } from './coach-patch'
import { buildStarterPlan } from './starter-plan'

const empty: CoachPatch = {
  name: '',
  goal: [],
  globalNotes: [],
  schedule: [],
  removeWorkouts: [],
  addWorkouts: [],
  renameWorkouts: [],
  removeExercises: [],
  replaceExercises: [],
  addExercises: [],
}

const ex = (name: string) => ({
  name,
  sets: 3,
  reps: '8-12',
  duration: null,
  seconds: null,
  muscles: ['Chest'],
  refVideo: null,
  notes: ['Control the lowering'],
})

function starter(): ProgramDocument {
  return buildStarterPlan(() => 0).program
}

describe('applyCoachPatch', () => {
  it('leaves the plan untouched for an empty patch', () => {
    const plan = starter()
    const result = applyCoachPatch(plan, empty)
    expect(result.changed).toBe(false)
    expect(result.plan).toEqual(plan)
    expect(result.plan).not.toBe(plan)
  })

  it('replaces, removes and inserts exercises by name', () => {
    const plan = starter()
    const [key] = Object.keys(plan.workouts)
    const [first, second] = plan.workouts[key].exercises
    const result = applyCoachPatch(plan, {
      ...empty,
      replaceExercises: [{ workout: key, name: first.name.toUpperCase(), exercise: ex('Machine Chest Press') }],
      removeExercises: [{ workout: key, name: second.name }],
      addExercises: [{ workout: key, after: '', exercise: ex('Cable Fly') }],
    })
    const names = result.plan.workouts[key].exercises.map((e) => e.name)
    expect(names[0]).toBe('Cable Fly')
    expect(names[1]).toBe('Machine Chest Press')
    expect(names).not.toContain(second.name)
    expect(result.plan.workouts[key].exercises[1].duration).toBeUndefined()
    expect(result.skipped).toEqual([])
    expect(validateProgramDocument(result.plan).ok).toBe(true)
  })

  it('keeps the schedule in step with workout renames and removals', () => {
    const plan = starter()
    const keys = Object.keys(plan.workouts)
    const [a, b] = keys
    const oldName = plan.workouts[a].name
    const removedName = plan.workouts[b].name
    const result = applyCoachPatch(plan, {
      ...empty,
      renameWorkouts: [{ key: a, name: 'Push Day' }],
      removeWorkouts: [b],
    })
    const days = Object.values(result.plan.schedule)
    expect(days).not.toContain(oldName)
    expect(days).not.toContain(removedName)
    expect(days).toContain('Push Day')
  })

  it('adds a workout and schedules it', () => {
    const plan = starter()
    const result = applyCoachPatch(plan, {
      ...empty,
      addWorkouts: [{ key: 'armsA', name: 'Arms', exercises: [ex('Cable Curl')] }],
      schedule: [{ day: 'day7', value: 'Arms' }],
    })
    expect(result.plan.workouts.armsA.name).toBe('Arms')
    expect(result.plan.schedule.day7).toBe('Arms')
  })

  it('skips edits that point at missing workouts or exercises', () => {
    const plan = starter()
    const [key] = Object.keys(plan.workouts)
    const result = applyCoachPatch(plan, {
      ...empty,
      removeExercises: [{ workout: key, name: 'Not An Exercise' }],
      replaceExercises: [{ workout: 'ghost', name: 'x', exercise: ex('y') }],
    })
    expect(result.changed).toBe(false)
    expect(result.skipped).toHaveLength(2)
  })
})
