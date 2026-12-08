import { EXERCISE_CATALOGUE, equipmentMatches, exercisesForPattern } from './catalogue'
import { deriveGoalFromNotes, parseInjuryFlags } from './injuries'
import { getSplitTemplate, slotsForWorkoutKey, trainingDayPlan } from './splits'
import type {
  AthleteProfile,
  BcaHints,
  CatalogueExercise,
  ExperienceLevel,
  OnboardingAnswers,
  ResolvedDayPreview,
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

const catalogueIndex = new Map(EXERCISE_CATALOGUE.map((exercise, index) => [exercise.id, index]))

/**
 * Beginners lean on the simplest option. Intermediate lifters prefer a step up
 * from that, and experienced lifters prefer the hardest legal option. Without
 * this, every experience level collapsed onto the easiest machine.
 */
function difficultyScore(exercise: CatalogueExercise, experience: ExperienceLevel): number {
  if (experience === 'beginner') return (3 - exercise.difficulty) * 5
  if (experience === 'experienced') return exercise.difficulty * 5
  if (exercise.difficulty === 2) return 8
  if (exercise.difficulty === 1) return 4
  return 2
}

function rankExercise(
  exercise: CatalogueExercise,
  profile: AthleteProfile,
  preferUnilateral: boolean,
): number {
  let score = difficultyScore(exercise, profile.experience)
  if (equipmentMatches(exercise, profile.equipment)) score += 10
  else score -= 20
  if (preferUnilateral && exercise.unilateral) score += 8
  if (!preferUnilateral && exercise.unilateral) score -= 2
  return score
}

function splitFamily(workoutKey: string): string {
  if (workoutKey.startsWith('fullBody')) return 'fullBody'
  if (workoutKey.startsWith('upper')) return 'upper'
  if (workoutKey.startsWith('lower')) return 'lower'
  if (workoutKey.startsWith('push')) return 'push'
  if (workoutKey.startsWith('pull')) return 'pull'
  if (workoutKey.startsWith('legs')) return 'legs'
  return workoutKey
}

function variantRank(workoutKey: string): number {
  if (workoutKey.endsWith('C')) return 2
  if (workoutKey.endsWith('B')) return 1
  return 0
}

function pickExercise(
  pattern: CatalogueExercise['pattern'],
  profile: AthleteProfile,
  avoidIds?: ReadonlySet<string>,
  previousId?: string,
): { exercise: CatalogueExercise; reason?: string } | null {
  const avoid = avoidIds ?? new Set<string>()
  const candidates = exercisesForPattern(pattern).filter(
    (ex) =>
      !avoid.has(ex.id) &&
      !shouldAvoid(ex, profile.injuryFlags) &&
      ex.difficulty <= maxDifficulty(profile.experience) &&
      equipmentMatches(ex, profile.equipment),
  )

  const preferUni =
    bcaWantsUnilateral(profile.bca) && (pattern === 'h-pull' || pattern === 'v-pull' || pattern === 'lunge')

  const ranked = [...candidates].sort((a, b) => {
    const scoreDiff = rankExercise(b, profile, preferUni) - rankExercise(a, profile, preferUni)
    if (scoreDiff !== 0) return scoreDiff
    return (catalogueIndex.get(a.id) ?? 0) - (catalogueIndex.get(b.id) ?? 0)
  })

  // Tied scores used to hide experience. Experienced lifters take the later option in a tie
  // (incline press over the first dumbbell press). Intermediate keeps the first match.
  if (ranked.length > 1 && profile.experience === 'experienced') {
    const topScore = rankExercise(ranked[0]!, profile, preferUni)
    let end = 1
    while (end < ranked.length && rankExercise(ranked[end]!, profile, preferUni) === topScore) end += 1
    if (end > 1) {
      const group = ranked.slice(0, end).reverse()
      ranked.splice(0, end, ...group)
    }
  }

  let picked = ranked[0]
  let reason: string | undefined

  if (!picked && previousId && !avoid.has(previousId)) {
    const fallback = exercisesForPattern(pattern).find(
      (exercise) =>
        exercise.id === previousId &&
        !shouldAvoid(exercise, profile.injuryFlags) &&
        exercise.difficulty <= maxDifficulty(profile.experience),
    )
    if (fallback) picked = fallback
  }

  if (!picked) return null

  if (profile.equipment === 'machines' && !picked.equipment.includes('machine') && !picked.equipment.includes('cable')) {
    const machineAlt = ranked.find(
      (exercise) =>
        (exercise.equipment.includes('machine') || exercise.equipment.includes('cable')) &&
        exercise.swapGroup === picked?.swapGroup,
    )
    if (machineAlt) {
      reason = `Swapped to ${machineAlt.name}: machines available`
      picked = machineAlt
    }
  }

  if (profile.equipment === 'free_weights' && picked.equipment.includes('machine') && !picked.equipment.includes('cable')) {
    const freeAlt = ranked.find(
      (exercise) =>
        exercise.swapGroup === picked?.swapGroup &&
        exercise.equipment.some((tag) => tag === 'dumbbell' || tag === 'barbell' || tag === 'bodyweight'),
    )
    if (freeAlt) {
      reason = `Swapped to ${freeAlt.name}: free weights`
      picked = freeAlt
    }
  }

  if (preferUni && !picked.unilateral) {
    const uni = ranked.find((exercise) => exercise.unilateral && exercise.pattern === pattern)
    if (uni) {
      reason = 'Added unilateral work from your scan'
      picked = uni
    }
  }

  if (
    pattern === 'conditioning' &&
    wantsConditioning(profile) &&
    picked.name.toLowerCase().includes('walk')
  ) {
    reason = 'Conditioning finisher for body-comp goal'
  }

  if (profile.injuryFlags.includes('knee') && picked.jointLoad.includes('knee') && !picked.jointLoad.includes('impact')) {
    reason = 'Adjusted for knee-friendly options'
  }

  return { exercise: picked, reason }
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

function usePplSplit(profile: AthleteProfile): boolean {
  return profile.daysPerWeek >= 3 && (profile.experience !== 'beginner' || profile.daysPerWeek >= 5)
}

function resolveDaySlots(
  workoutKey: string,
  profile: AthleteProfile,
  reservedIds: ReadonlySet<string>,
): ResolvedSlot[] {
  let slotDefs = slotsForWorkoutKey(workoutKey)
  if (!wantsConditioning(profile)) {
    slotDefs = slotDefs.filter((slot) => slot.pattern !== 'conditioning')
  }

  const usedToday = new Set<string>()
  const variant = variantRank(workoutKey)
  const resolved: ResolvedSlot[] = []

  for (const slot of slotDefs) {
    const avoid = new Set(usedToday)
    if (variant > 0) {
      for (const id of reservedIds) avoid.add(id)
    }
    let picked = pickExercise(slot.pattern, profile, avoid)
    if (!picked && variant > 0) {
      picked = pickExercise(slot.pattern, profile, usedToday)
    }
    if (!picked) continue
    usedToday.add(picked.exercise.id)
    resolved.push({
      slotId: slot.slotId,
      pattern: slot.pattern,
      exercise: picked.exercise,
      sets: setsForExperience(profile.experience, slot.pattern),
      reason: picked.reason,
    })
  }

  return resolved
}

/** Every training day for this profile, with A/B variants kept distinct. */
export function resolveTrainingDays(answers: OnboardingAnswers, bca?: BcaHints): ResolvedDayPreview[] {
  const profile = buildAthleteProfile(answers, bca)
  const split = getSplitTemplate(profile.daysPerWeek, usePplSplit(profile))
  const reservedByFamily = new Map<string, Set<string>>()
  const days: ResolvedDayPreview[] = []

  for (const day of trainingDayPlan(split, profile.daysPerWeek)) {
    const family = splitFamily(day.key)
    const reserved = reservedByFamily.get(family) ?? new Set<string>()
    const slots = resolveDaySlots(day.key, profile, reserved)
    const nextReserved = new Set(reserved)
    for (const slot of slots) nextReserved.add(slot.exercise.id)
    reservedByFamily.set(family, nextReserved)
    days.push({
      dayKey: day.key,
      splitLabel: split.label,
      dayLabel: day.label,
      slots,
    })
  }

  return days
}

/** Deterministic rules engine: profile → every training day, plus the first day as `preview`. */
export function resolveOnboardingPlan(
  answers: OnboardingAnswers,
  bca?: BcaHints,
  _previousSelections?: Record<string, string>,
): ResolveResult {
  const profile = buildAthleteProfile(answers, bca)
  const split = getSplitTemplate(profile.daysPerWeek, usePplSplit(profile))
  const days = resolveTrainingDays(answers, bca)
  const week = split.scheduleForDays[profile.daysPerWeek] ?? []
  const preview = days[0] ?? {
    dayKey: split.previewDayId,
    splitLabel: split.label,
    dayLabel: split.previewDayLabel,
    slots: [],
  }

  return {
    preview,
    days,
    week,
    profile,
    splitKey: split.key,
  }
}

export function resolveAllWorkoutSlots(
  answers: OnboardingAnswers,
  bca?: BcaHints,
): Record<string, ResolvedSlot[]> {
  const out: Record<string, ResolvedSlot[]> = {}
  for (const day of resolveTrainingDays(answers, bca)) {
    out[day.dayKey] = day.slots
  }
  return out
}