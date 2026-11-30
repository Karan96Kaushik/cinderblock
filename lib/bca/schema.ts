import { z } from 'zod'

export const BODY_SEGMENTS = ['RA', 'LA', 'TR', 'RL', 'LL'] as const
export type BodySegment = (typeof BODY_SEGMENTS)[number]

export const bodyScanSourceSchema = z.enum(['upload', 'printout_history', 'manual'])
export type BodyScanSource = z.infer<typeof bodyScanSourceSchema>

const rangedValueSchema = z.object({
  value: z.number().nullable(),
  min: z.number().nullable(),
  max: z.number().nullable(),
})

export const bcaExtractionSchema = z.object({
  confidence: z.number().min(0).max(1),
  lowConfidenceFields: z.array(z.string()),
  notes: z.string().optional().nullable(),
})

export const bcaDeviceSchema = z.object({
  brand: z.string().nullable(),
  model: z.string().nullable(),
})

export const bcaSubjectSchema = z.object({
  externalId: z.string().nullable().optional(),
  heightCm: z.number().nullable().optional(),
  age: z.number().nullable().optional(),
  sex: z.enum(['M', 'F', 'Other']).nullable().optional(),
})

export const bcaCompositionSchema = z.object({
  totalBodyWaterL: rangedValueSchema,
  proteinKg: rangedValueSchema,
  mineralKg: rangedValueSchema,
  bodyFatMassKg: rangedValueSchema,
  weightKg: rangedValueSchema,
  fatFreeMassKg: rangedValueSchema,
  skeletalMuscleMassKg: rangedValueSchema,
})

export const bcaObesitySchema = z.object({
  bmi: z.number().nullable(),
  pbfPct: z.number().nullable(),
  visceralFatLevel: z.number().nullable(),
  waistHipRatio: rangedValueSchema.optional().nullable(),
})

export const bcaSegmentSchema = z.object({
  segment: z.enum(BODY_SEGMENTS),
  leanKg: z.number().nullable(),
  leanPctIdeal: z.number().nullable(),
  fatKg: z.number().nullable(),
  fatPctIdeal: z.number().nullable(),
})

export const bcaControlSchema = z.object({
  targetWeightKg: z.number().nullable(),
  weightKg: z.number().nullable(),
  fatKg: z.number().nullable(),
  muscleKg: z.number().nullable(),
})

export const bcaEnergySchema = z.object({
  bmrKcal: rangedValueSchema.optional().nullable(),
  recommendedIntakeKcal: z.number().nullable().optional(),
})

export const bcaHistoryPointSchema = z.object({
  date: z.string(),
  weightKg: z.number().nullable(),
  smmKg: z.number().nullable(),
  pbfPct: z.number().nullable(),
  phaseAngleDeg: z.number().nullable().optional(),
})

export type BcaHistoryPoint = z.infer<typeof bcaHistoryPointSchema>

/** Structured body-composition readout from a BCA device printout or upload. */
export const bcaDocumentSchema = z.object({
  device: bcaDeviceSchema,
  scannedAt: z.string(),
  subject: bcaSubjectSchema.optional().nullable(),
  score: z.number().nullable().optional(),
  composition: bcaCompositionSchema,
  obesity: bcaObesitySchema,
  segmental: z.array(bcaSegmentSchema),
  control: bcaControlSchema.optional().nullable(),
  energy: bcaEnergySchema.optional().nullable(),
  smi: z.number().nullable().optional(),
  phaseAngleDeg: z.number().nullable().optional(),
  phaseAngleFreqKHz: z.number().nullable().optional(),
  history: z.array(bcaHistoryPointSchema).optional().default([]),
  extraction: bcaExtractionSchema,
})

export type BcaRangedValue = z.infer<typeof rangedValueSchema>
export type BcaDocument = z.infer<typeof bcaDocumentSchema>
export type BcaExtraction = z.infer<typeof bcaExtractionSchema>