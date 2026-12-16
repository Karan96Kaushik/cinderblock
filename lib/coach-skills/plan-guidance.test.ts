import { describe, expect, it } from 'vitest'
import { applyPlanChangeOps } from '../ai-chat/apply-plan-ops'
import { EXERCISE_CATALOGUE } from '../onboarding/catalogue'
import { applyCoachPatch, type CoachPatch } from '../onboarding/coach-patch'
import { buildProgramFromOnboarding } from '../onboarding/program'
import { defaultAnswers } from '../onboarding/questions'
import { validateProgramDocument, type ProgramDocument, type ProgramExercise } from '../program-json'
import { applyPlanGuidance, withFreshCues, withoutEffort } from './plan-guidance'

const EFFORT = /\bRIR\b|reserve|failure/i
const all = (program: ProgramDocument) => Object.values(program.workouts).flatMap((w) => w.exercises)
const ex = (name: string, rest: Partial<ProgramExercise> = {}): ProgramExercise => ({
  name, sets: 3, muscles: ['Core'], notes: ['Brace hard.'], ...rest,
})
const build = (over: Parameters<typeof defaultAnswers>[0] = {}) =>
  buildProgramFromOnboarding(defaultAnswers(over))

const everyPlan = ([2, 3, 4, 5, 6] as const).flatMap((daysPerWeek) =>
  (['beginner', 'some', 'experienced'] as const).flatMap((experience) =>
    (['machines', 'free_weights', 'both'] as const).map((equipment) => ({
      label: `${daysPerWeek}d ${experience} ${equipment}`,
      program: build({ daysPerWeek, experience, equipment }),
    })),
  ),
)

describe('every generated plan', () => {
  it.each(everyPlan)('$label', ({ program }) => {
    expect(validateProgramDocument(program).ok).toBe(true)

    const { example } = program.progression
    expect(all(program).map((e) => e.name)).toContain(example.exercise)
    expect(example.nextStep).toMatch(/^\d×\d+ → \d×\d+ at the same weight, then add/)

    // One effort number per phase, and nothing elsewhere that could disagree with it.
    for (const phase of ['week1-2', 'week3-6', 'week7', 'week8']) {
      expect(program.weeks[phase]!.join(' ').match(/\d+ RIR/g)).toHaveLength(1)
    }
    expect(program.weeks['week9+']!.join(' ')).toContain('Repeat weeks 3-8')
    expect(program.globalNotes.filter((note) => EFFORT.test(note))).toHaveLength(1)
    for (const exercise of all(program)) {
      expect([exercise.reps, ...exercise.notes].join(' ')).not.toMatch(EFFORT)
    }
  })

  it('gives every bodyweight exercise an easier version', () => {
    for (const item of EXERCISE_CATALOGUE.filter((e) => e.equipment.includes('bodyweight'))) {
      expect(withFreshCues(ex(item.name)).notes.join(' '), item.name).toContain('Easier version:')
    }
  })

  it('keeps beginners, over-65s and injured athletes at 2 RIR in week 7', () => {
    const week7 = (over: Parameters<typeof defaultAnswers>[0]) => build(over).weeks.week7!.join(' ')
    expect(week7({ experience: 'some' })).toContain('1 RIR')
    expect(week7({ experience: 'beginner' })).toContain('2 RIR')
    expect(week7({ experience: 'some', age: 70 })).toContain('2 RIR')
    expect(week7({ experience: 'some', notes: 'sore left knee' })).toContain('2 RIR')
  })
})

describe('plans edited by the onboarding coach', () => {
  const noEdits: CoachPatch = {
    name: '', goal: [], globalNotes: [], schedule: [], removeWorkouts: [], addWorkouts: [],
    renameWorkouts: [], removeExercises: [], replaceExercises: [], addExercises: [],
  }
  const ai = (exercise: ProgramExercise) =>
    ({ reps: null, duration: null, seconds: null, refVideo: null, ...exercise }) as never

  it('repairs the problems from the ticket', () => {
    const draft = build({ daysPerWeek: 3, experience: 'some' })
    const { plan } = applyCoachPatch(draft, {
      ...noEdits,
      globalNotes: ['Warm up first.', 'Leave 1–2 reps in reserve.'],
      addWorkouts: [{
        key: 'push', name: 'Push',
        exercises: [
          ai(ex('Pull-Ups', { sets: 4, reps: '6-10' })),
          ai(ex('Incline Press', { sets: 4, reps: '6-10', notes: ['Control the descent, stop at 2 RIR.'] })),
          ai(ex('Cable Fly', { reps: '12-15', notes: ['Take it close to failure.'] })),
          ai(ex('Plank', { duration: '30-45 seconds', notes: ['Brace hard.', 'Hold until 1–2 RIR.'] })),
        ],
      }],
    })
    const fixed = applyPlanGuidance(plan, false)
    const [pullUps, press, fly, plank] = fixed.workouts.push!.exercises
    expect(pullUps!.notes.at(-1)).toMatch(/^Easier version: .*assisted machine/)
    expect(press!.notes).toEqual(['Control the descent'])
    expect(fly!.notes).toEqual(['Move with control through a full range.'])
    expect(plank!.notes.join(' ')).toContain('start at 30 seconds and add about 5 seconds a week, up to 45.')
    expect(plank!.notes.join(' ')).not.toMatch(EFFORT)
    expect(fixed.progression.example).toMatchObject({
      exercise: 'Incline Press', week1: ['4×6'], week2: ['4×8'], week3: ['4×10'],
    })
    expect(applyPlanGuidance(fixed, false)).toEqual(fixed)
  })

  it('keeps safety warnings and the athlete’s own words', () => {
    expect(withoutEffort('Never train to failure without safeties.')).toBe('Never train to failure without safeties.')
    const program = build({ notes: 'I like going to failure' })
    expect(program.globalNotes.join(' ')).toContain('I like going to failure')
  })
})

describe('edits made in chat', () => {
  const edit = (base: ProgramDocument, op: object) => {
    const result = applyPlanChangeOps(base, [{ reason: 'test', ...op } as never])
    if (!result.ok) throw new Error(result.issues[0]!.message)
    return result.program
  }
  const base = () => build({ daysPerWeek: 3, experience: 'beginner', equipment: 'both' })
  const day = 'fullBodyA'

  it('switches an exercise to timed and back without leftovers', () => {
    const name = base().workouts[day]!.exercises[0]!.name
    const timed = edit(base(), { op: 'swap', workout: day, from: name, to: 'Wall Sit', duration: '30 seconds' })
    expect(timed.workouts[day]!.exercises[0]!.reps).toBeUndefined()
    expect(timed.workouts[day]!.exercises[0]!.notes.join(' ')).toContain('hold for 30 seconds.')
    const back = edit(timed, { op: 'swap', workout: day, from: 'Wall Sit', to: 'Leg Press', reps: '8-12' })
    expect(back.workouts[day]!.exercises[0]!.duration).toBeUndefined()
    expect(back.workouts[day]!.exercises[0]!.notes.join(' ')).not.toContain('Timed hold')
  })

  it('updates the easier version and the progression example', () => {
    const name = base().progression.example.exercise
    const next = edit(base(), { op: 'swap', workout: day, from: name, to: 'Pull-Ups', reps: '6-10' })
    expect(next.workouts[day]!.exercises.find((e) => e.name === 'Pull-Ups')!.notes.join(' ')).toContain('Easier version')
    expect(all(next).map((e) => e.name)).toContain(next.progression.example.exercise)
    const away = edit(next, { op: 'swap', workout: day, from: 'Pull-Ups', to: 'Lat Pulldown Wide' })
    expect(JSON.stringify(away.workouts[day])).not.toContain('assisted machine')
  })

  it('leaves a hand-written example alone', () => {
    const program = base()
    program.progression.example.nextStep = 'Increase to 105kg'
    const next = edit(program, { op: 'set', workout: day, exercise: program.progression.example.exercise, sets: 5 })
    expect(next.progression.example.nextStep).toBe('Increase to 105kg')
  })
})
