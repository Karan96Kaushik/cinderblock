import { beforeEach, describe, expect, it } from 'vitest'
import { createProgramTemplate, type ProgramDocument } from '../program-json'
import { evaluateCoachReply, noteOutcome, presentCoachReply } from './coach-outcome'
import type { CoachReply, PlanChangeOp } from './coach-reply'
import { askedForDays, isStatement } from './message-kind'
import type { ChatTurn } from './parse-sentinels'
import { buildContextStarters, buildStarters } from './starters'

const DAYS = ['day1', 'day2', 'day3', 'day4', 'day5', 'day6', 'day7'] as const
const TICKET = 'Btw, I do two muscle groups in a day'

let program: ProgramDocument
beforeEach(() => {
  program = createProgramTemplate({ name: 'PPL' })
  program.workouts = {
    push: { name: 'Push', exercises: [{ name: 'Press', sets: 3, reps: '8', muscles: [], notes: [] }] },
  }
  for (const day of DAYS) program.schedule[day] = day === 'day7' ? 'Rest' : 'Push'
})

const rest = (...days: Array<(typeof DAYS)[number]>): PlanChangeOp[] =>
  days.map((day) => ({ op: 'schedule', workout: 'push', day, scheduleWorkout: 'Rest', reason: 'test' }))
const harder: PlanChangeOp[] = [{ op: 'set', workout: 'push', exercise: 'Press', sets: 4, reason: 'test' }]

function run(userMessage: string, reply: Partial<CoachReply>, recentTurns: ChatTurn[] = []) {
  const full: CoachReply = { say: 'Ok.', changes: [], chips: [], ...reply }
  const outcome = evaluateCoachReply({ mode: 'discuss', userMessage, recentTurns, program, reply: full })
  const shown = presentCoachReply(outcome, full, program)
  return { outcome, shown, history: noteOutcome(shown, outcome) }
}

describe('isStatement', () => {
  it.each([
    TICKET,
    'I can only train 3 days a week',
    'My knee hurts',
    'FYI I have no barbell at home.',
    "I'm 45 and I sleep badly",
    'My plan feels too easy',
  ])('is true for "%s"', (message) => expect(isStatement(message)).toBe(true))

  it.each([
    'Restructure my plan',
    'Make it harder',
    'I want to train 3 days a week',
    "I'd like more chest work",
    'I have no barbell, swap the bench press',
    'My knee hurts. Can you change leg day',
    'I do two muscle groups a day, is that ok?',
    'Dumbbell Row',
    'Yes, update my plan',
  ])('is false for "%s"', (message) => expect(isStatement(message)).toBe(false))

  it('never treats a built-in starter as a statement', () => {
    const starters = [
      ...buildStarters(program),
      ...buildContextStarters({ kind: 'exercise', exercise: 'Press', workout: 'Push' }),
      ...buildContextStarters({ kind: 'after_workout', workout: 'Push', skipped: 1 }),
    ]
    for (const starter of starters) {
      const message = starter.compose(starter.steps.map((step) => step.options[0]!))
      expect(isStatement(message), message).toBe(false)
    }
  })
})

describe('information', () => {
  it.each(['information', 'edit', 'restructure', undefined] as const)(
    'asks first and changes nothing when the coach calls it %s',
    (intent) => {
      const { outcome, shown } = run(TICKET, { intent, say: "I've rebuilt it.", changes: rest('day5', 'day6') })
      expect(outcome).toEqual({ status: 'needs_confirmation', about: 'information' })
      expect(shown.content).toBe(
        "Thanks, noted. I haven't changed your plan. Want me to restructure around that?",
      )
      expect(shown.chips?.map((chip) => chip.label)).toEqual(['Yes, update my plan', 'No, leave it as it is'])
    },
  )

  it("uses the coach's own acknowledgement, and makes sure it asks", () => {
    const own = 'Good to know. Want me to restructure around that?'
    expect(run(TICKET, { intent: 'information', say: own }).shown.content).toBe(own)
    expect(run(TICKET, { intent: 'information', say: 'Good to know.' }).shown.content).toBe(
      'Good to know. Want me to restructure around that?',
    )
  })

  it('goes ahead once the user says yes, without touching the number of days', () => {
    const turns: ChatTurn[] = [
      { role: 'user', content: TICKET },
      { role: 'assistant', content: run(TICKET, { intent: 'information' }).history },
    ]
    const yes = 'Yes, update my plan'
    expect(run(yes, { intent: 'edit', changes: harder }, turns).outcome.status).toBe('applied')
    expect(run(yes, { intent: 'restructure', changes: rest('day5', 'day6') }, turns).outcome).toEqual({
      status: 'needs_confirmation', about: 'days', from: 6, to: 4,
    })
  })

  it('accepts a statement that answers a clarifying question', () => {
    const asked = run('Make it harder', {
      intent: 'edit',
      needsClarification: { question: 'What kit do you have?', options: ['Dumbbells', 'Barbell'] },
    })
    const turns: ChatTurn[] = [
      { role: 'user', content: 'Make it harder' },
      { role: 'assistant', content: asked.history },
    ]
    expect(run('I have dumbbells', { intent: 'edit', changes: harder }, turns).outcome.status).toBe('applied')
  })
})

describe('training days', () => {
  it('asks before changing a number nobody mentioned, and the answers work', () => {
    const { shown } = run('Restructure my plan', { intent: 'restructure', changes: rest('day5', 'day6') })
    expect(shown.content).toContain('from 6 to 4 days a week')
    const [yes, no] = shown.chips!.map((chip) => chip.label)
    expect(askedForDays(yes!, [], 4)).toBe(true)
    expect(askedForDays(no!, [], 4)).toBe(false)
  })

  it('allows the number the user asked for, and only that number', () => {
    const edit = { intent: 'restructure', changes: rest('day5', 'day6') } as const
    expect(run('Switch me to 4 days a week', { ...edit, changes: [...edit.changes] }).outcome.status).toBe('applied')
    expect(run('Switch me to 3 days a week', { ...edit, changes: [...edit.changes] }).outcome.status).toBe('needs_confirmation')
  })

  it.each([
    ['Make it a four-day split', 4],
    ['I want to train 4 days a week instead of 6. Rework my schedule.', 4],
    ['Change my plan from 6 days to 4 days', 4],
    ['Add another rest day', 4],
    ['Make Friday a rest day', 5],
    ['Remove leg day', 5],
    ["I can't train on Fridays, fix it", 5],
  ])('counts "%s" as asking', (message, days) => expect(askedForDays(message, [], days)).toBe(true))

  it.each([
    TICKET,
    'Make it more challenging without adding more training days.',
    'Make day 3 harder',
    'Swap squats, my knee has hurt for 4 days',
    'Add a set each day',
    'Yes',
  ])('does not count "%s" as asking', (message) => expect(askedForDays(message, [], 4)).toBe(false))

  it('remembers the number behind a yes', () => {
    const turns: ChatTurn[] = [
      { role: 'user', content: 'I can only train 4 days a week' },
      { role: 'assistant', content: 'Want me to restructure around that?' },
    ]
    expect(askedForDays('Yes', turns, 4)).toBe(true)
    expect(askedForDays('Yes', turns, 3)).toBe(false)
    expect(askedForDays('Make it harder', turns, 4)).toBe(false)
  })
})
