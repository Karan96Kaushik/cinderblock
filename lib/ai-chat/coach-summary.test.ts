import { beforeEach, describe, expect, it } from 'vitest'
import { createProgramTemplate, type ProgramDocument } from '../program-json'
import { applyPlanChangeOps } from './apply-plan-ops'
import { evaluateCoachReply, presentCoachReply } from './coach-outcome'
import type { CoachReply, PlanChangeOp } from './coach-reply'
import { explanationOnly, misdescribesPlan, namesWrongSplit } from './coach-summary'

const exercise = (name: string) => ({ name, sets: 3, reps: '8-12', muscles: [], notes: [] })
const op = (value: Partial<PlanChangeOp> & Pick<PlanChangeOp, 'op'>): PlanChangeOp => ({
  workout: 'pushA',
  reason: 'test',
  ...value,
})
const SWAPS = [
  op({ op: 'swap', from: 'Dumbbell Shoulder Press', to: 'Barbell Bench Press' }),
  op({ op: 'swap', workout: 'Push A', from: 'Lateral Raise', to: 'Skullcrushers' }),
]

let program: ProgramDocument
beforeEach(() => {
  program = createProgramTemplate({ name: 'PPL' })
  program.workouts = {
    pushA: { name: 'Push A', exercises: [exercise('Dumbbell Shoulder Press'), exercise('Lateral Raises')] },
    pullA: { name: 'Pull A', exercises: [exercise('Row')] },
    legsA: { name: 'Legs A', exercises: [exercise('Squat')] },
  }
  program.schedule = {
    day1: 'Push A', day2: 'Pull A', day3: 'Legs A + Run', day4: 'Rest', day5: 'Rest', day6: 'Rest', day7: 'Rest',
  }
})

function show(reply: Partial<CoachReply>, userMessage = 'Restructure my plan') {
  const full: CoachReply = { say: '', changes: [], chips: [], intent: 'restructure', ...reply }
  const outcome = evaluateCoachReply({ mode: 'discuss', userMessage, program, reply: full })
  return { outcome, shown: presentCoachReply(outcome, full, program) }
}

describe('message for applied edits', () => {
  it('reports two swaps when the coach claims a whole new split', () => {
    const { shown } = show({
      say: "I've built a Chest/Triceps, Back/Biceps, Legs/Shoulders split.",
      detail: "I've moved you to an Upper/Lower split. Heavier pressing builds strength.",
      changes: SWAPS,
    })
    expect(shown.content).toBe("I've drafted 2 swaps in Push A.")
    expect(shown.detail).toBe('Heavier pressing builds strength.')
  })

  it('states the real week when the schedule changes', () => {
    const { shown } = show({
      changes: [SWAPS[0]!, op({ op: 'schedule', day: 'day3', scheduleWorkout: 'Rest' })],
    }, 'Restructure my plan to 2 days a week')
    expect(shown.content).toBe(
      "I've drafted 1 swap in Push A, plus 1 schedule change. Your week would be 2 training days: Push A on Monday, Pull A on Tuesday.",
    )
  })

  it('leaves out edits that change nothing', () => {
    const noop = op({ op: 'set', exercise: 'Lateral Raises', sets: 3 })
    expect(show({ changes: [SWAPS[0]!, noop] }).shown.content).toBe("I've drafted 1 swap in Push A.")
    expect(show({ say: 'Updated!', changes: [noop] }).outcome.status).toBe('missing_changes')
  })

  it('reports edits under the names used in the plan', () => {
    const result = applyPlanChangeOps(program, SWAPS)
    expect(result.ok && result.applied[1]).toMatchObject({ workout: 'pushA', from: 'Lateral Raises' })
  })
})

describe('replies without edits', () => {
  it('drops the claim when an edit request produced no edits', () => {
    const { shown } = show({ say: "I've updated your routine to an Upper/Lower split." })
    expect(shown.content).toContain("didn't make any changes")
  })

  it('corrects a false edit claim or split name in an answer', () => {
    const { shown } = show({
      intent: 'question',
      say: "I've changed it. Your plan is an Upper/Lower split.",
    })
    expect(shown.note).toBe(
      "No changes were made to your plan in this reply. Correction: your plan doesn't follow that split. It has 3 training days: Push A on Monday, Pull A on Tuesday, Legs A + Run on Wednesday.",
    )
  })

  it('leaves accurate answers and suggestions alone', () => {
    for (const say of [
      'Your plan is a Push/Pull/Legs split.',
      'An Upper/Lower split would suit 4 days a week.',
      'Rest 2 minutes between sets.',
    ]) {
      expect(show({ intent: 'question', say }, 'What is my plan?').shown).toEqual({ content: say })
    }
  })
})

describe('split names', () => {
  it('compares them with the scheduled workouts', () => {
    expect(namesWrongSplit('push, pull and legs', program)).toBe(false)
    expect(namesWrongSplit('Upper/Lower', program)).toBe(true)
    program.schedule.day4 = 'Upper'
    program.workouts.upper = { name: 'Upper', exercises: [] }
    expect(namesWrongSplit('PPL', program)).toBe(true)
    expect(misdescribesPlan('Split squats are in your plan.', program)).toBe(false)
  })

  it('keeps list formatting in explanations', () => {
    expect(explanationOnly('Why:\n- More load.\n- Less strain.', program)).toBe(
      'Why:\n- More load.\n- Less strain.',
    )
  })
})

describe('schedule targets', () => {
  it('rejects a day that points at a workout that does not exist', () => {
    const day = (scheduleWorkout: string) =>
      applyPlanChangeOps(program, [op({ op: 'schedule', day: 'day4', scheduleWorkout })]).ok
    expect(day('Chest & Triceps')).toBe(false)
    expect(day('Push A + Run')).toBe(true)
    expect(day('Easy run')).toBe(true)
  })

  it('allows scheduling a workout before the edit that creates it', () => {
    const result = applyPlanChangeOps(program, [
      op({ op: 'schedule', day: 'day4', scheduleWorkout: 'Upper' }),
      op({ op: 'add', workout: 'Upper', exercise: 'Row' }),
    ])
    expect(result.ok).toBe(true)
  })
})
