import { beforeEach, describe, expect, it } from 'vitest'
import { createProgramTemplate, type ProgramDocument } from '../program-json'
import { evaluateCoachReply, noteOutcome, presentCoachReply } from './coach-outcome'
import type { CoachReply, PlanChangeOp } from './coach-reply'
import type { ChatTurn } from './parse-sentinels'

const ex = (name: string, ...muscles: string[]) => ({ name, sets: 3, reps: '8', muscles, notes: [] })
const swap = (workout: string, from: string, to: string, ...muscles: string[]): PlanChangeOp => ({
  op: 'swap', workout, from, to, reason: 'test', ...(muscles.length ? { muscles } : {}),
})
const TURN_2 = [
  swap('pushA', 'Dumbbell Shoulder Press', 'Barbell Bench Press'),
  swap('pushA', 'Lateral Raises', 'Skullcrushers'),
]

let program: ProgramDocument
beforeEach(() => {
  program = createProgramTemplate({ name: 'PPL' })
  program.workouts = {
    pushA: {
      name: 'Push A',
      exercises: [ex('Dumbbell Shoulder Press', 'Front delts'), ex('Lateral Raises', 'Side delts')],
    },
    legsA: { name: 'Legs A', exercises: [ex('Back Squat', 'Quads'), ex('Dumbbell Lunge', 'Quads')] },
  }
})

function run(message: string, reply: Partial<CoachReply>, recentTurns: ChatTurn[] = []) {
  const full: CoachReply = { intent: 'edit', say: 'Updated!', changes: [], chips: [], ...reply }
  const outcome = evaluateCoachReply({ mode: 'discuss', userMessage: message, recentTurns, program, reply: full })
  const shown = presentCoachReply(outcome, full, program)
  return { outcome, shown, history: noteOutcome(shown, outcome) }
}

describe('turn 2 regression: making Push a chest and triceps day', () => {
  it.each([
    'Make Push a chest and triceps day',
    'Make push day chest and triceps, with barbell bench',
    'Change it to chest and triceps. Start with bench press',
    'Put chest and triceps together, and drop the lateral raises',
  ])('applies both swaps for "%s"', (message) => {
    const { shown } = run(message, { changes: TURN_2 })
    expect(shown).toMatchObject({ content: "I've drafted 2 swaps in Push A.", editState: 'applied' })
    expect(shown.note).toBeUndefined()
  })

  it('accepts edits explained by something the user said earlier', () => {
    const earlier: ChatTurn[] = [{ role: 'user', content: 'I train quads twice' }]
    const changes = [TURN_2[0]!, swap('legsA', 'Back Squat', 'Leg Press')]
    expect(run('Change the shoulder press', { changes }, earlier).shown.editState).toBe('applied')
    expect(run('Change the shoulder press', { changes }).shown.editState).toBe('partial')
  })

  it('does not treat equipment as naming an exercise', () => {
    const changes = [swap('legsA', 'Dumbbell Lunge', 'Step-up'), swap('pushA', 'Lateral Raises', 'Upright Row')]
    expect(run('Make it harder, I have dumbbells now', { changes }).shown.editState).toBe('applied')
  })
})

describe('one reply says what happened', () => {
  it('applies what was asked and names what was left out', () => {
    const { outcome, shown, history } = run('Swap the shoulder press', {
      changes: [TURN_2[0]!, swap('legsA', 'Back Squat', 'Leg Press')],
    })
    expect(outcome.status === 'applied' && outcome.program.workouts.legsA!.exercises[0]!.name).toBe('Back Squat')
    expect(shown).toMatchObject({
      content: "I've drafted 1 swap in Push A.",
      editState: 'partial',
      note: "I left out:\n- Legs A: swap Back Squat for Leg Press. You didn't ask for this.",
    })
    expect(history).toContain('partly applied')
  })

  it('keeps good tweaks when one fails, but never half a restructure', () => {
    const changes = [TURN_2[0]!, swap('pushA', 'Dips', 'Skullcrushers')]
    expect(run('Make Push a chest and triceps day', { changes }).shown).toMatchObject({
      editState: 'partial',
      note: 'I left out:\n- Push A: swap Dips for Skullcrushers. Exercise "Dips" not found in Push A.',
    })
    const whole = run('Rebuild push', { intent: 'restructure', changes })
    expect(whole.outcome.status).toBe('rejected')
    expect(whole.shown.editState).toBe('blocked')
  })
})

describe('wording matches the message', () => {
  it('calls a question a question and still answers it', () => {
    const { shown } = run('Why is bench first?', {
      intent: 'question', say: 'It needs the most energy.', changes: TURN_2,
    })
    expect(shown.content).toBe(
      'It needs the most energy.\n\nYou asked a question, so I left your plan as it is. Want me to make a change?',
    )
    expect(shown.editState).toBe('blocked')
  })

  it('never calls a statement or request a question', () => {
    for (const [message, intent] of [
      ['Btw, I do two muscle groups in a day', 'question'],
      ['Btw, I do two muscle groups in a day', undefined],
      ['Two muscle groups daily is my thing', 'question'],
    ] as const) {
      const { shown } = run(message, { intent, changes: TURN_2 })
      expect(shown.content).not.toMatch(/question/i)
      expect(shown.editState).toBe('blocked')
    }
  })
})
