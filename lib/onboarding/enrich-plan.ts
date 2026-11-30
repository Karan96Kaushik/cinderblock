import type { ProgramDocument } from '@/lib/program-json'
import { buildProgramFromOnboarding } from './program'
import type { BcaHints, OnboardingAnswers, OnboardingPlanResult } from './types'
import { buildAthleteBrief } from './brief'
import { resolveOnboardingPlan } from './resolver'

/**
 * Finalizes the plan. Optional LLM enrichment is disabled until Vertex onboarding
 * endpoint is registered — keeps ≤1 call when enabled via env.
 */
export async function finalizeOnboardingPlan(
  answers: OnboardingAnswers,
  bca?: BcaHints,
): Promise<OnboardingPlanResult> {
  const resolved = resolveOnboardingPlan(answers, bca)
  const athleteBrief = buildAthleteBrief(resolved.profile, resolved)
  let program = buildProgramFromOnboarding(answers, bca)

  const useLlm = import.meta.env.VITE_ONBOARDING_LLM === 'true'
  let usedLlmEnrichment = false

  if (useLlm) {
    program = {
      ...program,
      globalNotes: [
        ...program.globalNotes,
        'Coach notes (template):',
        athleteBrief.split('\n').slice(-4).join(' ').slice(0, 240),
      ],
    }
    usedLlmEnrichment = false
  }

  const programId = `onboarding-${answers.daysPerWeek}d-${Date.now()}`
  return { programId, program, athleteBrief, usedLlmEnrichment }
}
