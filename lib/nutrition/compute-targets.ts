import type { BodyScanSummary, NutritionTargets } from './types'

const ACTIVITY_BY_DAYS: Record<number, number> = {
  0: 1.2,
  1: 1.2,
  2: 1.375,
  3: 1.55,
  4: 1.55,
  5: 1.725,
  6: 1.725,
  7: 1.9,
}

export type TargetInput = {
  /** Training days per week (from program schedule or default). */
  trainingDaysPerWeek?: number
  bodyweightKg: number
  scan?: BodyScanSummary | null
  proteinGPerKg?: number
  /** Daily deficit when fat loss is the goal. */
  deficitKcal?: number
}

export function activityFactor(trainingDaysPerWeek: number): number {
  const clamped = Math.max(0, Math.min(7, Math.round(trainingDaysPerWeek)))
  return ACTIVITY_BY_DAYS[clamped] ?? 1.55
}

/**
 * TDEE from latest BCA BMR × activity, minus deficit; protein anchored on bodyweight (g/kg).
 * Cross-checks against InBody recommended intake when present.
 */
export function computeNutritionTargets(input: TargetInput): NutritionTargets {
  const proteinGPerKg = input.proteinGPerKg ?? 1.8
  const deficitKcal = input.deficitKcal ?? 500
  const activity = activityFactor(input.trainingDaysPerWeek ?? 3)

  const bmr =
    input.scan?.bmr_kcal && input.scan.bmr_kcal > 0
      ? input.scan.bmr_kcal
      : estimateBmrMifflin(input.bodyweightKg)

  let tdee = bmr * activity

  if (input.scan?.recommended_intake_kcal && input.scan.recommended_intake_kcal > 0) {
    const recommended = input.scan.recommended_intake_kcal
    if (Math.abs(recommended - tdee) / tdee > 0.15) {
      tdee = (tdee + recommended) / 2
    }
  }

  const fatControl = input.scan?.fat_control_kg
  const effectiveDeficit =
    fatControl != null && fatControl < 0
      ? Math.min(750, Math.max(250, Math.round(Math.abs(fatControl) * 110)))
      : deficitKcal

  const kcalTarget = Math.max(1200, Math.round(tdee - effectiveDeficit))
  const proteinTarget = Math.round(input.bodyweightKg * proteinGPerKg)

  const remainingKcal = Math.max(0, kcalTarget - proteinTarget * 4)
  const carbsG = Math.round((remainingKcal * 0.55) / 4)
  const fatG = Math.round((remainingKcal * 0.45) / 9)

  return {
    kcal_target: kcalTarget,
    protein_g_target: proteinTarget,
    carbs_g_target: carbsG,
    fat_g_target: fatG,
    activity_factor: activity,
    deficit_kcal: effectiveDeficit,
    protein_g_per_kg: proteinGPerKg,
    source_scan_id: input.scan?.id ?? null,
    notes: input.scan?.bmr_kcal
      ? 'Derived from latest body scan BMR × activity factor.'
      : 'Using estimated BMR until a body scan is uploaded.',
  }
}

function estimateBmrMifflin(weightKg: number): number {
  return Math.round(10 * weightKg + 6.25 * 170 - 5 * 30 + 5)
}