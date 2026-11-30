import { equipmentMatches, exercisesForPattern } from './catalogue'
import { deriveGoalFromNotes, parseInjuryFlags } from './injuries'
import { getSplitTemplate, slotsForWorkoutKey } from './splits'
import type {
  AthleteProfile,
  BcaHints,
  CatalogueExercise,
  ExperienceLevel,
  OnboardingAnswers,
  ResolvedSlot,
  ResolveResult,
} from './types'

function maxDifficulty(experience: ExperienceLevel): number {
  if (experience === 'beginner') return 2
  if (experience === 'some') return 3
  return 3
}

function setsForExperience(experience: ExperienceLevel, pattern: string): number {
  if (pattern === 'conditioning' || pattern === 'core') return experience === 'beginner' ? 2 : 3
  if (experience === 'beginner') return 3
  if (experience === 'experienced') return 4
  return 3
}

function shouldAvoid(exercise: CatalogueExercise, injuryFlags: string[]): boolean {
  return injuryFlags.some((flag) => exercise.jointLoad.includes(flag as CatalogueExercise['jointLoad'][number]))
}

function bcaWantsUnilateral(bca?: BcaHints): boolean {
  return (bca?.weakSegments?.length ?? 0) > 0
}

function wantsConditioning(profile: AthleteProfile): boolean {
  if (profile.goal === 'fat_loss') return true
  if (typeof profile.bca?.pbfPct === 'number' && profile.bca.pbfPct >= 22) return true
  if (profile.bca?.highTrunkFat) return true
  return false
}

function rankExercise(
  exercise: CatalogueExercise,
  profile: AthleteProfile,
  preferUnilateral: boolean,
): number {
  let score = 0
  score += (4 - exercise.difficulty) * (profile.experience === 'beginner' ? 3 : 1)
  if (equipmentMatches(exercise, profile.equipment)) score += 10
  else score -= 20
  if (preferUnilateral && exercise.unilateral) score += 8
  if (!preferUnilateral && exercise.unilateral) score -= 2
  if (profile.experience === 'experienced' && exercise.difficulty === 3) score += 4
  return score
}

function pickExercise(
  pattern: CatalogueExercise['pattern'],
  profile: AthleteProfile,
  slotId: string,
  previousId?: string,
): { exercise: CatalogueExercise; reason?: string } {
  const candidates = exercisesForPattern(pattern).filter(
    (ex) =>
      !shouldAvoid(ex, profile.injuryFlags) &&
      ex.difficulty <= maxDifficulty(profile.experience) &&
      equipmentMatches(ex, profile.equipment),
  )

  const preferUni =
    bcaWantsUnilateral(profile.bca) && (pattern === 'h-pull' || pattern === 'v-pull' || pattern === 'lunge')

  const ranked = [...candidates].sort(
    (a, b) => rankExercise(b, profile, preferUni) - rankExercise(a, profile, preferUni),
  )

  let picked = ranked[0]
  let reason: string | undefined

  if (!picked && previousId) {
    const fallback = exercisesForPattern(pattern).find((e) => e.id === previousId)
    if (fallback) picked = fallback
  }

  if (!picked) {
    const any = exercisesForPattern(pattern)[0]
    picked = any
  }

  if (picked && profile.equipment === 'machines' && !picked.equipment.includes('machine')) {
    const machineAlt = ranked.find((e) => e.equipment.includes('machine') && e.swapGroup === picked?.swapGroup)
    if (machineAlt) {
      reason = `Swapped to ${machineAlt.name}: machines available`
      picked = machineAlt
    }
  }

  if (picked && profile.equipment === 'free_weights' && picked.equipment.includes('machine')) {
    const freeAlt = ranked.find(
      (e) =>
        e.swapGroup === picked?.swapGroup &&
        e.equipment.some((t) => t === 'dumbbell' || t === 'barbell' || t === 'bodyweight'),
    )
    if (freeAlt) {
      reason = `Swapped to ${freeAlt.name}: free weights`
      picked = freeAlt
    }
  }

  if (preferUni && picked && !picked.unilateral) {
    const uni = ranked.find((e) => e.unilateral && e.pattern === pattern)
    if (uni) {
      reason = 'Added unilateral work from your scan'
      picked = uni
    }
  }

  if (
    pattern === 'conditioning' &&
    wantsConditioning(profile) &&
    picked?.name.toLowerCase().includes('walk')
  ) {
    reason = 'Conditioning finisher for body-comp goal'
  }

  if (profile.injuryFlags.includes('knee') && picked?.jointLoad.includes('knee')) {
    reason = 'Adjusted for knee-friendly options'
  }

  return { exercise: picked!, reason }
}

export function buildAthleteProfile(answers: OnboardingAnswers, bca?: BcaHints): AthleteProfile {
  const injuryFlags = parseInjuryFlags(answers.notes)
  const goal = answers.goal ?? deriveGoalFromNotes(answers.notes)
  return {
    ...answers,
    bca,
    injuryFlags,
    goal,
    age: answers.age ?? bca?.age,
    sex: answers.sex ?? bca?.sex,
  }
}

/** Deterministic rules engine: profile → preview slots with swap reasons. */
export function resolveOnboardingPlan(
  answers: OnboardingAnswers,
  bca?: BcaHints,
  previousSelections?: Record<string, string>,
): ResolveResult {
  const profile = buildAthleteProfile(answers, bca)
  const usePpl = profile.daysPerWeek >= 3 && (profile.experience !== 'beginner' || profile.daysPerWeek >= 5)
  const split = getSplitTemplate(profile.daysPerWeek, usePpl)

  let slots = split.slots
  if (!wantsConditioning(profile)) {
    slots = slots.filter((s) => s.pattern !== 'conditioning')
  }
  if (slots.length > 10) {
    slots = slots.slice(0, 10)
  }
  while (slots.length < 6) {
    const extra = split.slots.find((s) => !slots.some((x) => x.slotId === s.slotId))
    if (!extra) break
    slots = [...slots, extra]
  }

  const resolved: ResolvedSlot[] = slots.map((slot) => {
    const prev = previousSelections?.[slot.slotId]
    const { exercise, reason } = pickExercise(slot.pattern, profile, slot.slotId, prev)
    return {
      slotId: slot.slotId,
      pattern: slot.pattern,
      exercise,
      sets: setsForExperience(profile.experience, slot.pattern),
      reason,
    }
  })

  return {
    preview: {
      splitLabel: split.label,
      dayLabel: split.previewDayLabel,
      slots: resolved,
    },
    profile,
    splitKey: split.key,
  }
}

export function resolveAllWorkoutSlots(
  answers: OnboardingAnswers,
  bca?: BcaHints,
): Record<string, ResolvedSlot[]> {
  const profile = buildAthleteProfile(answers, bca)
  const usePpl = profile.daysPerWeek >= 3 && (profile.experience !== 'beginner' || profile.daysPerWeek >= 5)
  const split = getSplitTemplate(profile.daysPerWeek, usePpl)
  const out: Record<string, ResolvedSlot[]> = {}

  for (const key of split.workoutKeys) {
    const slotDefs = slotsForWorkoutKey(key)
    let slots = slotDefs
    if (!wantsConditioning(profile)) {
      slots = slots.filter((s) => s.pattern !== 'conditioning')
    }
    out[key] = slots.map((slot) => {
      const { exercise, reason } = pickExercise(slot.pattern, profile, slot.slotId)
      return {
        slotId: slot.slotId,
        pattern: slot.pattern,
        exercise,
        sets: setsForExperience(profile.experience, slot.pattern),
        reason,
      }
    })
  }
  return out
}