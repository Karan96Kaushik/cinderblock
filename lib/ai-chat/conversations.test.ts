import { describe, expect, it } from 'vitest'
import { buildProgramFromOnboarding } from '../onboarding/program'
import { defaultAnswers } from '../onboarding/questions'
import { evaluateCoachReply, presentCoachReply, type CoachOutcome } from './coach-outcome'
import type { CoachIntent, CoachReply, PlanChangeOp } from './coach-reply'
import { isPlainQuestion, needsNoAction } from './message-kind'
import type { ChatTurn } from './parse-sentinels'
import { buildStarters } from './starters'

/** Whole conversations, with the coach replying well and badly. Upper/Lower: Mon, Tue, Thu, Fri. */
const program = buildProgramFromOnboarding(
  defaultAnswers({ daysPerWeek: 4, experience: 'some', equipment: 'both' }),
)
const op = (over: Partial<PlanChangeOp>) => ({ workout: 'upperA', reason: 'test', ...over }) as PlanChangeOp
const day = (d: PlanChangeOp['day'], scheduleWorkout: string) => op({ op: 'schedule', day: d, scheduleWorkout })

const BENCH = [op({ op: 'swap', from: 'Dumbbell Chest Press', to: 'Barbell Bench Press', muscles: ['Chest'] })]
const SQUAT = [op({ op: 'swap', workout: 'lowerA', from: 'Goblet Squat', to: 'Leg Press', muscles: ['Quads'] })]
const CURLS = [op({ op: 'add', exercise: 'Hammer Curls', sets: 3, reps: '10-12', muscles: ['Biceps'] })]
const FEWER = [op({ op: 'remove', workout: 'upperB', exercise: 'Push-Ups' })]
const SHORTER = [op({ op: 'remove', exercise: 'Cable Woodchops' })]
const HARDER = [
  op({ op: 'set', exercise: 'Dumbbell Chest Press', sets: 4 }),
  op({ op: 'set', workout: 'lowerA', exercise: 'Goblet Squat', sets: 4 }),
  op({ op: 'set', workout: 'upperB', exercise: 'Shoulder Press Machine', sets: 4 }),
]
const asked = (user: string, coach: string): ChatTurn[] => [
  { role: 'user', content: user },
  { role: 'assistant', content: coach },
]
const OFFER = asked('This feels too easy', 'Noted. Want me to restructure around that?')

function run(message: string, intent: CoachIntent, changes: PlanChangeOp[], turns: ChatTurn[] = [], say?: string) {
  const reply: CoachReply = {
    intent, changes, chips: [], say: say ?? (changes.length > 0 ? "I've updated your plan." : 'Here is my answer.'),
  }
  const outcome = evaluateCoachReply({ mode: 'discuss', userMessage: message, recentTurns: turns, program, reply })
  return { outcome, shown: presentCoachReply(outcome, reply, program) }
}
const about = (outcome: CoachOutcome) =>
  outcome.status === 'needs_confirmation' ? outcome.about : outcome.status

describe('plan updates go through in full', () => {
  it.each<[string, PlanChangeOp[], ChatTurn[]?]>([
    ['Swap the dumbbell chest press for barbell bench', BENCH],
    ['swap chest press with bench', BENCH],
    ['Can you swap goblet squats for leg press?', SQUAT],
    ['What if we swap chest press for bench?', BENCH],
    ['How about more biceps?', CURLS],
    ['Add some bicep work', CURLS],
    ['Could you add bicep curls?', CURLS],
    ['More arms please', CURLS],
    ['Get rid of push-ups', FEWER],
    ['Remove push-ups and tell me why they were there', FEWER],
    ['Make upper A shorter', SHORTER],
    ['Make Monday shorter', SHORTER],
    ['Make it harder', HARDER],
    ['Can we make it harder?', HARDER],
    ['Is this enough? Make it harder', HARDER],
    ['Only got dumbbells now, adjust the plan', SQUAT],
    ['Training for a marathon, so cut push-ups', FEWER],
    ['Move upper B to Wednesday', [day('day3', 'Upper B'), day('day4', 'Rest')]],
    ['Swap Monday and Tuesday', [day('day1', 'Lower A'), day('day2', 'Upper A')]],
    ['Drop Friday', [day('day5', 'Rest')]],
    ['I want to train 3 days a week', [day('day5', 'Rest')]],
    ['Yes, update my plan', HARDER, OFFER],
    ['Yes, make the change', BENCH, asked('Is barbell bench better?', 'Yes. Want me to make a change?')],
    ['No, make it harder', HARDER, OFFER],
  ])('%s', (message, changes, turns) => {
    const { outcome, shown } = run(message, 'edit', changes, turns)
    expect(outcome.status === 'applied' && outcome.ops).toHaveLength(changes.length)
    expect(shown).toMatchObject({ editState: 'applied', note: undefined })
  })
})

describe('questions are answered and never edit the plan', () => {
  it.each([
    'Why is chest press first?',
    'What does RIR mean?',
    'Is this enough volume for chest?',
    'Should I do barbell bench instead of chest press?',
    'Explain double progression',
    'Can you explain why squats come first?',
    'How do I make it harder?',
    'Can I do lower A on Wednesday?',
    'So, how many rest days do I have?',
  ])('%s', (message) => {
    const answered = run(message, 'question', [])
    expect(answered.outcome.status).toBe('no_changes')
    expect(answered.shown.content).toBe('Here is my answer.')
    // Even when the coach misreads it and sends edits.
    for (const intent of ['question', 'edit', 'restructure'] as const) {
      const { outcome, shown } = run(message, intent, HARDER)
      expect(about(outcome)).toBe('question')
      expect(shown.content).toContain('You asked a question, so I left your plan as it is.')
    }
  })
})

describe('information is acknowledged, then asked about', () => {
  it.each([
    'I work night shifts',
    "I'm 52 and new to the gym",
    'I hate goblet squats',
    'Hurt my back last week',
    'Just started running 3 times a week',
    'Training for a marathon in April',
    'No barbell at my gym',
  ])('%s', (message) => {
    const { outcome, shown } = run(message, 'edit', HARDER)
    expect(about(outcome)).toBe('information')
    expect(shown.content).toContain('Want me to restructure around that?')
  })
})

describe('no and thanks end the matter', () => {
  it.each(['No, leave it as it is', 'No, keep 4 days a week', 'no thanks', 'Never mind', 'Thanks!', 'Thanks, looks great'])(
    '%s',
    (message) => {
      for (const [intent, changes] of [['edit', HARDER], ['information', []], ['question', []]] as const) {
        const { outcome, shown } = run(message, intent, [...changes], OFFER)
        expect(outcome.status).toBe('declined')
        expect(shown.content).not.toContain('?')
      }
    },
  )

  it('still hears a request after a no', () => {
    for (const message of ['No more planks', 'No, keep it but add curls', 'No, swap the bench', 'Thanks, now add curls']) {
      expect(needsNoAction(message), message).toBe(false)
    }
  })
})

describe('harder wording', () => {
  const UPPER = [HARDER[0]!]
  const ADD_REMOVE = [
    op({ op: 'add', exercise: 'Barbell Bench Press', sets: 3, reps: '6-10', muscles: ['Chest'] }),
    op({ op: 'remove', exercise: 'Dumbbell Chest Press' }),
  ]

  it.each<[string, PlanChangeOp[], ChatTurn[]?]>([
    ['swpa chest pres for bench', BENCH],
    ['SWAP CHEST PRESS FOR BENCH!!!', BENCH],
    ['bench instead of chest press', BENCH],
    ['Cambia el press de pecho por press de banca', BENCH],
    ['Use barbell bench and remove chest press', ADD_REMOVE],
    ['Replace goblet squats, and add curls', [...SQUAT, ...CURLS]],
    ["Don't touch my legs but make upper harder", UPPER],
    ["Don't change anything but swap chest press for bench", BENCH],
    ["Make it harder, but don't change it too much", HARDER],
    ["Swap chest press for bench, don't change anything else", BENCH],
    ['Is my plan good? If not, fix it', HARDER],
    ['What would you change? Go ahead and do it', HARDER],
    ['Explain RIR and add curls', CURLS],
    ['What I want is more biceps', CURLS],
    ['Do 4 sets of chest press', UPPER],
    ['harder', HARDER],
    ['sure', HARDER, OFFER],
    ['👍', HARDER, OFFER],
    ['My knee', SQUAT, asked('My plan needs work', 'Which part?\n[App note: asked the user: Which part?]')],
    ["I can't train on Fridays anymore, move it", [day('day5', 'Rest'), day('day6', 'Lower B')]],
  ])('applies "%s"', (message, changes, turns) => {
    const { outcome, shown } = run(message, 'edit', changes, turns)
    expect(outcome.status === 'applied' && outcome.ops).toHaveLength(changes.length)
    expect(shown.note).toBeUndefined()
  })

  it.each([
    'I want to know why squats are first', 'I need to understand RIR', "I'd like to know how long to rest",
    'Please explain RIR', 'Can you please tell me what RIR is', 'Show me my plan', 'Tell me about my plan',
    'Can I skip legs today?', 'What should I change?',
  ])('treats "%s" as a question', (message) => expect(about(run(message, 'edit', HARDER).outcome)).toBe('question'))

  it.each([
    'My goal is to lose 5kg', 'Lost 5kg this month!', 'Been sleeping badly', 'Feeling tired today',
    'Feels too easy', 'Sharp pain in my knee when squatting', "I can't train on Fridays anymore",
  ])('treats "%s" as information', (message) => expect(about(run(message, 'edit', HARDER).outcome)).toBe('information'))

  it.each(['nah', 'not really', 'maybe later', 'Nothing for now', 'thx', 'Leave my plan alone'])(
    'treats "%s" as no', (message) => expect(run(message, 'edit', HARDER, OFFER).outcome.status).toBe('declined'),
  )

  it('does not read an "ok" as a yes when nothing was offered', () => {
    const done = asked('Make it harder', "I've drafted 3 changes to sets or reps.")
    for (const message of ['ok', 'Great', '👍']) expect(run(message, 'edit', HARDER, done).outcome.status).toBe('declined')
  })
})

describe('things to leave alone', () => {
  it.each<[string, ChatTurn[]?]>([
    ["Make it harder but don't touch legs"],
    ['Make it harder, leave legs as they are'],
    ['Make everything harder except legs'],
    ["Make it harder but don't change the goblet squat"],
    ['Make it harder without changing Lower A'],
    ['yes but not legs', OFFER],
  ])('%s', (message, turns) => {
    const { outcome, shown } = run(message, 'edit', HARDER, turns)
    expect(outcome.status === 'applied' && outcome.program.workouts.lowerA).toEqual(program.workouts.lowerA)
    expect(outcome.status === 'applied' && outcome.ops).toHaveLength(2)
    expect(shown.note).toContain('You asked me to leave this alone.')
  })

  it("does nothing when told not to change anything", () => {
    const { outcome, shown } = run("Don't change anything, just tell me if squats are ok", 'edit', SQUAT)
    expect(about(outcome)).toBe('keep_plan')
    expect(shown.content).toContain('You asked me not to change anything')
  })

  it('does not remove other chest work when only the chest press was named', () => {
    const { shown } = run('Swap chest press for bench', 'edit', [...BENCH, ...FEWER])
    expect(shown.note).toContain('remove Push-Ups. You didn\'t ask for this.')
  })
})

describe('undo and save are buttons', () => {
  it.each(['Undo that', 'undo the last change', 'Please revert it', 'Go back to my old plan'])('%s', (message) => {
    const { outcome, shown } = run(message, 'edit', HARDER)
    expect(outcome).toEqual({ status: 'use_control', control: 'undo' })
    expect(shown.content).toContain('Tap Undo')
  })
  it.each(['Save it', 'Save my plan', 'can you save this?'])('%s', (message) =>
    expect(run(message, 'edit', []).outcome).toEqual({ status: 'use_control', control: 'save' }),
  )
  it.each(['Go back to 3 sets on chest press', 'Undo that and add curls', 'Save legs for Friday'])(
    'still passes on "%s"', (message) => expect(run(message, 'edit', CURLS).outcome.status).toBe('applied'),
  )
})

describe('rebuilt weeks', () => {
  const build = (workout: string, ...list: Array<[string, string]>) =>
    list.map(([exercise, muscle]) => op({ op: 'add', workout, exercise, sets: 3, reps: '8-12', muscles: [muscle] }))
  const BRO = [
    ...build('Chest & Triceps', ['Bench Press', 'Chest'], ['Pushdown', 'Triceps']),
    ...build('Back & Biceps', ['Row', 'Lats'], ['Curl', 'Biceps']),
    ...build('Leg Day', ['Squat', 'Quads']),
    ...build('Shoulders', ['Overhead Press', 'Front delts']),
    day('day1', 'Chest & Triceps'), day('day2', 'Back & Biceps'), day('day4', 'Leg Day'), day('day5', 'Shoulders'),
  ]

  it('applies the split they described', () => {
    const { shown } = run('Chest and triceps Monday, back and biceps Tuesday, legs Thursday, shoulders Friday', 'restructure', BRO)
    expect(shown).toMatchObject({ editState: 'applied' })
    expect(shown.content).toContain('Chest & Triceps on Monday, Back & Biceps on Tuesday, Leg Day on Thursday, Shoulders on Friday')
  })

  it('says so when the week is not the one asked for', () => {
    expect(run('Switch me to a 5 day bro split', 'restructure', BRO).shown.note).toContain(
      'it has 4 training days, and you asked for 5',
    )
    expect(run('Make it a 3 day full body plan', 'restructure', [day('day5', 'Rest')]).shown.note).toContain(
      "the week doesn't follow the full body plan you asked for",
    )
  })

  it('adds a run to a rest day without counting it as a training day', () => {
    const { outcome, shown } = run('Add a run on Wednesday', 'edit', [day('day3', 'Run')])
    expect(outcome.status).toBe('applied')
    expect(shown.content).toContain('4 training days')
    expect(shown.content).toContain('plus Run on Wednesday')
  })

  it('still asks before a run replaces a lifting day', () => {
    expect(about(run('Make it harder', 'restructure', [...HARDER, day('day1', 'Run')]).outcome)).toBe('days')
  })

  it('does not confuse running with training days', () => {
    const { shown } = run('I run 2 days a week, move upper B to Wednesday', 'edit', [day('day3', 'Upper B'), day('day4', 'Rest')])
    expect(shown.note).toBeUndefined()
  })
})

describe('odd edits', () => {
  it('flags a workout left empty', () => {
    const all = program.workouts.upperA!.exercises.map((item) => op({ op: 'remove', exercise: item.name }))
    expect(run('Remove all of upper A', 'edit', all).shown.note).toContain('Upper A has no exercises left')
  })

  it('explains zero sets and skips a duplicate', () => {
    expect(run('Set chest press to 0 sets', 'edit', [{ ...HARDER[0]!, sets: 0 }]).shown.content).toContain('at least 1 set')
    expect(run('Add curls', 'edit', [...CURLS, ...CURLS]).shown).toMatchObject({ editState: 'partial' })
  })
})

describe('guards', () => {
  it('asks before changing the number of days', () => {
    expect(about(run('Make it harder', 'restructure', [...HARDER, day('day6', 'Upper A')]).outcome)).toBe('days')
    expect(about(run('Move upper B to Wednesday', 'edit', [day('day3', 'Upper B')]).outcome)).toBe('days')
  })

  it('never claims success when nothing was done', () => {
    expect(run('Swap chest press for bench', 'edit', []).shown.content).toContain("didn't make any changes")
    const missing = run('Swap chest press for bench', 'edit', [{ ...BENCH[0]!, from: 'Cable Fly' }])
    expect(missing.shown.content).toContain('nothing in your plan was changed')
  })

  it('lets every suggested change on the start screen through', () => {
    for (const starter of buildStarters(program).filter((item) => item.group === 'adjust')) {
      const message = starter.compose(starter.steps.map((step) => step.options[0]!))
      expect(isPlainQuestion(message), message).toBe(false)
    }
  })
})
