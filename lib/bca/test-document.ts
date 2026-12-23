import type { BcaDocument } from './schema'

const ranged = (value: number | null) => ({ value, min: null, max: null })

/** A body-scan readout whose numbers all agree with each other. For tests only. */
export function makeBcaDocument(overrides: Partial<BcaDocument> = {}): BcaDocument {
  return {
    device: { brand: 'InBody', model: '270' },
    scannedAt: '2026-03-10T09:00:00.000Z',
    subject: { heightCm: 180, age: 30, sex: 'M' },
    score: 80,
    composition: {
      weightKg: ranged(80),
      totalBodyWaterL: ranged(47),
      proteinKg: ranged(12.7),
      mineralKg: ranged(4.3),
      bodyFatMassKg: ranged(16),
      fatFreeMassKg: ranged(64),
      skeletalMuscleMassKg: ranged(36),
    },
    obesity: { bmi: 24.7, pbfPct: 20, visceralFatLevel: 6 },
    segmental: [],
    energy: { bmrKcal: ranged(1750), recommendedIntakeKcal: 2500 },
    phaseAngleDeg: 6.1,
    history: [],
    extraction: { confidence: 0.95, lowConfidenceFields: [] },
    ...overrides,
  }
}
