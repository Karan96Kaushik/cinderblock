import type { ProgramDocument } from '../program-json'
import { resolveWorkoutKey } from './apply-plan-ops'
import type { CoachRequest } from './coach-reply'
import { scheduledWorkouts } from './coach-summary'
import { relevantMessages, requestedDays } from './message-kind'
import type { ChatTurn } from './parse-sentinels'

/**
 * Checks a finished plan against what the user spelled out (exercise counts, pairings), so a
 * request is never trimmed without saying so. Anything it cannot judge is treated as met.
 * Relative imports only: this file is bundled into the ai-chat Lambda.
 */

/** Plans name muscles in detail ("Front delts"), users in general ("shoulders"). */
const MUSCLES: Array<[name: string, pattern: RegExp]> = [
  ['chest', /\b(chest|pecs?|pectorals?)\b/i],
  ['back', /\b(back|lats?|traps?|rhomboids?)\b/i],
  ['shoulders', /\b(shoulders?|delts?|deltoids?)\b/i],
  ['triceps', /\btriceps?\b/i],
  ['biceps', /\b(biceps?|brachialis)\b/i],
  ['legs', /\b(legs?|quads?|quadriceps|hamstrings?|hams|glutes?|calf|calves|adductors?|abductors?)\b/i],
  ['core', /\b(core|abs?|abdominals?|obliques?)\b/i],
]
const ARMS = ['triceps', 'biceps']

/** The general muscle groups a name covers; empty when it is not recognised. */
export function muscleGroups(name: string): string[] {
  if (/\barms?\b/i.test(name)) return ARMS
  return MUSCLES.filter(([, pattern]) => pattern.test(name)).map(([group]) => group)
}

type Exercise = ProgramDocument['workouts'][string]['exercises'][number]

/** Plans list the main muscle first. */
function isMainly(exercise: Exercise, groups: string[]): boolean {
  return muscleGroups(exercise.muscles[0] ?? '').some((group) => groups.includes(group))
}

function plural(count: number): string {
  return `${count} exercise${count === 1 ? '' : 's'}`
}

/** Null when met or impossible to judge, otherwise what is different. */
function checkRequest(program: ProgramDocument, request: CoachRequest): string | null {
  const groups = request.muscles.map(muscleGroups)
  if (groups.some((group) => group.length === 0)) return null

  const key = request.workout ? resolveWorkoutKey(program, request.workout) : undefined
  const workouts = key ? [program.workouts[key]!] : scheduledWorkouts(program)
  const exercises = workouts.flatMap((workout) => workout.exercises)
  // Without muscle labels there is nothing to count.
  if (groups.length > 0 && exercises.some((exercise) => exercise.muscles.length === 0)) return null
  const names = request.muscles.map((muscle) => muscle.toLowerCase())

  switch (request.kind) {
    case 'exercise_count': {
      const min = request.min ?? request.max
      const max = request.max ?? request.min
      if (min === undefined || max === undefined || workouts.length === 0) return null
      const wanted = groups.flat()
      const counts = workouts.map(({ exercises: list }) =>
        wanted.length === 0 ? list.length : list.filter((item) => isMainly(item, wanted)).length,
      )
      if (counts.some((count) => count >= min && count <= max)) return null
      const closest = Math.max(...counts)
      const what = names.join(' and ') || 'each session'
      return `${what} has ${plural(closest)}, and you asked for ${min === max ? min : `${min}–${max}`}`
    }
    case 'trained_together': {
      if (groups.length < 2) return null
      const met = workouts.some(({ exercises: list }) =>
        groups.every((group) => list.some((item) => isMainly(item, group))),
      )
      return met ? null : `${names.join(' and ')} are not in the same session`
    }
    case 'own_day': {
      const wanted = groups.flat()
      if (wanted.length === 0) return null
      const training = workouts.filter(({ exercises: list }) =>
        list.some((item) => isMainly(item, wanted)),
      )
      // Core work commonly rides along with any session.
      const alone = training.every(({ exercises: list }) =>
        list.every((item) => isMainly(item, [...wanted, 'core'])),
      )
      if (training.length === 0) return `there is no session for ${names.join(' and ')}`
      return alone ? null : `${names.join(' and ')} share a session with other muscles`
    }
    default:
      return null
  }
}

const MUSCLE_WORD =
  '(chest|back|shoulders?|delts?|triceps?|biceps?|arms?|legs?|quads?|hamstrings?|glutes?|calves|core|abs)'
const COUNT = '(\\d{1,2})(?:\\s*(?:-|–|—|to|or)\\s*(\\d{1,2}))?'
/** "chest (5–6 exercises)", "triceps (3)", "back: 4 exercises" */
const COUNT_AFTER = new RegExp(
  `\\b${MUSCLE_WORD}\\s*(?:\\(\\s*${COUNT}\\s*(?:exercises?|movements?)?\\s*\\)|[:,-]?\\s*(?:with\\s+)?${COUNT}\\s*(?:exercises?|movements?)\\b)`,
  'gi',
)
/** "5-6 chest exercises" */
const COUNT_BEFORE = new RegExp(`\\b${COUNT}\\s+${MUSCLE_WORD}\\s+(?:exercises?|movements?)\\b`, 'gi')
/** "Add 2 chest exercises" is a change, not a total. */
const IS_DELTA = /\b(add|remove|drop|cut|extra|more|another|swap|replace|change)\b[^.?!,;]*$/i

function countsInText(text: string): CoachRequest[] {
  const found: CoachRequest[] = []
  const add = (index: number, muscle: string, low: string, high?: string) => {
    if (IS_DELTA.test(text.slice(0, index))) return
    const min = Number(low)
    found.push({ kind: 'exercise_count', muscles: [muscle], min, max: high ? Number(high) : min })
  }
  for (const match of text.matchAll(COUNT_AFTER)) {
    add(match.index, match[1]!, (match[2] ?? match[4])!, match[3] ?? match[5])
  }
  for (const match of text.matchAll(COUNT_BEFORE)) add(match.index, match[3]!, match[1]!, match[2])
  return found
}

/** What the coach noted down, plus counts read straight from the user's own words. */
export function explicitRequests(
  noted: CoachRequest[] | undefined,
  message: string,
  recentTurns: ChatTurn[],
): CoachRequest[] {
  return [...(noted ?? []), ...relevantMessages(message, recentTurns).flatMap(countsInText)]
}

export function unmetRequests(program: ProgramDocument, requests: CoachRequest[]): string[] {
  return [
    ...new Set(requests.flatMap((request) => checkRequest(program, request) ?? [])),
  ]
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh']
const ORDINAL_DAY = new RegExp(
  `\\b(?:([1-7])(?:st|nd|rd|th)|(${ORDINALS.join('|')}))\\s+day\\b(?![^.?!,;]{0,25}\\b(?:rest|off|free|recovery)\\b)`,
  'i',
)

/** "6 days a week where 7th day is legs": more days named than asked for. */
export function findContradiction(
  message: string,
): { question: string; options: string[] } | null {
  const days = requestedDays(message)
  const match = ORDINAL_DAY.exec(message)
  if (typeof days !== 'number' || !match) return null
  const named = match[1] ? Number(match[1]) : ORDINALS.indexOf(match[2]!.toLowerCase()) + 1
  if (named <= days) return null
  // "7th day is legs" -> "legs"
  const topic = /^\s*(?:is|are|for|as|=|:)\s+(?:for\s+)?([\p{L}][\p{L} &/]{1,29}?)\s*(?:day)?(?=[.,;!?]|$)/iu
    .exec(message.slice(match.index + match[0].length))?.[1]
  const session = topic ?? 'that session'
  return {
    question: `You asked for ${days} days a week, but also for training on day ${named}. Which do you want?`,
    options: [
      `${days} days a week, with ${session} on one of them`,
      `${named} days a week, with ${session} on day ${named}`,
    ],
  }
}
