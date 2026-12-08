import type { BcaHints } from '../onboarding/types'
import type { BcaDocument } from './schema'

export type BcaScanMetrics = {
  weightKg: number | null
  smmKg: number | null
  pbfPct: number | null
  bmi: number | null
}

export function metricsFromBcaDocument(doc: BcaDocument): BcaScanMetrics {
  return {
    weightKg: doc.composition.weightKg.value,
    smmKg: doc.composition.skeletalMuscleMassKg.value,
    pbfPct: doc.obesity.pbfPct,
    bmi: doc.obesity.bmi,
  }
}

/** Copy only values the parser actually returned. Missing numbers stay unset — never defaulted. */
export function hintsFromBcaDocument(doc: BcaDocument): BcaHints {
  const metrics = metricsFromBcaDocument(doc)
  const hints: BcaHints = {}
  if (metrics.weightKg != null) hints.weightKg = metrics.weightKg
  if (metrics.smmKg != null) hints.smmKg = metrics.smmKg
  if (metrics.pbfPct != null) hints.pbfPct = metrics.pbfPct
  if (metrics.bmi != null) hints.bmi = metrics.bmi

  const age = doc.subject?.age
  if (typeof age === 'number') hints.age = age
  const heightCm = doc.subject?.heightCm
  if (typeof heightCm === 'number') hints.heightCm = heightCm
  const sex = doc.subject?.sex
  if (sex === 'M') hints.sex = 'male'
  else if (sex === 'F') hints.sex = 'female'
  else if (sex === 'Other') hints.sex = 'other'
  if (doc.obesity.visceralFatLevel != null) hints.visceralFatLevel = doc.obesity.visceralFatLevel
  return hints
}

export function formatOnboardingScanMetric(value: number | null, unit: 'kg' | '%' | 'bmi'): string {
  if (value == null || !Number.isFinite(value)) return 'not found'
  if (unit === '%') return `${value}%`
  if (unit === 'kg') return `${value} kg`
  return String(value)
}
