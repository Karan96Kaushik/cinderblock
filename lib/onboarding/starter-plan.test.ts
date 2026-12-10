import { describe, expect, it } from 'vitest'
import { validateProgramDocument } from '@/lib/program-json'
import { buildRulesPlan, buildStarterPlan, changedExerciseKeys } from './starter-plan'
import { buildOnboardingCoachPrompt } from './coach-protocol'

describe('starter plan', () => {
  it('builds a valid plan for every preset', () => {
    for (const r of [0, 0.2, 0.4, 0.6, 0.99]) {
      const { program } = buildStarterPlan(() => r)
      expect(validateProgramDocument(program).ok).toBe(true)
    }
  })

  it('rules fallback reflects answers so the plan changes', () => {
    const { baseline, program } = buildStarterPlan(() => 0)
    const next = buildRulesPlan(baseline, { daysPerWeek: 6, experience: 'experienced', equipment: 'free_weights' })
    expect(JSON.stringify(next.workouts)).not.toBe(JSON.stringify(program.workouts))
    const trainingDays = Object.values(next.schedule).filter((d) => !/^rest$/i.test(d)).length
    expect(trainingDays).toBe(6)
    expect(changedExerciseKeys(program, next).size).toBeGreaterThan(0)
  })

  it('prompt lists only answered fields', () => {
    const { program } = buildStarterPlan(() => 0)
    const prompt = buildOnboardingCoachPrompt({
      stage: 'revise',
      answers: { equipment: 'machines' },
      lastAnswered: 'equipment',
      plan: program,
    })
    expect(prompt).toContain('Equipment: mostly machines')
    expect(prompt).not.toContain('Training days per week')
    expect(prompt).toContain('They just answered: Equipment')
  })
})
