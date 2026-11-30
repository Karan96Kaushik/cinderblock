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
})