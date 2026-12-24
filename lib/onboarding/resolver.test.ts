import { describe, expect, it } from 'vitest'
import { buildAthleteBrief } from './brief'
import { buildProgramFromOnboarding } from './program'
import { defaultAnswers, mergeBcaIntoAnswers } from './questions'
import { resolveOnboardingPlan } from './resolver'
import { validateProgramDocument } from '@/lib/program-json'
import type { BcaHints } from './types'

describe('onboarding rules engine', () => {
  it('prefers machine variants when equipment is machines', () => {
    const answers = defaultAnswers({ equipment: 'machines', daysPerWeek: 4, experience: 'some' })
    const result = resolveOnboardingPlan(answers)
    const names = result.preview.slots.map((s) => s.exercise.name).join(' ')
    expect(names).toMatch(/Machine|Leg Press|Lat Pulldown/i)
    expect(result.preview.slots.length).toBeGreaterThanOrEqual(6)
    expect(result.preview.slots.length).toBeLessThanOrEqual(10)
  })

  it('swaps to dumbbell press when free weights selected', () => {
    const machines = resolveOnboardingPlan(defaultAnswers({ equipment: 'machines', daysPerWeek: 3 })).preview
      .slots
    const free = resolveOnboardingPlan(defaultAnswers({ equipment: 'free_weights', daysPerWeek: 3 })).preview.slots
    const machineChest = machines.find((s) => s.pattern === 'h-push')?.exercise.id
    const freeChest = free.find((s) => s.pattern === 'h-push')?.exercise.id
    expect(machineChest).not.toEqual(freeChest)
  })

  it('caps difficulty for beginners', () => {
    const result = resolveOnboardingPlan(defaultAnswers({ experience: 'beginner', daysPerWeek: 3 }))
    for (const slot of result.preview.slots) {
      expect(slot.exercise.difficulty).toBeLessThanOrEqual(2)
    }
  })

  it('adds unilateral work when BCA flags weak arm', () => {
    const bca: BcaHints = { weakSegments: ['LA'], pbfPct: 18 }
    const result = resolveOnboardingPlan(defaultAnswers({ daysPerWeek: 4 }), bca)
    const pullSlot = result.preview.slots.find((s) => s.pattern === 'h-pull' || s.pattern === 'v-pull')
    expect(pullSlot?.exercise.unilateral).toBe(true)
  })

  it('omits high-impact lunges when knee noted', () => {
    const result = resolveOnboardingPlan(defaultAnswers({ notes: 'sore left knee', daysPerWeek: 4 }))
    const lunge = result.preview.slots.find((s) => s.pattern === 'lunge')
    if (lunge) {
      expect(lunge.exercise.jointLoad).not.toContain('impact')
    } else {
      expect(result.preview.slots.every((s) => !s.exercise.jointLoad.includes('impact'))).toBe(true)
    }
  })

  it('skips age/sex in flow merge when BCA provides them', () => {
    const merged = mergeBcaIntoAnswers(defaultAnswers(), { age: 30, sex: 'female' })
    expect(merged.age).toBe(30)
    expect(merged.sex).toBe('female')
  })

  it('builds a valid ProgramDocument', () => {
    const program = buildProgramFromOnboarding(defaultAnswers({ daysPerWeek: 4, age: 25, sex: 'male' }))
    const validated = validateProgramDocument(program)
    expect(validated.ok).toBe(true)
  })

  it('builds athlete brief with Android-style header', () => {
    const resolved = resolveOnboardingPlan(defaultAnswers({ daysPerWeek: 4 }))
    const brief = buildAthleteBrief(resolved.profile, resolved)
    expect(brief).toMatch(/^Athlete profile:/m)
    expect(brief).toContain('Training days per week: 4')
  })

  it('previews every training day and updates with days per week', () => {
    for (const daysPerWeek of [2, 3, 4, 5, 6] as const) {
      const result = resolveOnboardingPlan(defaultAnswers({ daysPerWeek, experience: 'some' }))
      expect(result.days).toHaveLength(daysPerWeek)
      expect(result.days.map((day) => day.dayLabel).join('|')).not.toContain('Rest')
      expect(result.preview.dayKey).toBe(result.days[0]?.dayKey)
    }
    const four = resolveOnboardingPlan(defaultAnswers({ daysPerWeek: 4 }))
    const six = resolveOnboardingPlan(defaultAnswers({ daysPerWeek: 6, experience: 'some' }))
    expect(four.days.map((day) => day.dayLabel)).toEqual(['Upper A', 'Lower A', 'Upper B', 'Lower B'])
    expect(six.days).toHaveLength(6)
  })

  it('keeps A and B days distinct and does not repeat an exercise inside a day', () => {
    const result = resolveOnboardingPlan(
      defaultAnswers({ daysPerWeek: 4, equipment: 'both', experience: 'some' }),
    )
    const byKey = Object.fromEntries(result.days.map((day) => [day.dayKey, day.slots.map((slot) => slot.exercise.id)]))
    expect(byKey.upperA?.join('|')).not.toEqual(byKey.upperB?.join('|'))
    expect(byKey.lowerA?.join('|')).not.toEqual(byKey.lowerB?.join('|'))
    for (const day of result.days) {
      const ids = day.slots.map((slot) => slot.exercise.id)
      expect(new Set(ids).size).toBe(ids.length)
      expect(ids.length).toBeGreaterThan(0)
    }

    const pushWeek = resolveOnboardingPlan(
      defaultAnswers({ daysPerWeek: 3, equipment: 'machines', experience: 'some' }),
    )
    const push = pushWeek.days.find((day) => day.dayKey === 'push')
    const pushIds = push?.slots.map((slot) => slot.exercise.id) ?? []
    expect(new Set(pushIds).size).toBe(pushIds.length)
    expect(pushIds.filter((id) => id === 'chest-press-machine').length).toBeLessThanOrEqual(1)
  })

  it('changes the preview when experience or equipment changes', () => {
    const beginner = resolveOnboardingPlan(
      defaultAnswers({ daysPerWeek: 4, experience: 'beginner', equipment: 'both' }),
    )
    const some = resolveOnboardingPlan(
      defaultAnswers({ daysPerWeek: 4, experience: 'some', equipment: 'both' }),
    )
    const machines = resolveOnboardingPlan(
      defaultAnswers({ daysPerWeek: 4, experience: 'some', equipment: 'machines' }),
    )
    const names = (result: ReturnType<typeof resolveOnboardingPlan>) =>
      result.preview.slots.map((slot) => slot.exercise.id).join('|')
    expect(names(beginner)).not.toEqual(names(some))
    expect(names(some)).not.toEqual(names(machines))
  })

  it('uses body-scan body fat to keep a conditioning finisher on lower days', () => {
    const withScan = resolveOnboardingPlan(defaultAnswers({ daysPerWeek: 4, equipment: 'both' }), {
      pbfPct: 23.3,
    })
    const without = resolveOnboardingPlan(defaultAnswers({ daysPerWeek: 4, equipment: 'both' }))
    const lower = withScan.days.find((day) => day.dayKey === 'lowerA')
    expect(lower?.slots.some((slot) => slot.pattern === 'conditioning')).toBe(true)
    const plain = without.days.find((day) => day.dayKey === 'lowerA')
    expect(plain?.slots.some((slot) => slot.pattern === 'conditioning')).toBe(false)
  })

  it.each(['beginner', 'some', 'experienced'] as const)('gives cardio finishers one set (%s)', (experience) => {
    const cardio = ([2, 3, 4, 5, 6] as const)
      .flatMap((daysPerWeek) => resolveOnboardingPlan(defaultAnswers({ daysPerWeek, experience }), { pbfPct: 30 }).days)
      .flatMap((day) => day.slots)
      .filter((slot) => slot.pattern === 'conditioning')
    expect(cardio.length).toBeGreaterThan(0)
    expect(cardio.map((slot) => slot.sets)).toEqual(cardio.map(() => 1))
  })

  it('stores free-text injuries and goals on the saved program', () => {
    const notes = 'Recomposition, protect the left knee on lunges'
    const program = buildProgramFromOnboarding(defaultAnswers({ notes, daysPerWeek: 4 }))
    expect(program.goal[0]).toBe(notes)
    expect(program.goal.some((goal) => goal.toLowerCase().includes('recomposition'))).toBe(true)
    expect(program.globalNotes.some((note) => note.includes(notes))).toBe(true)
  })
})
describe('starter plans meet the program-design checks', () => {
  const ACCESSORY = new Set(['rear_delt', 'ham_iso', 'biceps', 'triceps', 'chest_fly', 'lateral_raise'])
  const COMPOUND_PATTERNS = new Set(['squat', 'hinge', 'h-push', 'v-push', 'h-pull', 'v-pull'])
  const setups = ([2, 3, 4, 5, 6] as const).flatMap((daysPerWeek) =>
    (['beginner', 'some', 'experienced'] as const).flatMap((experience) =>
      (['machines', 'free_weights', 'both'] as const).map((equipment) => ({
        label: `${daysPerWeek}d ${experience} ${equipment}`,
        answers: defaultAnswers({ daysPerWeek, experience, equipment }),
      })),
    ),
  )

  it.each(setups)('$label', ({ answers }) => {
    const { days } = resolveOnboardingPlan(answers)
    const slots = days.flatMap((day) => day.slots)
    const groups = new Set(slots.map((slot) => slot.exercise.swapGroup))

    // Rear delts whenever the plan presses; hamstrings get a leg curl as well as a hinge.
    expect(slots.some((slot) => /push/.test(slot.exercise.pattern))).toBe(true)
    expect(groups.has('rear_delt')).toBe(true)
    expect(groups.has('ham_iso')).toBe(true)
    // Some pulling every week, even when pull-ups are too hard.
    expect(slots.some((slot) => /pull/.test(slot.exercise.pattern) && !ACCESSORY.has(slot.exercise.swapGroup))).toBe(true)

    for (const day of days) {
      // At most two compounds of one pattern in a session.
      const counts = new Map<string, number>()
      for (const { exercise } of day.slots) {
        if (!COMPOUND_PATTERNS.has(exercise.pattern) || ACCESSORY.has(exercise.swapGroup)) continue
        counts.set(exercise.pattern, (counts.get(exercise.pattern) ?? 0) + 1)
      }
      expect(Math.max(0, ...counts.values()), day.dayKey).toBeLessThanOrEqual(2)
      // Core and finishers stay last.
      const firstLast = day.slots.findIndex((slot) => ['core', 'carry', 'conditioning'].includes(slot.pattern))
      if (firstLast !== -1) {
        expect(day.slots.slice(firstLast).every((slot) => ['core', 'carry', 'conditioning'].includes(slot.pattern)), day.dayKey).toBe(true)
      }
    }
  })
})
