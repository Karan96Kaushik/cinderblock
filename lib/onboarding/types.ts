import type { ProgramDocument } from '@/lib/program-json'

export type MovementPattern =
  | 'squat'
  | 'hinge'
  | 'h-push'
  | 'v-push'
  | 'h-pull'
  | 'v-pull'
  | 'lunge'
  | 'core'
  | 'carry'
  | 'conditioning'

export type EquipmentTag =
  | 'machine'
  | 'dumbbell'
  | 'barbell'
  | 'cable'
  | 'bodyweight'
  | 'kettlebell'
  | 'smith'

export type ExperienceLevel = 'beginner' | 'some' | 'experienced'

export type EquipmentPreference = 'machines' | 'free_weights' | 'both'

export type Sex = 'male' | 'female' | 'other'

export type TrainingGoal = 'fat_loss' | 'recomp' | 'muscle_gain' | 'general'

export type BcaSegment = 'RA' | 'LA' | 'TR' | 'RL' | 'LL'

export type BcaParseStatus = 'idle' | 'parsing' | 'ready' | 'error' | 'skipped'

/** Compact BCA hints used by the rules engine (from scan parse or manual). */
export type BcaHints = {
  age?: number
  sex?: Sex
  heightCm?: number
  weightKg?: number
  pbfPct?: number
  bmi?: number
  visceralFatLevel?: number
  smmKg?: number
  smi?: number
  fatControlKg?: number
  muscleControlKg?: number
  weakSegments?: BcaSegment[]
  highTrunkFat?: boolean
}

export type OnboardingAnswers = {
  daysPerWeek: 2 | 3 | 4 | 5 | 6
  age?: number
  sex?: Sex
  experience: ExperienceLevel
  equipment: EquipmentPreference
  notes: string
  goal?: TrainingGoal
}

export type AthleteProfile = OnboardingAnswers & {
  bca?: BcaHints
  injuryFlags: string[]
}

export type CatalogueExercise = {
  id: string
  name: string
  pattern: MovementPattern
  equipment: EquipmentTag[]
  difficulty: 1 | 2 | 3
  jointLoad: Array<'knee' | 'hip' | 'shoulder' | 'spine' | 'impact'>
  unilateral: boolean
  swapGroup: string
  muscles: string[]
  defaultSets: number
  reps?: string
  duration?: string
  /** Slug under public/exercises/{slug}/ for free-exercise-db frames */
  imageSlug?: string
  notes: string[]
}

export type ResolvedSlot = {
  slotId: string
  pattern: MovementPattern
  exercise: CatalogueExercise
  sets: number
  reason?: string
}

export type ResolvedDayPreview = {
  dayKey: string
  splitLabel: string
  dayLabel: string
  slots: ResolvedSlot[]
}

export type ResolveResult = {
  /** First training day. Kept so existing callers still have a single-day view. */
  preview: ResolvedDayPreview
  /** Every training day for the selected days-per-week. */
  days: ResolvedDayPreview[]
  /** Mon-start week labels, including rest days. */
  week: string[]
  profile: AthleteProfile
  splitKey: string
}

export type OnboardingPlanResult = {
  programId: string
  program: ProgramDocument
  athleteBrief: string
  usedLlmEnrichment: boolean
}