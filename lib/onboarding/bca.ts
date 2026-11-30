import type { BcaHints, BcaParseStatus } from './types'

const parseListeners = new Set<(hints: BcaHints | null, status: BcaParseStatus) => void>()
const storeListeners = new Set<() => void>()

let parseStatus: BcaParseStatus = 'idle'
let cachedHints: BcaHints | null = null

/** Stable reference for useSyncExternalStore — must not allocate per getSnapshot call. */
let snapshotCache: { hints: BcaHints | null; status: BcaParseStatus } = {
  hints: null,
  status: 'idle',
}

export const BCA_PARSE_SERVER_SNAPSHOT: Readonly<typeof snapshotCache> = {
  hints: null,
  status: 'idle',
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

/**
 * Background BCA parse stub: simulates latency until F1 Lambda is wired.
 * JPEG/PNG chosen in UI; production uploads to Storage and calls ai-parse-bca.
 */
export function startBcaBackgroundParse(file: File): void {
  parseStatus = 'parsing'
  cachedHints = null
  emitParse()

  const reader = new FileReader()
  reader.onload = () => {
    window.setTimeout(() => {
      const name = file.name.toLowerCase()
      const demo: BcaHints = {
        age: 28,
        sex: 'male',
        heightCm: 176,
        pbfPct: name.includes('lean') ? 14 : 19,
        visceralFatLevel: 5,
        smmKg: 34,
        weakSegments: name.includes('left') ? ['LA'] : [],
        highTrunkFat: !name.includes('lean'),
      }
      cachedHints = demo
      parseStatus = 'ready'
      emitParse()
    }, 1200)
  }
  reader.onerror = () => {
    parseStatus = 'error'
    emitParse()
  }
  reader.readAsDataURL(file)
}

export function skipBca(): void {
  parseStatus = 'skipped'
  cachedHints = null
  emitParse()
}

export function getBcaParseState(): { hints: BcaHints | null; status: BcaParseStatus } {
  if (snapshotCache.hints !== cachedHints || snapshotCache.status !== parseStatus) {
    snapshotCache = { hints: cachedHints, status: parseStatus }
  }
  return snapshotCache
}