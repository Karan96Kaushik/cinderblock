import { describe, expect, it } from 'vitest'
import { createProgramTemplate } from '../program-json'
import { applyPlanChangeOps } from './apply-plan-ops'
import { normalizeCoachReplyDraft, parseCoachReply, type PlanChangeOp } from './coach-reply'

/** A reply as the model sends it: every field present, null when unused. */
const draft = (over: Record<string, unknown>) => ({
  intent: 'edit', requests: [], plan: null, concern: null, say: 'Done.', detail: null,
  runningSummary: null, chips: [], needsClarification: null,
  changes: [{
    op: 'schedule', workout: '', exercise: null, from: null, to: null, sets: null, reps: null,
    duration: null, seconds: null, muscles: null, reason: 'Asked', day: 'day3', scheduleWorkout: 'Run',
    ...over,
  }],
})
const parse = (over: Record<string, unknown>) => parseCoachReply(normalizeCoachReplyDraft(draft(over)))

describe('schedule edits with no workout', () => {
  it.each(['', ' ', null])('accepts %j, as the live model sends it', (workout) => {
    expect(parse({ workout }).changes[0]).toMatchObject({ workout: 'Run', day: 'day3', scheduleWorkout: 'Run' })
  })

  it('still insists on a workout for exercise edits', () => {
    expect(() => parse({ op: 'remove', exercise: 'Dips' })).toThrow()
  })
})

it.each([
  ['fullBodyA', 'Full Body A'],
  ['push', 'Push'],
  ['upper2', 'Upper 2'],
  ['Chest & Back', 'Chest & Back'],
])('names the new workout %s "%s", and schedules it by that name', (workout, name) => {
  const result = applyPlanChangeOps(createProgramTemplate({ name: 'P' }), [
    { op: 'add', workout, exercise: 'Dips', reason: 'r', muscles: ['Chest'] },
    { op: 'schedule', workout, day: 'day1', scheduleWorkout: workout, reason: 'r' },
  ] as PlanChangeOp[])
  if (!result.ok) throw new Error(JSON.stringify(result.issues))
  expect(result.program.workouts[workout]!.name).toBe(name)
  expect(result.program.schedule.day1).toBe(name)
})
