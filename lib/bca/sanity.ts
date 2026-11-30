import type { BcaDocument } from './schema'

export type SanityIssue = {
  field: string
  message: string
}

const COMPOSITION_SUM_TOLERANCE_KG = 0.3
const RATIO_TOLERANCE = 0.5

function num(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null
  return value
}

function rangedValue(field: { value: number | null } | undefined): number | null {
  return num(field?.value)
}

/**
 * Post-parse sanity checks for InBody-style composition readouts.
 * Failures flag fields for user review rather than rejecting the scan.
 */
export function runBcaSanityChecks(doc: BcaDocument): SanityIssue[] {
  const issues: SanityIssue[] = []
  const c = doc.composition
  const o = doc.obesity

  const weight = rangedValue(c.weightKg)
  const tbw = rangedValue(c.totalBodyWaterL)
  const protein = rangedValue(c.proteinKg)
  const mineral = rangedValue(c.mineralKg)
  const bfm = rangedValue(c.bodyFatMassKg)
  const ffm = rangedValue(c.fatFreeMassKg)
  const smm = rangedValue(c.skeletalMuscleMassKg)

  if (weight !== null && tbw !== null && protein !== null && mineral !== null && bfm !== null) {
    const sum = tbw + protein + mineral + bfm
    if (Math.abs(sum - weight) > COMPOSITION_SUM_TOLERANCE_KG) {
      issues.push({
        field: 'composition.weightKg',
        message: `TBW+protein+mineral+BFM (${sum.toFixed(2)} kg) differs from weight (${weight.toFixed(2)} kg) by more than ${COMPOSITION_SUM_TOLERANCE_KG} kg`,
      })
    }
  }

  if (weight !== null && bfm !== null && ffm !== null) {
    const expectedFfm = weight - bfm
    if (Math.abs(expectedFfm - ffm) > COMPOSITION_SUM_TOLERANCE_KG) {
      issues.push({
        field: 'composition.fatFreeMassKg',
        message: `FFM (${ffm.toFixed(2)} kg) does not match weight − BFM (${expectedFfm.toFixed(2)} kg)`,
      })
    }
  }

  if (weight !== null && bfm !== null && o.pbfPct !== null && weight > 0) {
    const expectedPbf = (bfm / weight) * 100
    if (Math.abs(expectedPbf - o.pbfPct) > RATIO_TOLERANCE) {
      issues.push({
        field: 'obesity.pbfPct',
        message: `PBF (${o.pbfPct.toFixed(1)}%) inconsistent with BFM/weight (${expectedPbf.toFixed(1)}%)`,
      })
    }
  }

  const heightCm = num(doc.subject?.heightCm ?? null)
  if (weight !== null && heightCm !== null && heightCm > 0 && o.bmi !== null) {
    const heightM = heightCm / 100
    const expectedBmi = weight / (heightM * heightM)
    if (Math.abs(expectedBmi - o.bmi) > RATIO_TOLERANCE) {
      issues.push({
        field: 'obesity.bmi',
        message: `BMI (${o.bmi.toFixed(1)}) inconsistent with weight/height² (${expectedBmi.toFixed(1)})`,
      })
    }
  }

  if (smm !== null && ffm !== null && smm > ffm + 0.01) {
    issues.push({
      field: 'composition.skeletalMuscleMassKg',
      message: `SMM (${smm.toFixed(2)} kg) exceeds FFM (${ffm.toFixed(2)} kg)`,
    })
  }

  if (doc.extraction.confidence < 0.65) {
    issues.push({
      field: 'extraction.confidence',
      message: `Model confidence (${doc.extraction.confidence.toFixed(2)}) is below review threshold`,
    })
  }

  return issues
}

export function mergeReviewFlags(
  doc: BcaDocument,
  sanityIssues: SanityIssue[],
): { needsReview: boolean; lowConfidenceFields: string[] } {
  const fields = new Set(doc.extraction.lowConfidenceFields)
  for (const issue of sanityIssues) fields.add(issue.field)
  const needsReview = doc.extraction.confidence < 0.85 || sanityIssues.length > 0 || fields.size > 0
  return { needsReview, lowConfidenceFields: [...fields] }
}