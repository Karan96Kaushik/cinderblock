import { describe, expect, it } from 'vitest'
import { validateProgramDocument } from '@/lib/program-json'
import { buildStarterPlan } from './starter-plan'
import { buildOnboardingCoachPrompt } from './coach-protocol'
import {
  applyExerciseEdits,
  catalogueToProgramExercise,
  customExercise,
  occurrences,
  removalEmptiesWorkout,
  replacementOptions,
  summariseEdits,
  type ExerciseEdit,
} from './exercise-edits'

const { program } = buildStarterPlan(() => 0.5)
const firstWorkout = Object.values(program.workouts)[0]!
const target = firstWorkout.exercises[0]!

describe('exercise edits', () => {
  it('removes an exercise from every day it appears', () => {
    const next = applyExerciseEdits(program, [{ kind: 'remove', name: target.name }])
    expect(occurrences(next, target.name)).toBe(0)
    expect(validateProgramDocument(next).ok).toBe(true)
  })

  it('replaces an exercise and keeps the sets', () => {
    const [option] = replacementOptions(program, target, [], 'all')
    expect(option).toBeDefined()
    const to = catalogueToProgramExercise(option!, 5)
    const next = applyExerciseEdits(program, [{ kind: 'replace', from: target.name, to }])
    expect(occurrences(next, target.name)).toBe(0)
    expect(occurrences(next, option!.name)).toBeGreaterThan(0)
    const swapped = Object.values(next.workouts).flatMap((w) => w.exercises).find((e) => e.name === option!.name)
    expect(swapped?.sets).toBe(target.sets)
    expect(validateProgramDocument(next).ok).toBe(true)
  })

  it('is idempotent, so a coach result cannot bring a rejected exercise back', () => {
    const edits: ExerciseEdit[] = [{ kind: 'remove', name: target.name }]
    const once = applyExerciseEdits(program, edits)
    expect(applyExerciseEdits(once, edits)).toEqual(once)
    // The coach returns the original plan again; the edit takes it out again.
    expect(occurrences(applyExerciseEdits(program, edits), target.name)).toBe(0)
  })

  it('never empties a workout', () => {
    const single = {
      ...program,
      workouts: { only: { name: 'Only', exercises: [target] } },
      schedule: { ...program.schedule, day1: 'Only', day2: 'Rest', day3: 'Rest', day4: 'Rest', day5: 'Rest', day6: 'Rest', day7: 'Rest' },
    }
    expect(removalEmptiesWorkout(single, target.name)).toBe(true)
    const next = applyExerciseEdits(single, [{ kind: 'remove', name: target.name }])
    expect(next.workouts.only!.exercises).toHaveLength(1)
  })

  it('offers same-muscle options and honours the equipment filter', () => {
    const machine = replacementOptions(program, target, [], 'machine')
    expect(machine.every((o) => o.equipment.some((t) => ['machine', 'cable', 'smith'].includes(t)))).toBe(true)
    const rejected = replacementOptions(program, target, [{ kind: 'remove', name: machine[0]?.name ?? 'x' }], 'machine')
    expect(rejected.find((o) => o.name === machine[0]?.name)).toBeUndefined()
  })

  it('lets a typed exercise inherit the muscles of the one it replaces', () => {
    const custom = customExercise('  Cable Crunch ', target)
    expect(custom.name).toBe('Cable Crunch')
    expect(custom.muscles).toEqual(target.muscles)
  })

  it('tells the coach what the athlete rejected', () => {
    const edits: ExerciseEdit[] = [
      { kind: 'remove', name: 'Lat Pulldown' },
      { kind: 'replace', from: 'Leg Press', to: customExercise('Goblet Squat', target) },
    ]
    const prompt = buildOnboardingCoachPrompt({
      stage: 'review',
      answers: {},
      exerciseEdits: summariseEdits(edits),
      plan: program,
    })
    expect(prompt).toContain('Removed: Lat Pulldown')
    expect(prompt).toContain('Replaced Leg Press with Goblet Squat')
  })
})
