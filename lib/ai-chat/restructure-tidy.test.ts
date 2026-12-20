import { describe, expect, it } from 'vitest'
import { buildStarterPlan } from '../onboarding/starter-plan'
import type { ProgramDocument } from '../program-json'
import { applyPlanChangeOps } from './apply-plan-ops'
import { describeAppliedEdits } from './coach-summary'
import type { PlanChangeOp } from './coach-reply'
import { replayEdits } from './edit-history'
import type { PlanChangeCard } from './plan-diff'

/** Full body A on Monday, B on Wednesday, C on Friday. */
function fullBody(name = '3-Day Full Body Plan'): ProgramDocument {
  return { ...buildStarterPlan(() => 0).program, name }
}

const add = (workout: string, exercise: string, muscle: string): PlanChangeOp =>
  ({ op: 'add', workout, exercise, sets: 3, reps: '8-12', muscles: [muscle], reason: 'test' }) as PlanChangeOp
const day = (d: PlanChangeOp['day'], scheduleWorkout: string): PlanChangeOp =>
  ({ op: 'schedule', workout: scheduleWorkout, day: d, scheduleWorkout, reason: 'test' }) as PlanChangeOp

/** "3 days, 2 muscle groups a day", as the coach built it. */
const TWO_GROUPS: PlanChangeOp[] = [
  add('Chest Triceps', 'Dumbbell Chest Press', 'Chest'),
  add('Chest Triceps', 'Triceps Pushdown', 'Triceps'),
  add('Back Biceps', 'Lat Pulldown', 'Lats'),
  add('Back Biceps', 'Hammer Curl', 'Biceps'),
  add('Legs Shoulders', 'Goblet Squat', 'Quads'),
  add('Legs Shoulders', 'Dumbbell Lateral Raise', 'Side delts'),
  day('day1', 'Chest Triceps'),
  day('day3', 'Back Biceps'),
  day('day5', 'Legs Shoulders'),
]

function names(program: ProgramDocument): string[] {
  return Object.values(program.workouts).map((w) => w.name)
}

function apply(base: ProgramDocument, ops: PlanChangeOp[]): ProgramDocument {
  const result = applyPlanChangeOps(base, ops)
  if (!result.ok) throw new Error(result.issues.map((i) => i.message).join('\n'))
  return result.program
}

describe('restructures tidy up the old week', () => {
  it('removes the old workouts and renames a plan named after the old split', () => {
    const program = apply(fullBody(), TWO_GROUPS)
    expect(names(program)).toEqual(['Chest Triceps', 'Back Biceps', 'Legs Shoulders'])
    expect(program.name).toBe('3-Day Chest Triceps / Back Biceps / Legs Shoulders')
  })

  it('keeps a workout taken off the week when nothing new was built', () => {
    const program = apply(fullBody(), [day('day5', 'Rest')])
    expect(names(program)).toContain('Full body C')
    expect(program.name).toBe('3-Day Full Body Plan')
  })

  it('keeps a name the user chose', () => {
    const program = apply(fullBody('My winter plan'), TWO_GROUPS)
    expect(names(program)).not.toContain('Full body A')
    expect(program.name).toBe('My winter plan')
  })

  it('renames a plan whose day count no longer fits', () => {
    const program = apply(fullBody('3-Day Strength'), [
      ...TWO_GROUPS,
      add('Arms', 'Barbell Curl', 'Biceps'),
      day('day6', 'Arms'),
    ])
    expect(program.name).toBe('4-Day Split')
  })

  it('falls back to a short name when the workout names are long', () => {
    const long = TWO_GROUPS.map((op) =>
      op.op === 'add'
        ? { ...op, workout: `${op.workout} Hypertrophy Focus` }
        : { ...op, scheduleWorkout: `${op.scheduleWorkout} Hypertrophy Focus` },
    )
    expect(apply(fullBody(), long).name).toBe('3-Day Split')
  })

  it('keeps the name while part of the old week is still scheduled', () => {
    const program = apply(fullBody(), [
      add('Upper', 'Dumbbell Chest Press', 'Chest'),
      add('Lower', 'Goblet Squat', 'Quads'),
      day('day3', 'Upper'),
      day('day5', 'Lower'),
    ])
    expect(names(program)).toEqual(['Full body A', 'Upper', 'Lower'])
    expect(program.name).toBe('3-Day Full Body Plan')
  })

  it('tells the user what was removed and the new name', () => {
    const before = fullBody()
    const result = applyPlanChangeOps(before, TWO_GROUPS)
    if (!result.ok) throw new Error('not applied')
    const message = describeAppliedEdits(result.program, result.applied, before)
    expect(message).toContain(
      "Full body A, Full body B and Full body C are no longer in your week, so I've taken them out of the plan.",
    )
    expect(message).toContain('The plan is now called "3-Day Chest Triceps / Back Biceps / Legs Shoulders".')
  })

  it('brings the old workouts back when the schedule edits are undone', () => {
    const saved = fullBody()
    const cards = TWO_GROUPS.map(
      (op, i) => ({ id: `c${i}`, op, label: op.op, accepted: op.op !== 'schedule' }) as unknown as PlanChangeCard,
    )
    const replayed = replayEdits(saved, cards)
    if (!replayed.ok) throw new Error(replayed.message)
    expect(names(replayed.program)).toEqual(
      expect.arrayContaining(['Full body A', 'Full body B', 'Full body C', 'Chest Triceps']),
    )
    expect(replayed.program.name).toBe('3-Day Full Body Plan')
  })
})
