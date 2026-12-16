import { beforeEach, describe, expect, it } from 'vitest'
import { createProgramTemplate, type ProgramDocument } from '../program-json'
import { phaseLabel, workoutsInOrder } from '../program-json/week'
import type { PlanChangeOp } from './coach-reply'
import { replayEdits } from './edit-history'
import { planChangeCardsFromOps } from './plan-diff'
import { programToPlaintext } from './plaintext-plan'
import { programToCoachContext } from './program-context'

const ex = (name: string) => ({ name, sets: 3, reps: '8-12', muscles: ['Chest'], notes: ['Cue.'] })
const op = (over: Partial<PlanChangeOp>): PlanChangeOp =>
  ({ op: 'add', workout: 'push', reason: 'test', ...over }) as PlanChangeOp

let program: ProgramDocument
beforeEach(() => {
  program = createProgramTemplate({ name: 'PPL', version: '1.0' })
  // Key order as the database returns it, not as trained.
  program.workouts = {
    legs: { name: 'Legs', exercises: [ex('Back Squat')] },
    pull: { name: 'Pull', exercises: [ex('Row')] },
    push: { name: 'Chest & Triceps', exercises: [ex('Dumbbell Press'), ex('Dips')] },
    spare: { name: 'Spare', exercises: [ex('Plank Row')] },
  }
  Object.assign(program.schedule, {
    day1: 'Chest & Triceps', day2: 'Pull + Run', day3: 'Legs', day4: 'Rest',
    day5: 'Chest & Triceps', day6: 'Rest', day7: 'Rest',
  })
})

const label = (over: Partial<PlanChangeOp>) => planChangeCardsFromOps([op(over)], 't', program)[0]!.label

describe('edit names', () => {
  it('names the day, workout and edit', () => {
    program.schedule.day5 = 'Rest'
    expect(label({ exercise: 'Barbell Bench Press' })).toBe('Monday – Chest & Triceps: added Barbell Bench Press')
    expect(label({ op: 'remove', exercise: 'Dips' })).toBe('Monday – Chest & Triceps: removed Dips')
    expect(label({ op: 'swap', workout: 'legs', from: 'Back Squat', to: 'Leg Press' })).toBe(
      'Wednesday – Legs: swapped Back Squat for Leg Press',
    )
    expect(label({ op: 'set', workout: 'pull', exercise: 'Row', sets: 4, reps: '6-8' })).toBe(
      'Tuesday – Pull: changed Row to 4 sets of 6-8',
    )
    expect(label({ op: 'schedule', day: 'day4', scheduleWorkout: 'legs' })).toBe('Thursday: changed to Legs')
  })

  it('lists every day a workout is on, and copes with none', () => {
    expect(label({ exercise: 'Fly' })).toBe('Monday & Friday – Chest & Triceps: added Fly')
    expect(label({ workout: 'spare', exercise: 'Fly' })).toBe('Spare: added Fly')
  })
})

describe('schedule order', () => {
  it('follows the week, with unscheduled workouts last', () => {
    const order = ['push', 'pull', 'legs', 'spare']
    expect(workoutsInOrder(program).map(([key]) => key)).toEqual(order)
    expect(Object.keys(JSON.parse(programToCoachContext(program)).workouts)).toEqual(order)
  })

  it('does not mistake Push B for Push', () => {
    program.workouts = { b: { name: 'Push B', exercises: [] }, a: { name: 'Push', exercises: [] } }
    Object.assign(program.schedule, { day1: 'Push B', day2: 'Rest', day3: 'Push', day5: 'Rest' })
    expect(workoutsInOrder(program).map(([key]) => key)).toEqual(['b', 'a'])
  })

  it('shows no internal names in the plan view', () => {
    program.weeks = { 'week1-2': ['Learn.'], 'week9+': ['Repeat.'] }
    const text = programToPlaintext(program)
    expect(text).not.toMatch(/\bday\d|\bweek\d|\[(?:push|pull|legs)\]/)
    expect(text.indexOf('Monday & Friday – Chest & Triceps')).toBeLessThan(text.indexOf('Wednesday – Legs'))
    expect(phaseLabel('Deload')).toBe('Deload')
  })
})

describe('undoing edits', () => {
  const edits = () =>
    planChangeCardsFromOps(
      [
        op({ op: 'swap', from: 'Dips', to: 'Skullcrushers' }),
        op({ op: 'swap', workout: 'legs', from: 'Back Squat', to: 'Leg Press' }),
        op({ op: 'set', exercise: 'Skullcrushers', sets: 5 }),
      ],
      't',
      program,
    )
  const without = (...off: number[]) => edits().map((card, i) => ({ ...card, accepted: !off.includes(i) }))

  it('undoes an earlier edit and keeps later ones', () => {
    const next = replayEdits(program, without(1))
    expect(next.ok && next.program.workouts.legs!.exercises[0]!.name).toBe('Back Squat')
    expect(next.ok && next.program.workouts.push!.exercises[1]).toMatchObject({ name: 'Skullcrushers', sets: 5 })
  })

  it('names the edit that stands in the way', () => {
    const next = replayEdits(program, without(0))
    expect(next.ok ? '' : next.message).toContain('"Monday & Friday – Chest & Triceps: changed Skullcrushers to 5 sets" depends')
  })

  it('returns exactly to the saved plan when everything is undone', () => {
    expect(replayEdits(program, without(0, 1, 2))).toEqual({ ok: true, program, changed: false })
  })
})
