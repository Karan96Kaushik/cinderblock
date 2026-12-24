import { workoutsInOrder } from './program-json/week'
import type { ProgramDocument } from './program-json/types'

export type WorkoutImageRule = {
  drawable: string
  match?: string[]
  /** Images to rotate through when a plan has several workouts of this kind. Defaults to the drawable. */
  covers?: string[]
}

export type WorkoutImageCatalog = {
  default: string
  minScore: number
  /** Same as a rule's covers, for names that match no rule. */
  defaultCovers?: string[]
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
      defaultCovers: data.defaultCovers,
      images: Array.isArray(data.images) ? data.images : [],
    }
    return cached
  } catch {
    return FALLBACK
  }
}

/** Images that suit a workout name, best first. Never empty. */
export function coversFor(catalog: WorkoutImageCatalog, label: string): string[] {
  const rule = ruleFor(catalog, label)
  const covers = rule ? rule.covers : catalog.defaultCovers
  return covers?.length ? covers : [`/images/${rule?.drawable.trim() ?? (catalog.default || 'push')}.jpg`]
}

/**
 * The cover for each workout in a plan, by workout key. Goes through the week in order and gives each
 * workout the suitable image used least so far, so Full Body A, B and C look different. The same plan
 * always gets the same covers, so a workout looks the same on every screen.
 */
export function planCovers(catalog: WorkoutImageCatalog, plan: Plan): Map<string, string> {
  const used = new Map<string, number>()
  const covers = new Map<string, string>()
  for (const [key, workout] of workoutsInOrder(plan)) {
    const options = coversFor(catalog, workout.name)
    const pick = options.reduce((best, next) => ((used.get(next) ?? 0) < (used.get(best) ?? 0) ? next : best))
    used.set(pick, (used.get(pick) ?? 0) + 1)
    covers.set(key, pick)
  }
  return covers
}

/** The cover for one workout, by key or by a schedule label such as "Full Body B + Run". */
export function workoutCover(catalog: WorkoutImageCatalog, plan: Plan, label: string, key?: string): string {
  const match = key ?? workoutKeyForLabel(plan, label)
  return (match && planCovers(catalog, plan).get(match)) || coversFor(catalog, label)[0]!
}

type Plan = Pick<ProgramDocument, 'schedule' | 'workouts'>

/** The workout a label names. The longest name wins: "Push B" is not "Push" when the plan has both. */
function workoutKeyForLabel(plan: Plan, label: string): string | undefined {
  const text = label.trim().toLowerCase()
  let found: string | undefined
  let length = 0
  for (const [key, workout] of Object.entries(plan.workouts)) {
    const name = workout.name.trim().toLowerCase()
    if (name.length > length && text.includes(name)) {
      found = key
      length = name.length
    }
  }
  return found
}

function ruleFor(catalog: WorkoutImageCatalog, label: string): WorkoutImageRule | null {
  let winner: WorkoutImageRule | null = null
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
        winner = rule
      }
    }
  }
  return bestScore >= catalog.minScore ? winner : null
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
