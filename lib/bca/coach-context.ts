import type { BcaDocument, BodySegment, BodyScanSource } from './schema'

/** The body_scans columns the coach summary reads. */
export type CoachScanInput = {
  scanned_at: string
  source: BodyScanSource
  device_brand: string | null
  device_model: string | null
  weight_kg: number | null
  smm_kg: number | null
  bfm_kg: number | null
  pbf_pct: number | null
  visceral_fat_level: number | null
  bmr_kcal: number | null
  phase_angle_deg: number | null
  needs_review: boolean
  extraction_confidence: number | null
  data?: BcaDocument | null
}

/** How many scans the coach sees, newest first. */
export const COACH_SCAN_LIMIT = 4

/** Lean mass below this share of the device's ideal marks a segment as lagging. */
const LAGGING_LEAN_PCT = 90

const LOW_CONFIDENCE = 0.6

const SEGMENT_NAMES: Record<BodySegment, string> = {
  RA: 'right arm',
  LA: 'left arm',
  TR: 'trunk',
  RL: 'right leg',
  LL: 'left leg',
}

const DAY_MS = 24 * 60 * 60 * 1000

function dateKey(iso: string): string {
  return iso.slice(0, 10)
}

function daysBetween(fromIso: string, toIso: string): number {
  const from = Date.parse(`${dateKey(fromIso)}T00:00:00Z`)
  const to = Date.parse(`${dateKey(toIso)}T00:00:00Z`)
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0
  return Math.round((to - from) / DAY_MS)
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function isNum(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function signed(value: number): string {
  const r = round1(value)
  if (r === 0) return '0'
  return r > 0 ? `+${r}` : `${r}`
}

function device(scan: CoachScanInput): string | null {
  const name = [scan.device_brand, scan.device_model].filter((v) => v?.trim()).join(' ').trim()
  return name || null
}

function ago(days: number): string {
  if (days <= 0) return 'today'
  if (days === 1) return '1 day ago'
  return `${days} days ago`
}

function laggingSegments(doc: BcaDocument | null | undefined): string[] {
  if (!doc?.segmental?.length) return []
  return doc.segmental
    .filter((s) => isNum(s.leanPctIdeal) && s.leanPctIdeal < LAGGING_LEAN_PCT)
    .map((s) => `${SEGMENT_NAMES[s.segment]} (${round1(s.leanPctIdeal!)}% of ideal lean)`)
}

/**
 * One scan per day, newest first. A printout's history table can repeat a day the user
 * also uploaded; the upload wins because it has the full readout.
 */
export function pickCoachScans(rows: CoachScanInput[], limit = COACH_SCAN_LIMIT): CoachScanInput[] {
  const byDay = new Map<string, CoachScanInput>()
  for (const row of rows) {
    if (!row?.scanned_at) continue
    const key = dateKey(row.scanned_at)
    const held = byDay.get(key)
    if (!held || (held.source === 'printout_history' && row.source !== 'printout_history')) {
      byDay.set(key, row)
    }
  }
  return [...byDay.values()]
    .sort((a, b) => b.scanned_at.localeCompare(a.scanned_at))
    .slice(0, limit)
}

function describeScan(scan: CoachScanInput, now: string): string {
  const parts: string[] = []
  if (isNum(scan.weight_kg)) parts.push(`weight ${round1(scan.weight_kg)} kg`)
  if (isNum(scan.smm_kg)) parts.push(`skeletal muscle ${round1(scan.smm_kg)} kg`)
  if (isNum(scan.pbf_pct)) {
    parts.push(
      `body fat ${round1(scan.pbf_pct)}%${isNum(scan.bfm_kg) ? ` (${round1(scan.bfm_kg)} kg)` : ''}`,
    )
  } else if (isNum(scan.bfm_kg)) {
    parts.push(`fat mass ${round1(scan.bfm_kg)} kg`)
  }
  if (isNum(scan.visceral_fat_level)) parts.push(`visceral fat level ${round1(scan.visceral_fat_level)}`)
  if (isNum(scan.bmr_kcal)) parts.push(`BMR ${Math.round(scan.bmr_kcal)} kcal`)
  if (isNum(scan.phase_angle_deg)) parts.push(`phase angle ${round1(scan.phase_angle_deg)}°`)

  const notes: string[] = []
  const name = device(scan)
  if (name) notes.push(name)
  notes.push(ago(daysBetween(scan.scanned_at, now)))
  if (scan.source === 'printout_history') notes.push('partial row from a printout history table')
  if (scan.source === 'manual') notes.push('entered by hand')
  if (scan.needs_review) notes.push('not checked by the user')
  else if (isNum(scan.extraction_confidence) && scan.extraction_confidence < LOW_CONFIDENCE) {
    notes.push('low reading confidence')
  }

  let line = `- ${dateKey(scan.scanned_at)} (${notes.join(', ')}): ${parts.join(', ') || 'no readable values'}`
  if (scan.source !== 'printout_history') {
    const lagging = laggingSegments(scan.data)
    if (lagging.length) line += `. Lagging: ${lagging.join(', ')}`
  }
  return line
}

function describeChange(latest: CoachScanInput, earlier: CoachScanInput, label: string): string | null {
  const parts: string[] = []
  if (isNum(latest.weight_kg) && isNum(earlier.weight_kg)) {
    parts.push(`weight ${signed(latest.weight_kg - earlier.weight_kg)} kg`)
  }
  if (isNum(latest.smm_kg) && isNum(earlier.smm_kg)) {
    parts.push(`skeletal muscle ${signed(latest.smm_kg - earlier.smm_kg)} kg`)
  }
  if (isNum(latest.pbf_pct) && isNum(earlier.pbf_pct)) {
    parts.push(`body fat ${signed(latest.pbf_pct - earlier.pbf_pct)} points`)
  }
  if (isNum(latest.bfm_kg) && isNum(earlier.bfm_kg)) {
    parts.push(`fat mass ${signed(latest.bfm_kg - earlier.bfm_kg)} kg`)
  }
  if (isNum(latest.visceral_fat_level) && isNum(earlier.visceral_fat_level)) {
    parts.push(`visceral fat ${signed(latest.visceral_fat_level - earlier.visceral_fat_level)}`)
  }
  if (!parts.length) return null

  const days = daysBetween(earlier.scanned_at, latest.scanned_at)
  const a = device(latest)
  const b = device(earlier)
  const deviceNote = a && b && a.toLowerCase() !== b.toLowerCase() ? ' Different devices, so compare with care.' : ''
  return `${label} (${dateKey(earlier.scanned_at)}, ${days} days earlier): ${parts.join(', ')}.${deviceNote}`
}

/**
 * Plain-text summary of the user's body scans for the coach: the latest few readings and
 * how they changed. Worked out here so the coach never has to do the arithmetic.
 */
export function buildScanCoachContext(rows: CoachScanInput[], now: Date = new Date()): string {
  const scans = pickCoachScans(rows)
  if (!scans.length) return 'No body scans on record.'

  const today = now.toISOString()
  const total = pickCoachScans(rows, Number.MAX_SAFE_INTEGER).length
  const lines: string[] = [
    total > scans.length
      ? `${total} scans on record; the latest ${scans.length}, newest first:`
      : `${scans.length} scan${scans.length === 1 ? '' : 's'} on record, newest first:`,
    ...scans.map((scan) => describeScan(scan, today)),
  ]

  if (scans.length >= 2) {
    const latest = scans[0]
    const previous = describeChange(latest, scans[1], 'Change since the previous scan')
    if (previous) lines.push(previous)
    if (scans.length >= 3) {
      const first = describeChange(latest, scans[scans.length - 1], 'Change since the oldest scan shown')
      if (first) lines.push(first)
    }
  } else {
    lines.push('Only one scan, so there is no trend yet.')
  }

  return lines.join('\n')
}
