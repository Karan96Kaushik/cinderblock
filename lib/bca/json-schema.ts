/**
 * JSON Schema for Gemini structured output (draft-07, non-strict).
 * Mirrors lib/bca/schema.ts for multimodal BCA parsing.
 */
export const bcaParseJsonSchema: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  properties: {
    device: {
      type: 'object',
      additionalProperties: false,
      properties: {
        brand: { type: ['string', 'null'] },
        model: { type: ['string', 'null'] },
      },
      required: ['brand', 'model'],
    },
    scannedAt: { type: 'string', description: 'ISO-8601 datetime from the printout when visible' },
    subject: {
      type: ['object', 'null'],
      additionalProperties: false,
      properties: {
        externalId: { type: ['string', 'null'] },
        heightCm: { type: ['number', 'null'] },
        age: { type: ['number', 'null'] },
        sex: { type: ['string', 'null'], enum: ['M', 'F', 'Other', null] },
      },
    },
    score: { type: ['number', 'null'] },
    composition: {
      type: 'object',
      additionalProperties: false,
      properties: {
        totalBodyWaterL: ranged(),
        proteinKg: ranged(),
        mineralKg: ranged(),
        bodyFatMassKg: ranged(),
        weightKg: ranged(
          'Measured body weight in kilograms. InBody 270S label: Weight. Use the measured value, not the normal range.',
        ),
        fatFreeMassKg: ranged(),
        skeletalMuscleMassKg: ranged(
          'Skeletal muscle mass in kilograms. InBody 270S labels: Skeletal Muscle Mass or SMM. Use the measured value, not the normal range.',
        ),
      },
      required: [
        'totalBodyWaterL',
        'proteinKg',
        'mineralKg',
        'bodyFatMassKg',
        'weightKg',
        'fatFreeMassKg',
        'skeletalMuscleMassKg',
      ],
    },
    obesity: {
      type: 'object',
      additionalProperties: false,
      properties: {
        bmi: {
          type: ['number', 'null'],
          description: 'Body mass index. InBody 270S label: BMI. Null when the label is missing or unreadable.',
        },
        pbfPct: {
          type: ['number', 'null'],
          description:
            'Percent body fat. InBody 270S labels: Percent Body Fat or PBF. Null when the label is missing or unreadable.',
        },
        visceralFatLevel: { type: ['number', 'null'] },
        waistHipRatio: ranged(),
      },
      required: ['bmi', 'pbfPct', 'visceralFatLevel'],
    },
    segmental: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          segment: { type: 'string', enum: ['RA', 'LA', 'TR', 'RL', 'LL'] },
          leanKg: { type: ['number', 'null'] },
          leanPctIdeal: { type: ['number', 'null'] },
          fatKg: { type: ['number', 'null'] },
          fatPctIdeal: { type: ['number', 'null'] },
        },
        required: ['segment', 'leanKg', 'leanPctIdeal', 'fatKg', 'fatPctIdeal'],
      },
    },
    control: {
      type: ['object', 'null'],
      additionalProperties: false,
      properties: {
        targetWeightKg: { type: ['number', 'null'] },
        weightKg: { type: ['number', 'null'] },
        fatKg: { type: ['number', 'null'] },
        muscleKg: { type: ['number', 'null'] },
      },
    },
    energy: {
      type: ['object', 'null'],
      additionalProperties: false,
      properties: {
        bmrKcal: ranged(),
        recommendedIntakeKcal: { type: ['number', 'null'] },
      },
    },
    smi: { type: ['number', 'null'] },
    phaseAngleDeg: { type: ['number', 'null'] },
    phaseAngleFreqKHz: { type: ['number', 'null'] },
    history: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          date: { type: 'string' },
          weightKg: { type: ['number', 'null'] },
          smmKg: { type: ['number', 'null'] },
          pbfPct: { type: ['number', 'null'] },
          phaseAngleDeg: { type: ['number', 'null'] },
        },
        required: ['date', 'weightKg', 'smmKg', 'pbfPct'],
      },
    },
    extraction: {
      type: 'object',
      additionalProperties: false,
      properties: {
        confidence: { type: 'number' },
        lowConfidenceFields: { type: 'array', items: { type: 'string' } },
        notes: { type: ['string', 'null'] },
      },
      required: ['confidence', 'lowConfidenceFields'],
    },
  },
  required: ['device', 'scannedAt', 'composition', 'obesity', 'segmental', 'extraction'],
}

function ranged(description?: string): Record<string, unknown> {
  return {
    ...(description ? { description } : {}),
    type: 'object',
    additionalProperties: false,
    properties: {
      value: { type: ['number', 'null'] },
      min: { type: ['number', 'null'] },
      max: { type: ['number', 'null'] },
    },
    required: ['value', 'min', 'max'],
  }
}

export const BCA_PARSE_CONTEXT = `You extract structured body-composition data from BCA device printouts (InBody 270S, Tanita, etc.).
- Read digits carefully; use null for missing fields. Never invent, estimate, or copy a number from a different label.
- scannedAt must be ISO-8601 with timezone when a date/time is visible on the printout.
- For ranged values, min/max are reference range endpoints when shown; otherwise null. value is the measured number only.
- InBody 270S label variants (measured value, not the reference range):
  - "Weight" → composition.weightKg.value in kilograms
  - "Skeletal Muscle Mass" or "SMM" → composition.skeletalMuscleMassKg.value in kilograms
  - "Percent Body Fat" or "PBF" → obesity.pbfPct as a percent
  - "BMI" → obesity.bmi
- If Weight, Skeletal Muscle Mass/SMM, Percent Body Fat/PBF, or BMI is missing or unreadable, set that field to null.
- segmental: include RA, LA, TR, RL, LL when data exists.
- history: extract prior scan rows printed on the report (date as YYYY-MM-DD).
- extraction.confidence is 0–1; list dot-path field names you are unsure about in lowConfidenceFields.
- Return only JSON matching the schema.`