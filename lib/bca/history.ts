import type { BcaDocument, BcaHistoryPoint } from './schema'
import { promoteBcaHotFields } from './promote'

export type ExistingScanForDedupe = {
  id: string
  scanned_at: string
  source: string
  weight_kg: number | null
}

const WEIGHT_DEDUPE_TOLERANCE_KG = 0.1

function dateKey(iso: string): string {
  return iso.slice(0, 10)
}

/**
 * Build partial printout_history rows from embedded history table on the report.
 * Skips rows that match an existing upload/manual scan on (user, date, weight).
 */
export function buildPrintoutHistoryRows(
  doc: BcaDocument,
  existing: ExistingScanForDedupe[],
): Array<{
  source: 'printout_history'
  scanned_at: string
  data: BcaDocument
  hot: ReturnType<typeof promoteBcaHotFields>
}> {
  const history: BcaHistoryPoint[] = doc.history ?? []
  const uploadsByDate = new Map<string, ExistingScanForDedupe[]>()
  for (const scan of existing) {
    if (scan.source === 'printout_history') continue
    const key = dateKey(scan.scanned_at)
    const list = uploadsByDate.get(key) ?? []
    list.push(scan)
    uploadsByDate.set(key, list)
  }

  const rows: Array<{
    source: 'printout_history'
    scanned_at: string
    data: BcaDocument
    hot: ReturnType<typeof promoteBcaHotFields>
  }> = []

  for (const point of history) {
    if (!point.date?.trim()) continue
    const weight = point.weightKg
    const sameDay = uploadsByDate.get(point.date) ?? []
    const duplicate = sameDay.some((scan) => {
      if (weight === null || scan.weight_kg === null) return true
      return Math.abs(scan.weight_kg - weight) <= WEIGHT_DEDUPE_TOLERANCE_KG
    })
    if (duplicate) continue

    const partialDoc: BcaDocument = {
      ...doc,
      scannedAt: `${point.date}T12:00:00.000Z`,
      composition: {
        ...doc.composition,
        weightKg: { value: weight, min: null, max: null },
        skeletalMuscleMassKg: {
          ...doc.composition.skeletalMuscleMassKg,
          value: point.smmKg,
        },
      },
      obesity: { ...doc.obesity, pbfPct: point.pbfPct },
      phaseAngleDeg: point.phaseAngleDeg ?? doc.phaseAngleDeg,
      history: [],
      extraction: {
        confidence: Math.min(doc.extraction.confidence, 0.5),
        lowConfidenceFields: ['history'],
        notes: 'Partial row from printout history table',
      },
    }

    rows.push({
      source: 'printout_history',
      scanned_at: partialDoc.scannedAt,
      data: partialDoc,
      hot: promoteBcaHotFields(partialDoc),
    })
  }

  return rows
}