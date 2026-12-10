import type { ProgramDocument } from '@/lib/program-json'
import { buildProgramFromOnboarding } from './program'
import { defaultAnswers } from './questions'
import type { OnboardingAnswerKey } from './coach-protocol'
import type { BcaHints, OnboardingAnswers } from './types'

/**
 * Sensible opening drafts. One is picked at random so the athlete starts from a
 * real plan that then visibly reshapes around their answers.
 */
const STARTER_PRESETS: Array<Pick<OnboardingAnswers, 'daysPerWeek' | 'experience' | 'equipment'>> = [
  { daysPerWeek: 3, experience: 'beginner', equipment: 'machines' },
  { daysPerWeek: 3, experience: 'some', equipment: 'both' },
  { daysPerWeek: 4, experience: 'some', equipment: 'both' },
  { daysPerWeek: 4, experience: 'some', equipment: 'free_weights' },
  { daysPerWeek: 3, experience: 'beginner', equipment: 'both' },
]

export type StarterPlan = {
  /** Answers the starter was built from; unanswered questions fall back to these. */
  baseline: OnboardingAnswers
  program: ProgramDocument
}

export function buildStarterPlan(random: () => number = Math.random): StarterPlan {
  const preset = STARTER_PRESETS[Math.floor(random() * STARTER_PRESETS.length)] ?? STARTER_PRESETS[0]
  const baseline = defaultAnswers(preset)
  const program = buildProgramFromOnboarding(baseline)
  return { baseline, program: { ...program, name: 'Starter plan' } }
}

/** Deterministic plan for the answers so far — used when the AI coach is unavailable. */
export function buildRulesPlan(
  baseline: OnboardingAnswers,
  answered: Partial<OnboardingAnswers>,
  bca?: BcaHints | null,
): ProgramDocument {
  const merged: OnboardingAnswers = { ...baseline, ...answered }
  if (!merged.age && bca?.age) merged.age = bca.age
  if (!merged.sex && bca?.sex) merged.sex = bca.sex
  return buildProgramFromOnboarding(merged, bca ?? undefined)
}

export function rulesHeadline(
  key: OnboardingAnswerKey | 'bca' | null | undefined,
  answers: Partial<OnboardingAnswers>,
): string {
  switch (key) {
    case 'daysPerWeek':
      return `Rebuilt your week around ${answers.daysPerWeek} training days`
    case 'experience':
      return answers.experience === 'beginner'
        ? 'Simplified exercise choices while you learn the movements'
        : 'Matched exercise difficulty and volume to your experience'
    case 'equipment':
      return answers.equipment === 'machines'
        ? 'Swapped in machine and cable options'
        : answers.equipment === 'free_weights'
          ? 'Swapped in dumbbell and barbell options'
          : 'Opened up the full gym for exercise choices'
    case 'notes':
      return 'Adjusted exercises around your notes'
    case 'bca':
      return 'Tuned the plan to your body scan'
    case 'age':
    case 'sex':
      return 'Tuned recovery and volume defaults'
    default:
      return 'Updated your plan'
  }
}

function exerciseSignature(exercise: ProgramDocument['workouts'][string]['exercises'][number]): string {
  return `${exercise.name}|${exercise.sets}|${exercise.reps ?? exercise.duration ?? ''}`
}

/** Keys `${workoutKey}:${index}` whose exercise differs from the previous draft. */
export function changedExerciseKeys(prev: ProgramDocument | null, next: ProgramDocument): Set<string> {
  const changed = new Set<string>()
  if (!prev) return changed
  for (const [key, workout] of Object.entries(next.workouts)) {
    const before = prev.workouts[key]
    workout.exercises.forEach((exercise, index) => {
      const old = before?.exercises[index]
      if (!old || exerciseSignature(old) !== exerciseSignature(exercise)) {
        changed.add(`${key}:${index}`)
      }
    })
  }
  return changed
}

export function scheduleChanged(prev: ProgramDocument | null, next: ProgramDocument): boolean {
  if (!prev) return false
  return JSON.stringify(prev.schedule) !== JSON.stringify(next.schedule)
}
