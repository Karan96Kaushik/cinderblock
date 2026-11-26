export type WorkoutImageRule = {
  drawable: string
  match?: string[]
}

export type WorkoutImageCatalog = {
  default: string
  minScore: number
  images: WorkoutImageRule[]
}

const FALLBACK: WorkoutImageCatalog = {
  default: 'push',
  minScore: 0.45,
  images: [{ drawable: 'push', match: ['push'] }],
}

let cached: WorkoutImageCatalog | null = null

export async function loadWorkoutCatalog(): Promise<WorkoutImageCatalog> {
  if (cached) return cached
  try {
    const response = await fetch('/workout-images.json')
    if (!response.ok) return FALLBACK
    const data = (await response.json()) as WorkoutImageCatalog
    cached = {
      default: data.default || 'push',
      minScore: typeof data.minScore === 'number' ? data.minScore : 0.45,
      images: Array.isArray(data.images) ? data.images : [],
    }
    return cached
  } catch {
    return FALLBACK
  }
}

export function drawableFor(catalog: WorkoutImageCatalog, label: string): string {
  const fallback = catalog.default || 'push'
  let winner = fallback
  let bestScore = 0
  let bestLength = -1
  for (const rule of catalog.images) {
    const drawable = rule.drawable?.trim()
    if (!drawable) continue
    const terms = [drawable, ...(rule.match ?? [])].map((term) => term.trim()).filter(Boolean)
    for (const term of terms) {
      const score = matchScore(label, term)
      const length = normalize(term).length
      const better = score > bestScore + 0.001 || (Math.abs(score - bestScore) <= 0.001 && length > bestLength)
      if (better) {
        bestScore = score
        bestLength = length
        winner = drawable
      }
    }
  }
  return bestScore >= catalog.minScore ? winner : fallback
}

function matchScore(label: string, term: string): number {
  const haystack = normalize(label)
  const needle = normalize(term)
  if (!haystack || needle.length < 2) return 0
  let best = pairScore(haystack, needle)
  for (const token of haystack.split(' ')) {
    if (token.length < 3) continue
    best = Math.max(best, pairScore(token, needle))
  }
  return best
}

function pairScore(haystack: string, needle: string): number {
  if (haystack === needle) return 1
  const contained = haystack.includes(needle) || (needle.includes(haystack) && haystack.length >= 3)
  if (contained) {
    const shorter = Math.min(haystack.length, needle.length)
    const longer = Math.max(haystack.length, needle.length)
    return 0.7 + 0.3 * (shorter / longer)
  }
  const longest = Math.max(haystack.length, needle.length)
  if (!longest) return 0
  const ratio = 1 - levenshtein(haystack, needle) / longest
  return ratio < 0.5 ? 0 : ratio
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/ +/g, ' ')
}

function levenshtein(left: string, right: string): number {
  const prev = Array.from({ length: right.length + 1 }, (_, index) => index)
  const curr = new Array<number>(right.length + 1)
  for (let i = 0; i < left.length; i++) {
    curr[0] = i + 1
    for (let j = 0; j < right.length; j++) {
      const cost = left[i] === right[j] ? 0 : 1
      curr[j + 1] = Math.min(curr[j] + 1, prev[j + 1] + 1, prev[j] + cost)
    }
    for (let j = 0; j < prev.length; j++) prev[j] = curr[j]
  }
  return prev[right.length]
}
