import { describe, expect, it } from 'vitest'
import type { PlanChangeOp } from './coach-reply'
import { checkOpsScope, hasEditIntent } from './scope-ops'

const set = (workout: string, exercise: string) => ({ op: 'set', workout, exercise }) as PlanChangeOp
const swap = (workout: string, from: string, to: string) =>
  ({ op: 'swap', workout, from, to, exercise: from }) as PlanChangeOp

const HARDER_OPS = [
  set('upperA', 'Goblet Squat'),
  set('lowerA', 'Romanian Deadlift'),
  set('fullBodyC', 'Leg Press'),
  set('fullBodyC', 'Triceps Pushdown'),
  set('fullBodyC', 'Dumbbell Bicep Curl'),
]

describe('checkOpsScope (discuss)', () => {
  it('allows plan-wide edits for the "make it harder" starter', () => {
    const result = checkOpsScope({
      mode: 'discuss',
      userMessage: 'My plan feels too easy. Make it more challenging without adding more training days.',
      changes: HARDER_OPS,
    })
    expect(result.ok).toBe(true)
  })

  it('allows the coach to pick exercises for a pain report', () => {
    const result = checkOpsScope({
      mode: 'discuss',
      userMessage: 'My knee hurts. Which exercises in my plan load it, and what should I change?',
      changes: [swap('lowerA', 'Back Squat', 'Box Squat')],
    })
    expect(result.ok).toBe(true)
  })

  it('blocks edits on a pure question', () => {
    const result = checkOpsScope({
      mode: 'discuss',
      userMessage: 'Why is my plan built this way?',
      changes: HARDER_OPS,
    })
    expect(result.ok).toBe(false)
  })

  it('blocks extra changes on a targeted swap', () => {
    const result = checkOpsScope({
      mode: 'discuss',
      userMessage: 'Swap Row Machine in Upper A for something else',
      changes: [swap('upperA', 'Row Machine', 'Chest Supported Row'), set('lowerA', 'Romanian Deadlift')],
    })
    expect(result).toMatchObject({ ok: false, extraChanges: ['lowerA: set Romanian Deadlift'] })
  })

  it('caps general requests', () => {
    const many = Array.from({ length: 13 }, (_, i) => set('upperA', `Exercise ${i}`))
    const result = checkOpsScope({ mode: 'discuss', userMessage: 'Make it harder', changes: many })
    expect(result.ok).toBe(false)
  })
})

describe('hasEditIntent', () => {
  it.each([
    'Make it easier',
    'This is too hard',
    'I only have 30 minutes today. How should I cut Lower B down?',
    'Can you add more volume for chest?',
  ])('detects "%s"', (message) => expect(hasEditIntent(message)).toBe(true))

  it.each(['Why is my plan built this way?', 'Explain RPE to me'])(
    'ignores "%s"',
    (message) => expect(hasEditIntent(message)).toBe(false),
  )
})
