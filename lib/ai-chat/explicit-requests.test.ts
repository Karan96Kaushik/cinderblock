import { beforeEach, describe, expect, it, vi } from 'vitest'
import { requestCoachReply } from '../../amplify/functions/ai-chat/agent'
import { buildCoachSystemPrompt } from '../../amplify/functions/ai-chat/prompts'
import { createProgramTemplate, type ProgramDocument } from '../program-json'
import type { VertexClient } from '../vertex/client'
import { calmReply, calmWording } from './calm-wording'
import { evaluateCoachReply, noteOutcome, presentCoachReply } from './coach-outcome'
import { normalizeCoachReplyDraft, parseCoachReply, type CoachReply, type PlanChangeOp } from './coach-reply'
import { explicitRequests, findContradiction, unmetRequests } from './explicit-requests'
import { answersClarification, askedForDays } from './message-kind'
import type { ChatTurn } from './parse-sentinels'

const TICKET = 'Restructure it: chest (5–6 exercises) plus triceps (3)'

const ex = (name: string, ...muscles: string[]) => ({ name, sets: 3, reps: '8', muscles, notes: [] })
const many = (count: number, muscle: string) =>
  Array.from({ length: count }, (_, i) => ex(`${muscle} ${i}`, muscle))
const adds = (count: number, muscle: string, workout = 'push'): PlanChangeOp[] =>
  many(count, muscle).map(({ name, muscles }) => ({
    op: 'add', workout, exercise: name, muscles, reason: 'Asked for', reps: '8',
  }))

let program: ProgramDocument
beforeEach(() => {
  program = createProgramTemplate({ name: 'Plan' })
  program.workouts = {
    push: { name: 'Push', exercises: [] },
    legs: { name: 'Legs', exercises: many(3, 'Quads') },
  }
  program.schedule.day1 = 'Push'
  program.schedule.day2 = 'Legs + Run'
})

function run(message: string, reply: Partial<CoachReply>, recentTurns: ChatTurn[] = []) {
  const full: CoachReply = { intent: 'restructure', say: 'Ok.', changes: [], chips: [], ...reply }
  const outcome = evaluateCoachReply({ mode: 'discuss', userMessage: message, recentTurns, program, reply: full })
  const shown = presentCoachReply(outcome, full, program)
  return { outcome, shown, history: noteOutcome(shown, outcome) }
}

describe('explicit requests', () => {
  it('accepts 6 chest plus 3 triceps in one session', () => {
    const { outcome, shown } = run(TICKET, { changes: [...adds(6, 'Chest'), ...adds(3, 'Triceps')] })
    expect(outcome).toMatchObject({ status: 'applied', unmet: [] })
    expect(shown.note).toBeUndefined()
  })

  it('says so when the coach caps the session', () => {
    const { shown } = run(TICKET, { changes: [...adds(4, 'Upper chest'), ...adds(2, 'Triceps')] })
    expect(shown.note).toBe(
      "This draft doesn't fully match what you asked for: chest has 4 exercises, and you asked for 5–6; triceps has 2 exercises, and you asked for 3.",
    )
  })

  it('reads counts from common phrasings, as totals only', () => {
    const counts = (text: string) =>
      explicitRequests(undefined, text, []).map(({ muscles, min, max }) => [muscles[0], min, max])
    expect(counts('5-6 chest exercises and back with 4 exercises')).toEqual([
      ['back', 4, 4],
      ['chest', 5, 6],
    ])
    expect(counts('Add 2 chest exercises')).toEqual([])
    expect(counts('chest 3 sets of 10')).toEqual([])
  })

  it('checks pairings and own days', () => {
    const check = (kind: 'trained_together' | 'own_day', ...muscles: string[]) =>
      unmetRequests(program, [{ kind, muscles }])
    program.workouts.push!.exercises = [...many(2, 'Chest'), ...many(1, 'Triceps')]
    expect(check('trained_together', 'chest', 'triceps')).toEqual([])
    expect(check('trained_together', 'chest', 'back')).toHaveLength(1)
    expect(check('own_day', 'legs')).toEqual([])
    program.workouts.legs!.exercises.push(ex('Plank', 'Abs'))
    expect(check('own_day', 'legs')).toEqual([])
    program.workouts.legs!.exercises.push(ex('Press', 'Front delts'))
    expect(check('own_day', 'legs')).toEqual(['legs share a session with other muscles'])
  })

  it('does not guess when muscles are unknown or unlabelled', () => {
    expect(unmetRequests(program, [{ kind: 'own_day', muscles: ['neck'] }])).toEqual([])
    program.workouts.push!.exercises = [ex('Mystery')]
    expect(unmetRequests(program, [{ kind: 'exercise_count', muscles: ['chest'], min: 5 }])).toEqual([])
  })

  it('lets an edit touch what it needs to meet the request', () => {
    program.workouts.push!.exercises = [ex('Lateral Raise', 'Side delts')]
    const { outcome } = run('Make push chest (5 exercises)', {
      intent: 'edit',
      changes: [
        { op: 'remove', workout: 'legs', exercise: 'Quads 0', reason: 'x' },
        ...adds(5, 'Chest'),
      ],
    })
    expect(outcome.status).toBe('applied')
  })
})

describe('concerns', () => {
  it('shows advice and an alternative beside the request as asked', () => {
    const { shown, history } = run(TICKET, {
      changes: [...adds(5, 'Chest'), ...adds(3, 'Triceps')],
      concern: { advice: 'Recovery may take longer.', alternative: 'Use 4 chest exercises' },
      chips: [{ label: 'Save plan', action: 'save' }],
    })
    expect(shown.advice).toBe('Recovery may take longer.')
    expect(shown.chips).toEqual([
      { label: 'Use 4 chest exercises', action: 'send' },
      { label: 'Save plan', action: 'save' },
    ])
    expect(history).toContain('Advice: Recovery may take longer.')
  })

  it('softens alarmist wording but leaves real warnings alone', () => {
    expect(calmWording('Severe overtraining is likely.')).toBe('Overtraining is likely.')
    expect(calmWording('That is a severe injury risk.')).toBe('That is an injury risk.')
    expect(calmWording('This will lead to severe overtraining, e.g. poor sleep.')).toBe(
      'This may lead to overtraining, e.g. poor sleep.',
    )
    expect(calmWording('Rest for an hour.')).toBe('Rest for an hour.')
    const reply: CoachReply = { say: 'That is dangerous.', changes: [], chips: [] }
    expect(calmReply(reply, 'Can I do 9 exercises?').say).toBe('That is risky.')
    expect(calmReply(reply, 'I get chest pain when I press').say).toBe('That is dangerous.')
  })
})

describe('contradictory requests', () => {
  const message = '6 days a week where 7th day is legs'

  it('asks one question and edits nothing, even when the coach guesses', () => {
    const { outcome, shown, history } = run(message, { changes: adds(3, 'Chest') })
    expect(outcome.status).toBe('needs_answer')
    expect(shown.clarification?.question).toContain('6 days a week')
    expect(shown.clarification?.options).toEqual([
      '6 days a week, with legs on one of them',
      '7 days a week, with legs on day 7',
    ])

    const turns: ChatTurn[] = [
      { role: 'user', content: message },
      { role: 'assistant', content: history },
    ]
    expect(answersClarification(turns)).toBe(true)
    const [six, seven] = shown.clarification!.options
    expect(askedForDays(six!, turns, 6)).toBe(true)
    expect(askedForDays(seven!, turns, 7)).toBe(true)
    expect(findContradiction(six!)).toBeNull()
    expect(findContradiction(seven!)).toBeNull()
  })

  it("holds back edits sent along with the coach's own question", () => {
    const needsClarification = { question: 'Which day?', options: ['Monday', 'Friday'] }
    const { outcome } = run('Change a day', { changes: adds(1, 'Chest'), needsClarification })
    expect(outcome).toEqual({ status: 'needs_answer', clarification: needsClarification })
  })

  it.each(['6 days a week, 7th day is rest', '6 days a week with legs on the 3rd day', 'Make it harder'])(
    'sees no contradiction in "%s"',
    (text) => expect(findContradiction(text)).toBeNull(),
  )
})

describe('coach call', () => {
  const raw = (changes: PlanChangeOp[]) => ({
    content: JSON.stringify({
      intent: 'restructure', plan: null, changes, say: 'x', detail: null, runningSummary: null,
      chips: [], needsClarification: null, concern: { advice: 'a', alternative: null },
      requests: [{ kind: 'own_day', workout: null, muscles: ['legs'], min: null, max: null }],
    }),
  })
  const ask = (chatCompletion: ReturnType<typeof vi.fn>) =>
    requestCoachReply({
      client: { chatCompletion } as unknown as VertexClient,
      mode: 'discuss', userPayload: 'p', userMessage: TICKET, programJson: JSON.stringify(program),
    })
  const capped = [...adds(4, 'Chest'), ...adds(3, 'Triceps')]

  it('sends a capped plan back, and keeps the draft if the second try is unusable', async () => {
    const full = [...adds(5, 'Chest'), ...adds(3, 'Triceps')]
    const chat = vi.fn().mockResolvedValueOnce(raw(capped)).mockResolvedValueOnce(raw(full))
    expect((await ask(chat)).reply.changes).toHaveLength(8)
    expect(chat.mock.calls[1]![0].messages[1].content).toContain('chest has 4 exercises')

    const worse = vi.fn().mockResolvedValueOnce(raw(capped)).mockResolvedValueOnce(raw([]))
    expect((await ask(worse)).reply.changes).toHaveLength(7)
  })

  it('parses the new fields and still accepts replies without them', () => {
    expect(parseCoachReply(normalizeCoachReplyDraft(JSON.parse(raw([]).content))).requests).toEqual([
      { kind: 'own_day', muscles: ['legs'] },
    ])
    expect(parseCoachReply(normalizeCoachReplyDraft({ say: 'Hi', changes: [], chips: [] })).concern).toBeUndefined()
  })

  it('no longer tells the coach to keep every plan inside its own limits', () => {
    const prompt = buildCoachSystemPrompt('discuss')
    expect(prompt).not.toContain('keep every plan inside these')
    expect(prompt).toContain('the request wins')
  })
})
