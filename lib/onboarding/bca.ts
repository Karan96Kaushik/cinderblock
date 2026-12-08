import type { BcaHints, BcaParseStatus } from './types'
import { prepareBcaUpload } from '@/lib/bca/image-prep'
import {
  hintsFromBcaDocument,
  metricsFromBcaDocument,
  type BcaScanMetrics,
} from '@/lib/bca/onboarding-hints'
import { DuplicateBcaUploadError, ingestBcaUpload, runBcaUploadPipeline } from '@/lib/supabase/body-scans'

const parseListeners = new Set<(hints: BcaHints | null, status: BcaParseStatus) => void>()
const storeListeners = new Set<() => void>()

let parseStatus: BcaParseStatus = 'idle'
let cachedHints: BcaHints | null = null
let cachedMetrics: BcaScanMetrics | null = null
let parseError: string | null = null
let parseWarning: string | null = null
let requestSeq = 0

export type BcaParseSnapshot = {
  hints: BcaHints | null
  status: BcaParseStatus
  error: string | null
  warning: string | null
  metrics: BcaScanMetrics | null
}

/** Stable reference for useSyncExternalStore — must not allocate per getSnapshot call. */
let snapshotCache: BcaParseSnapshot = {
  hints: null,
  status: 'idle',
  error: null,
  warning: null,
  metrics: null,
}

export const BCA_PARSE_SERVER_SNAPSHOT: Readonly<BcaParseSnapshot> = {
  hints: null,
  status: 'idle',
  error: null,
  warning: null,
  metrics: null,
}

function emitParse() {
  parseListeners.forEach((l) => l(cachedHints, parseStatus))
  storeListeners.forEach((l) => l())
}

export function subscribeBcaParse(listener: (hints: BcaHints | null, status: BcaParseStatus) => void) {
  parseListeners.add(listener)
  listener(cachedHints, parseStatus)
  return () => parseListeners.delete(listener)
}

export function subscribeBcaStore(onStoreChange: () => void): () => void {
  storeListeners.add(onStoreChange)
  return () => storeListeners.delete(onStoreChange)
}

function errorText(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message.trim()
  if (typeof err === 'string' && err.trim()) return err.trim()
  return fallback
}

function parseFailureMessage(error: unknown): string {
  if (typeof error === 'string' && error.trim()) return error.trim()
  if (error && typeof error === 'object') {
    try {
      return JSON.stringify(error)
    } catch {
      return 'Could not parse this scan'
    }
  }
  return 'Could not parse this scan'
}

function combine(primary: string, extra: string | null): string {
  if (!extra) return primary
  if (primary.includes(extra)) return primary
  return `${primary} — ${extra}`
}

/**
 * Parse an onboarding scan with the same pipeline as Metrics.
 * Storage and body_scans writes are best-effort: a 403 still sends the file
 * to the parse Lambda as base64, and the UI shows the real error text.
 */
export function startBcaBackgroundParse(file: File, userId: string | null): void {
  const seq = ++requestSeq
  parseStatus = 'parsing'
  cachedHints = null
  cachedMetrics = null
  parseError = null
  parseWarning = null
  emitParse()

  void (async () => {
    try {
      if (!userId) {
        throw new Error('Sign in to parse a body scan. You can skip this step.')
      }
      const prepared = await prepareBcaUpload(file)
      const { parseResult, fileSha256, storagePath, storageWarning } = await runBcaUploadPipeline(
        prepared,
        userId,
      )
      if (seq !== requestSeq) return

      if (!parseResult.ok || !('document' in parseResult) || !parseResult.document) {
        const message =
          'error' in parseResult && parseResult.error
            ? parseFailureMessage(parseResult.error)
            : 'Could not parse this scan'
        throw new Error(combine(message, storageWarning))
      }

      const document = parseResult.document
      cachedHints = hintsFromBcaDocument(document)
      cachedMetrics = metricsFromBcaDocument(document)

      let warning = storageWarning
      if (storagePath) {
        try {
          await ingestBcaUpload({
            userId,
            storagePath,
            fileSha256,
            parseResult,
          })
        } catch (err) {
          if (seq !== requestSeq) return
          const message = errorText(err, 'Could not save this scan')
          warning = warning ? `${warning}; ${message}` : message
        }
      }

      if (seq !== requestSeq) return
      parseWarning = warning
      parseStatus = 'ready'
      emitParse()
    } catch (err) {
      if (seq !== requestSeq) return
      cachedHints = null
      cachedMetrics = null
      parseWarning = null
      parseError =
        err instanceof DuplicateBcaUploadError
          ? err.message
          : errorText(err, 'Could not parse this scan')
      parseStatus = 'error'
      emitParse()
    }
  })()
}

export function skipBca(): void {
  requestSeq += 1
  parseStatus = 'skipped'
  cachedHints = null
  cachedMetrics = null
  parseError = null
  parseWarning = null
  emitParse()
}

export function getBcaParseState(): BcaParseSnapshot {
  if (
    snapshotCache.hints !== cachedHints ||
    snapshotCache.status !== parseStatus ||
    snapshotCache.error !== parseError ||
    snapshotCache.warning !== parseWarning ||
    snapshotCache.metrics !== cachedMetrics
  ) {
    snapshotCache = {
      hints: cachedHints,
      status: parseStatus,
      error: parseError,
      warning: parseWarning,
      metrics: cachedMetrics,
    }
  }
  return snapshotCache
}
