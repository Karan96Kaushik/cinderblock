import { isSupabaseConfigured, supabase } from '@/utils/supabase'
import type { BcaDocument } from '@/lib/bca/schema'
import { promoteBcaHotFields } from '@/lib/bca/promote'
import { buildPrintoutHistoryRows, type ExistingScanForDedupe } from '@/lib/bca/history'
import { buildScanCoachContext, type CoachScanInput } from '@/lib/bca/coach-context'
import { BCA_STORAGE_BUCKET, bcaStoragePath, blobToBase64, sha256Hex } from '@/lib/bca/file-hash'
import type { PreparedBcaFile } from '@/lib/bca/image-prep'
import { parseBcaUpload, type ParseBcaResponse } from '@/lib/amplify/ai-functions'
import { readBodyMetrics, saveBodyMetrics } from '@/lib/sync/storage'
import type { MetricEntry } from '@/components/metrics/metrics-tracker'

export type BodyScanRow = {
  id: string
  user_id: string
  device_brand: string | null
  device_model: string | null
  scanned_at: string
  source: 'upload' | 'printout_history' | 'manual'
  raw_file_path: string | null
  file_sha256: string | null
  extraction_confidence: number | null
  needs_review: boolean
  reviewed_at: string | null
  weight_kg: number | null
  smm_kg: number | null
  bfm_kg: number | null
  pbf_pct: number | null
  ffm_kg: number | null
  tbw_l: number | null
  bmr_kcal: number | null
  visceral_fat_level: number | null
  phase_angle_deg: number | null
  score: number | null
  data: BcaDocument
  created_at: string
  updated_at: string
}

export class DuplicateBcaUploadError extends Error {
  readonly existingScanId: string
  constructor(existingScanId: string) {
    super('This file was already uploaded.')
    this.name = 'DuplicateBcaUploadError'
    this.existingScanId = existingScanId
  }
}

export async function listBodyScans(userId: string): Promise<BodyScanRow[]> {
  const { data, error } = await supabase
    .from('body_scans')
    .select('*')
    .eq('user_id', userId)
    .order('scanned_at', { ascending: false })

  if (error) throw new Error(error.message)
  return (data ?? []) as BodyScanRow[]
}

const COACH_SCAN_COLUMNS =
  'scanned_at, source, device_brand, device_model, weight_kg, smm_kg, bfm_kg, pbf_pct, visceral_fat_level, bmr_kcal, phase_angle_deg, needs_review, extraction_confidence, data'

/**
 * The user's body scans as plain text for the coach. Null when they could not be read
 * (offline, signed out, table missing), so the coach is told nothing rather than "no scans".
 */
export async function loadScanCoachContext(userId: string | null): Promise<string | null> {
  if (!userId || !isSupabaseConfigured()) return null
  try {
    const { data, error } = await supabase
      .from('body_scans')
      .select(COACH_SCAN_COLUMNS)
      .eq('user_id', userId)
      .order('scanned_at', { ascending: false })
      .limit(30)
    if (error) return null
    return buildScanCoachContext((data ?? []) as unknown as CoachScanInput[])
  } catch {
    return null
  }
}

export async function findScanBySha256(
  userId: string,
  fileSha256: string,
): Promise<BodyScanRow | null> {
  const { data, error } = await supabase
    .from('body_scans')
    .select('*')
    .eq('user_id', userId)
    .eq('file_sha256', fileSha256)
    .maybeSingle()

  if (error) throw new Error(error.message)
  return (data as BodyScanRow | null) ?? null
}

export async function uploadBcaBlob(
  userId: string,
  prepared: PreparedBcaFile,
  fileSha256: string,
): Promise<string> {
  const ext = prepared.mimeType === 'application/pdf' ? 'pdf' : 'jpg'
  const path = bcaStoragePath(userId, fileSha256.slice(0, 16), ext)

  const { error } = await supabase.storage.from(BCA_STORAGE_BUCKET).upload(path, prepared.blob, {
    contentType: prepared.mimeType,
    upsert: false,
  })
  if (error) throw new Error(error.message)
  return path
}

function syncBodyMetricsFromBca(doc: BcaDocument) {
  const date = doc.scannedAt.slice(0, 10)
  const weight = doc.composition.weightKg.value
  const bodyFat = doc.obesity.pbfPct
  const entries = readBodyMetrics()
  const next: MetricEntry = {
    date,
    weight: weight != null ? String(weight) : undefined,
    bodyFat: bodyFat != null ? String(bodyFat) : undefined,
    notes: 'From BCA upload',
  }
  const without = entries.filter((e) => e.date !== date)
  saveBodyMetrics([next, ...without], null)
}

export async function ingestBcaUpload(args: {
  userId: string
  storagePath: string | null
  fileSha256: string
  parseResult: ParseBcaResponse
  reviewedDocument?: BcaDocument
  markReviewed?: boolean
}): Promise<{ scan: BodyScanRow; historyInserted: number }> {
  const existing = await findScanBySha256(args.userId, args.fileSha256)
  if (existing) throw new DuplicateBcaUploadError(existing.id)

  if (!args.parseResult.ok || !('document' in args.parseResult) || !args.parseResult.document) {
    const message =
      'error' in args.parseResult && args.parseResult.error
        ? args.parseResult.error
        : 'BCA parse failed'
    throw new Error(message)
  }

  const document = args.reviewedDocument ?? args.parseResult.document
  const needsReview = args.markReviewed ? false : args.parseResult.needsReview
  const reviewedAt = args.markReviewed ? new Date().toISOString() : null
  const hot = promoteBcaHotFields(document)

  const { data: scan, error } = await supabase
    .from('body_scans')
    .insert({
      user_id: args.userId,
      source: 'upload',
      raw_file_path: args.storagePath,
      file_sha256: args.fileSha256,
      needs_review: needsReview,
      reviewed_at: reviewedAt,
      data: document,
      ...hot,
    })
    .select('*')
    .single()

  if (error) throw new Error(error.message)

  const segments = document.segmental ?? []
  if (segments.length > 0) {
    const { error: segError } = await supabase.from('body_scan_segments').insert(
      segments.map((s) => ({
        scan_id: scan.id,
        segment: s.segment,
        lean_kg: s.leanKg,
        lean_pct_ideal: s.leanPctIdeal,
        fat_kg: s.fatKg,
        fat_pct_ideal: s.fatPctIdeal,
      })),
    )
    if (segError) throw new Error(segError.message)
  }

  const prior = (await listBodyScans(args.userId)).map(
    (row): ExistingScanForDedupe => ({
      id: row.id,
      scanned_at: row.scanned_at,
      source: row.source,
      weight_kg: row.weight_kg,
    }),
  )

  const historyRows = buildPrintoutHistoryRows(document, prior)
  let historyInserted = 0
  for (const row of historyRows) {
    const { error: histError } = await supabase.from('body_scans').insert({
      user_id: args.userId,
      source: row.source,
      needs_review: true,
      data: row.data,
      ...row.hot,
      raw_file_path: null,
      file_sha256: null,
    })
    if (!histError) historyInserted += 1
  }

  syncBodyMetricsFromBca(document)
  return { scan: scan as BodyScanRow, historyInserted }
}

export async function runBcaUploadPipeline(prepared: PreparedBcaFile, userId: string) {
  const fileSha256 = await sha256Hex(prepared.blob)
  let storageWarning: string | null = null

  try {
    const dup = await findScanBySha256(userId, fileSha256)
    if (dup) throw new DuplicateBcaUploadError(dup.id)
  } catch (err) {
    if (err instanceof DuplicateBcaUploadError) throw err
    const message = err instanceof Error ? err.message : 'Could not read body scans'
    storageWarning = message
  }

  let storagePath: string | null = null
  try {
    storagePath = await uploadBcaBlob(userId, prepared, fileSha256)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not upload body scan'
    storageWarning = storageWarning ? `${storageWarning}; ${message}` : message
  }

  const fileBase64 = await blobToBase64(prepared.blob)
  const parseResult = await parseBcaUpload({
    storagePath,
    mimeType: prepared.mimeType,
    fileSha256,
    fileBase64,
  })

  return { parseResult, fileSha256, storagePath, storageWarning }
}

export async function updateBodyScanDocument(
  scanId: string,
  userId: string,
  document: BcaDocument,
  markReviewed: boolean,
): Promise<BodyScanRow> {
  const hot = promoteBcaHotFields(document)
  const { data, error } = await supabase
    .from('body_scans')
    .update({
      data: document,
      ...hot,
      needs_review: !markReviewed,
      reviewed_at: markReviewed ? new Date().toISOString() : null,
    })
    .eq('id', scanId)
    .eq('user_id', userId)
    .select('*')
    .single()

  if (error) throw new Error(error.message)
  syncBodyMetricsFromBca(document)
  return data as BodyScanRow
}