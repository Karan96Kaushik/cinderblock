import type { BcaDocument } from './schema'

/** Map parsed BCA document to promoted DB columns for charts. */
export function promoteBcaHotFields(doc: BcaDocument) {
  const weight = doc.composition.weightKg.value
  const smm = doc.composition.skeletalMuscleMassKg.value
  const bfm = doc.composition.bodyFatMassKg.value
  const ffm = doc.composition.fatFreeMassKg.value
  const tbw = doc.composition.totalBodyWaterL.value
  const pbf = doc.obesity.pbfPct
  const bmr = doc.energy?.bmrKcal?.value ?? null
  const visceral = doc.obesity.visceralFatLevel
  const phase = doc.phaseAngleDeg ?? null
  const score = doc.score ?? null

  return {
    device_brand: doc.device.brand,
    device_model: doc.device.model,
    scanned_at: doc.scannedAt,
    weight_kg: weight,
    smm_kg: smm,
    bfm_kg: bfm,
    pbf_pct: pbf,
    ffm_kg: ffm,
    tbw_l: tbw,
    bmr_kcal: bmr,
    visceral_fat_level: visceral,
    phase_angle_deg: phase,
    score,
    extraction_confidence: doc.extraction.confidence,
  }
}