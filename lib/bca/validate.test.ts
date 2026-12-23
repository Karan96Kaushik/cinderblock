import { describe, expect, it } from 'vitest'
import { buildPrintoutHistoryRows } from './history'
import { hintsFromBcaDocument } from './onboarding-hints'
import { promoteBcaHotFields } from './promote'
import { makeBcaDocument } from './test-document'
import { validateBcaDocument } from './validate'

const base = makeBcaDocument()
const ranged = (value: number | null) => ({ value, min: null, max: null })
const withComposition = (patch: Partial<typeof base.composition>) =>
  makeBcaDocument({ composition: { ...base.composition, ...patch } })

function flagged(raw: unknown) {
  const result = validateBcaDocument(raw)
  if (!result.ok) throw new Error(result.zodError)
  return result.sanityIssues.map((issue) => issue.field)
}

describe('checking a parsed scan', () => {
  it('accepts a consistent scan without asking for review', () => {
    expect(validateBcaDocument(base)).toMatchObject({
      ok: true,
      needsReview: false,
      lowConfidenceFields: [],
      sanityIssues: [],
    })
  })

  it.each([
    ['parts that do not add up to the weight', withComposition({ proteinKg: ranged(14) }), 'composition.weightKg'],
    ['fat-free mass that is not weight minus fat', withComposition({ fatFreeMassKg: ranged(60) }), 'composition.fatFreeMassKg'],
    ['more muscle than fat-free mass', withComposition({ skeletalMuscleMassKg: ranged(65) }), 'composition.skeletalMuscleMassKg'],
    ['a body-fat % that does not match', makeBcaDocument({ obesity: { ...base.obesity, pbfPct: 25 } }), 'obesity.pbfPct'],
    ['a BMI that does not match the height', makeBcaDocument({ obesity: { ...base.obesity, bmi: 30 } }), 'obesity.bmi'],
    ['a very unsure read', makeBcaDocument({ extraction: { confidence: 0.6, lowConfidenceFields: [] } }), 'extraction.confidence'],
  ])('flags %s', (_name, doc, field) => {
    expect(flagged(doc)).toEqual([field])
    expect(validateBcaDocument(doc)).toMatchObject({ needsReview: true, lowConfidenceFields: [field] })
  })

  it('allows for rounding on the printout', () => {
    expect(flagged(withComposition({ proteinKg: ranged(12.9) }))).toEqual([])
  })

  it('does not flag values it could not read', () => {
    expect(
      flagged(
        makeBcaDocument({
          composition: {
            weightKg: ranged(80),
            totalBodyWaterL: ranged(null),
            proteinKg: ranged(null),
            mineralKg: ranged(null),
            bodyFatMassKg: ranged(null),
            fatFreeMassKg: ranged(null),
            skeletalMuscleMassKg: ranged(null),
          },
          obesity: { bmi: null, pbfPct: null, visceralFatLevel: null },
          subject: null,
        }),
      ),
    ).toEqual([])
  })

  it('asks for review when the model itself was unsure of a field', () => {
    const doc = makeBcaDocument({ extraction: { confidence: 0.95, lowConfidenceFields: ['smi'] } })
    expect(validateBcaDocument(doc)).toMatchObject({ needsReview: true, lowConfidenceFields: ['smi'] })
  })

  it('rejects data that is not a scan', () => {
    expect(validateBcaDocument(null).ok).toBe(false)
    expect(validateBcaDocument({ ...base, composition: undefined }).ok).toBe(false)
    expect(validateBcaDocument({ ...base, extraction: { confidence: 2, lowConfidenceFields: [] } }).ok).toBe(false)
  })
})

describe('using a scan', () => {
  it('copies the charted numbers to their columns, with null for missing ones', () => {
    expect(promoteBcaHotFields(base)).toMatchObject({
      weight_kg: 80, smm_kg: 36, bfm_kg: 16, pbf_pct: 20, ffm_kg: 64, tbw_l: 47, bmr_kcal: 1750, score: 80,
    })
    expect(
      promoteBcaHotFields(makeBcaDocument({ energy: null, score: undefined, phaseAngleDeg: undefined })),
    ).toMatchObject({ bmr_kcal: null, score: null, phase_angle_deg: null })
  })

  it('gives onboarding only what the scan contained', () => {
    expect(hintsFromBcaDocument(base)).toEqual({
      weightKg: 80, smmKg: 36, pbfPct: 20, bmi: 24.7, age: 30, heightCm: 180, sex: 'male', visceralFatLevel: 6,
    })
    const sparse = makeBcaDocument({
      composition: { ...base.composition, skeletalMuscleMassKg: ranged(null) },
      obesity: { bmi: null, pbfPct: null, visceralFatLevel: null },
      subject: null,
    })
    expect(hintsFromBcaDocument(sparse)).toEqual({ weightKg: 80 })
  })
})

describe('earlier scans listed on a printout', () => {
  const point = (date: string, weightKg: number | null) => ({ date, weightKg, smmKg: 35, pbfPct: 21 })
  const scan = (weight_kg: number | null, source = 'upload') => ({
    id: 's', scanned_at: '2026-01-05T08:00:00.000Z', source, weight_kg,
  })
  const doc = makeBcaDocument({ history: [point('2026-01-05', 82), point('2026-02-05', 81)] })
  const dates = (existing: ReturnType<typeof scan>[]) =>
    buildPrintoutHistoryRows(doc, existing).map((row) => row.scanned_at.slice(0, 10))

  it('adds each one with its own numbers and marks it as a partial read', () => {
    const [first] = buildPrintoutHistoryRows(doc, [])
    expect(first!.hot).toMatchObject({ weight_kg: 82, smm_kg: 35, pbf_pct: 21 })
    expect(first!.data.extraction.confidence).toBeLessThanOrEqual(0.5)
    expect(first!.data.history).toEqual([])
  })

  it('skips a day that already has the same scan', () => {
    expect(dates([scan(82.05)])).toEqual(['2026-02-05'])
    expect(dates([scan(null)])).toEqual(['2026-02-05'])
  })

  it('keeps a different weigh-in from the same day', () => {
    expect(dates([scan(85)])).toEqual(['2026-01-05', '2026-02-05'])
  })

  it('ignores rows without a date', () => {
    expect(buildPrintoutHistoryRows(makeBcaDocument({ history: [point(' ', 80)] }), [])).toEqual([])
  })
})
