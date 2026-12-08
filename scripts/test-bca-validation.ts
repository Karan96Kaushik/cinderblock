/**
 * BCA Zod + sanity validation tests (run: npm run test:bca)
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validateBcaDocument } from '../lib/bca/validate'
import type { BcaDocument } from '../lib/bca/schema'
import { BCA_PARSE_CONTEXT, bcaParseJsonSchema } from '../lib/bca/json-schema'
import {
  formatOnboardingScanMetric,
  hintsFromBcaDocument,
  metricsFromBcaDocument,
} from '../lib/bca/onboarding-hints'
import { resolveBcaParseInput } from '../lib/bca/parse-input'
import { runOnboardingGateTests } from './test-onboarding-gate'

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

function testInbody270sSampleMapsWithoutDefaults() {
  const doc = baseDoc({
    composition: {
      ...baseDoc().composition,
      weightKg: ranged(78.2),
      skeletalMuscleMassKg: ranged(34.1),
    },
    obesity: { bmi: 24.7, pbfPct: 23.3, visceralFatLevel: null },
    subject: { heightCm: null, age: null, sex: null },
  })
  const metrics = metricsFromBcaDocument(doc)
  assert.deepEqual(metrics, { weightKg: 78.2, smmKg: 34.1, pbfPct: 23.3, bmi: 24.7 })
  assert.equal(formatOnboardingScanMetric(metrics.weightKg, 'kg'), '78.2 kg')
  assert.equal(formatOnboardingScanMetric(metrics.smmKg, 'kg'), '34.1 kg')
  assert.equal(formatOnboardingScanMetric(metrics.pbfPct, '%'), '23.3%')
  assert.equal(formatOnboardingScanMetric(metrics.bmi, 'bmi'), '24.7')

  const hints = hintsFromBcaDocument(doc)
  assert.equal(hints.weightKg, 78.2)
  assert.equal(hints.smmKg, 34.1)
  assert.equal(hints.pbfPct, 23.3)
  assert.equal(hints.bmi, 24.7)
  assert.equal(hints.age, undefined)
  assert.equal(hints.sex, undefined)
  assert.equal(hints.weakSegments, undefined)
  assert.equal(formatOnboardingScanMetric(null, 'kg'), 'not found')
}

function testPromptAndSchemaNameInbodyLabels() {
  const schema = JSON.stringify(bcaParseJsonSchema)
  for (const label of ['Weight', 'Skeletal Muscle Mass', 'SMM', 'Percent Body Fat', 'PBF', 'BMI']) {
    assert.ok(schema.includes(label), `schema missing ${label}`)
    assert.ok(BCA_PARSE_CONTEXT.includes(label), `prompt missing ${label}`)
  }
}

function testParseInputAcceptsBase64WithoutStorage() {
  const parsed = resolveBcaParseInput('user-1', {
    fileBase64: 'data:image/jpeg;base64,YWI=',
    mimeType: 'image/jpeg',
  })
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  assert.equal(parsed.source, 'base64')
  if (parsed.source !== 'base64') return
  assert.equal(parsed.base64, 'YWI=')
  assert.equal(parsed.storagePath, null)
}

function testParseInputKeepsStorageFallback() {
  const owned = resolveBcaParseInput('user-1', { storagePath: 'user-1/bca/abc.jpg' })
  assert.equal(owned.ok, true)
  if (!owned.ok) return
  assert.equal(owned.source, 'storage')

  const foreign = resolveBcaParseInput('user-1', { storagePath: 'user-2/bca/abc.jpg' })
  assert.equal(foreign.ok, false)
  if (foreign.ok) return
  assert.equal(foreign.status, 403)

  const missing = resolveBcaParseInput('user-1', {})
  assert.equal(missing.ok, false)
  if (missing.ok) return
  assert.equal(missing.status, 400)
}

function testOnboardingStubIsGone() {
  const source = readFileSync(new URL('../lib/onboarding/bca.ts', import.meta.url), 'utf8')
  assert.equal(source.includes('age: 28'), false)
  assert.equal(source.includes("name.includes('lean')"), false)
  assert.equal(source.includes('runBcaUploadPipeline'), true)
  const pipeline = readFileSync(new URL('../lib/supabase/body-scans.ts', import.meta.url), 'utf8')
  assert.equal(pipeline.includes('fileBase64'), true)
}

console.log('BCA validation tests…')
testValidComposition()
testCompositionSumFailure()
testBmiMismatch()
testZodRejectsBadConfidence()
testInbody270sSampleMapsWithoutDefaults()
testPromptAndSchemaNameInbodyLabels()
testParseInputAcceptsBase64WithoutStorage()
testParseInputKeepsStorageFallback()
testOnboardingStubIsGone()
runOnboardingGateTests()
console.log('All BCA validation tests passed.')
