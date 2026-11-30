/**
 * BCA Zod + sanity validation tests (run: npm run test:bca)
 */
import assert from 'node:assert/strict'
import { validateBcaDocument } from '../lib/bca/validate'
import type { BcaDocument } from '../lib/bca/schema'

const ranged = (value: number) => ({ value, min: null, max: null })

function baseDoc(overrides?: Partial<BcaDocument>): BcaDocument {
  return {
    device: { brand: 'InBody', model: '270S' },
    scannedAt: '2026-11-20T08:12:00+05:30',
    subject: { heightCm: 176, age: 22, sex: 'M' },
    score: 81,
    composition: {
      totalBodyWaterL: ranged(44.4),
      proteinKg: ranged(12.1),
      mineralKg: ranged(4.12),
      bodyFatMassKg: ranged(12.1),
      weightKg: ranged(72.7),
      fatFreeMassKg: ranged(60.6),
      skeletalMuscleMassKg: ranged(34.5),
    },
    obesity: { bmi: 23.5, pbfPct: 16.6, visceralFatLevel: 5 },
    segmental: [],
    extraction: { confidence: 0.92, lowConfidenceFields: [], notes: null },
    history: [],
    ...overrides,
  }
}

function testValidComposition() {
  const result = validateBcaDocument(baseDoc())
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.sanityIssues.length, 0)
  assert.equal(result.needsReview, false)
}

function testCompositionSumFailure() {
  const doc = baseDoc({
    composition: {
      ...baseDoc().composition,
      weightKg: ranged(80),
    },
  })
  const result = validateBcaDocument(doc)
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.ok(result.sanityIssues.some((i) => i.field === 'composition.weightKg'))
  assert.equal(result.needsReview, true)
}

function testBmiMismatch() {
  const doc = baseDoc({
    obesity: { bmi: 30, pbfPct: 16.6, visceralFatLevel: 5 },
  })
  const result = validateBcaDocument(doc)
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.ok(result.sanityIssues.some((i) => i.field === 'obesity.bmi'))
}

function testZodRejectsBadConfidence() {
  const doc = baseDoc({
    extraction: { confidence: 1.5, lowConfidenceFields: [] },
  })
  const result = validateBcaDocument(doc)
  assert.equal(result.ok, false)
}

console.log('BCA validation tests…')
testValidComposition()
testCompositionSumFailure()
testBmiMismatch()
testZodRejectsBadConfidence()
console.log('All BCA validation tests passed.')