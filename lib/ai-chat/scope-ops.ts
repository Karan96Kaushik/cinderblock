import type { ProgramDocument } from '../program-json'
import { resolveWorkoutKey } from './apply-plan-ops'
import type { CoachIntent, PlanChangeOp } from './coach-reply'
import { muscleGroups } from './explicit-requests'
import type { AiChatMode } from './parse-sentinels'

export type ScopeOpsResult =
  | { ok: true }
  | {
      ok: false
      /** `unrelated` edits can be left out and the rest applied; the others block the lot. */
      kind: 'not_an_edit' | 'unrelated' | 'too_many'
      reason: string
      extraChanges: string[]
      /** The edits in `extraChanges`, for `unrelated`. */
      extraOps: PlanChangeOp[]
    }

/**
 * Words that signal the user wants the plan changed. Deliberately broad: a wrongly allowed
 * edit only lands in the unsaved draft (Undo and Save still gate it), while a wrongly
 * blocked edit throws away a request the user plainly made.
 */
const EDIT_INTENT =
  /\b(change|swap|replace|switch|substitute|add|include|remove|delete|drop|cut|skip|update|create|build|rewrite|rework|redo|increase|decrease|reduce|raise|lower|boost|bump|adjust|tweak|modify|edit|fix|move|rename|shorten|lengthen|make|set|put|give|fit|harder|easier|heavier|lighter|tougher|challenging|intense|intensity|volume|more|less|fewer|too (easy|hard|long|short|much|little))\b/i

/**
 * Requests to rebuild the week. Only used when the coach did not classify the message
 * itself (replies from a Lambda deployed before `intent` existed).
 */
const RESTRUCTURE_INTENT =
  /\b(restructur\w*|reorgani[sz]\w*|reshuffl\w*|overhaul|redesign|rebuild|\w+[- ]day (split|plan|routine|program(me)?)|\w+ days? (a|per|each) week)\b/i

/** True when the message asks for (or invites) a change to the plan. */
export function hasEditIntent(message: string): boolean {
  return EDIT_INTENT.test(message) || RESTRUCTURE_INTENT.test(message)
}

/** General requests ("make it harder", "my knee hurts") may touch many exercises, within reason. */
const MAX_GENERAL_CHANGES = 12

/** Rebuilding the week can legitimately touch every exercise in it. */
const MAX_RESTRUCTURE_CHANGES = 80

/**
 * Deterministic scope check: ops must not exceed what the user asked for.
 * Replaces LLM scope judge for structured coach turns when ops are explicit.
 */
export function checkOpsScope(args: {
  mode: AiChatMode
  userMessage: string
  changes: PlanChangeOp[]
  /** How the coach classified the message. Falls back to word matching when missing. */
  intent?: CoachIntent
  /** Earlier user messages. They can justify an edit, but do not narrow the request. */
  recentUserMessages?: string[]
  /** Used to match edits by workout name and by the muscles they train. */
  program?: ProgramDocument
}): ScopeOpsResult {
  if (args.changes.length === 0) {
    return { ok: true }
  }

  const wantsEdit = args.intent
    ? args.intent === 'edit' || args.intent === 'restructure'
    : hasEditIntent(args.userMessage)
  if (args.mode === 'discuss' && !wantsEdit) {
    return {
      ok: false,
      kind: 'not_an_edit',
      reason: 'This message did not ask for a change to the plan.',
      extraChanges: args.changes.map((op) => formatOpLine(op)),
      extraOps: [],
    }
  }

  const isRestructure = args.intent
    ? args.intent === 'restructure'
    : RESTRUCTURE_INTENT.test(args.userMessage)
  if (isRestructure && args.mode !== 'create') {
    if (args.changes.length <= MAX_RESTRUCTURE_CHANGES) return { ok: true }
    return tooMany(args.changes)
  }

  const now = wordsIn(args.userMessage)
  const before = wordsIn((args.recentUserMessages ?? []).join(' '))
  const wantedMuscles = muscleGroups(withoutExerciseNames(args.userMessage))
  const earlierMuscles = muscleGroups(
    withoutExerciseNames((args.recentUserMessages ?? []).join(' ')),
  )

  let anyMentioned = false
  const checked = args.changes.map((op) => {
    const workout = workoutOf(op, args.program)
    const names = [workout.name, op.exercise, op.from, op.to, op.scheduleWorkout].filter(
      (value): value is string => Boolean(value),
    )
    const named =
      names.some((name) => isMentioned(now, name)) ||
      (op.op === 'schedule' && op.day !== undefined && mentionsDay(args.userMessage, op.day))
    if (named) anyMentioned = true
    const muscles = musclesOf(op, args.program)
    const tied =
      named ||
      op.op === 'add' ||
      args.mode === 'create' ||
      names.some((name) => isMentioned(before, name)) ||
      muscles.some((muscle) => wantedMuscles.includes(muscle) || earlierMuscles.includes(muscle))
    return { op, workout: workout.id, tied }
  })

  // "Make push day chest and triceps" decides what the whole session is, so clearing other
  // exercises out of that session follows from the request.
  const reshaped = new Set(
    wantedMuscles.length >= 2
      ? checked.filter((item) => item.tied && item.op.op !== 'schedule').map((item) => item.workout)
      : [],
  )
  // Moving a workout to Wednesday also means freeing the day it was on. Changes to the number
  // of training days are checked separately.
  const moves = checked.some((item) => item.op.op === 'schedule' && item.tied)
  const extraOps = checked
    .filter((item) => !(moves && item.op.op === 'schedule'))
    .filter((item) => !item.tied && !reshaped.has(item.workout))
    .map((item) => item.op)
  const extras = extraOps.map((op) => formatOpLine(op))

  if (args.mode === 'discuss') {
    // Targeted request ("swap the row machine"): the coach should touch only what was named.
    // General request (nothing it changed was named): it has to pick the exercises itself.
    if (anyMentioned && extras.length > 0) {
      return {
        ok: false,
        kind: 'unrelated',
        reason: 'You did not ask for some of these changes.',
        extraChanges: extras,
        extraOps,
      }
    }
    if (!anyMentioned && args.changes.length > MAX_GENERAL_CHANGES) {
      return tooMany(args.changes)
    }
    return { ok: true }
  }

  if (extras.length > 3) {
    return tooMany(extraOps)
  }

  return { ok: true }
}

/** "Chest press" names an exercise. It does not put every chest exercise up for change. */
function withoutExerciseNames(text: string): string {
  return text.replace(
    /\b(?:chest|shoulder|leg|calf|calves|biceps?|triceps?|lat|back|hamstring|glute|quad|ab)s? (?:press(?:es)?|fl(?:y|ys|yes|ies)|raises?|extensions?|curls?|pull ?downs?|push ?downs?|rows?|kickbacks?|bridges?|squats?|dips?)\b/gi,
    ' ',
  )
}

const UNTIL = "((?:(?!\\b(?:but|and (?:make|swap|add|then)|then|too much|much)\\b)[^,.;?!])+)"
const OFF_LIMITS = [
  `\\b(?:don['’]?t|do not|without|never) (?:touch|chang|alter|edit|mess with|messing with|modify|adjust|swap|remov)(?:e|ing|ying)?\\b${UNTIL}`,
  `\\b(?:leave|keep) ((?:(?!\\b(?:but|and|then)\\b)[^,.;?!])+?) (?:alone|as is|as (?:it|they) (?:is|are)|the same|unchanged)\\b`,
  `\\b(?:but not|just not|except(?: for)?|apart from|other than|everything but)\\b${UNTIL}`,
].map((pattern) => new RegExp(pattern, 'gi'))
const WHOLE_PLAN =
  /^\s*(?:anything|everything|(?:my|the) (?:whole |entire )?(?:plan|routine|program(?:me)?|week))\b(?! else| other)/i

/** True for "Don't change anything, just tell me…". */
export function keepsWholePlan(message: string): boolean {
  return OFF_LIMITS.some((pattern) =>
    [...message.matchAll(pattern)].some(
      (match) =>
        WHOLE_PLAN.test(match[1]!) &&
        // "Don't change anything but the bench" still asks for something.
        !/^\s*(?:but|too much|much)\b/i.test(message.slice(match.index + match[0].length)),
    ),
  )
}

/** Edits to things the user said to leave alone: "harder, but don't touch legs". */
export function offLimitsOps(
  message: string,
  changes: PlanChangeOp[],
  program: ProgramDocument,
  /** A rebuilt week has to add everything again, including what stays the same. */
  rebuilding: boolean,
): PlanChangeOp[] {
  const phrases = OFF_LIMITS.flatMap((pattern) =>
    [...message.matchAll(pattern)].map((match) => match[1]!),
  ).filter((phrase) => !WHOLE_PLAN.test(phrase))
  if (phrases.length === 0) return []

  return changes.filter((op) => {
    if (op.op === 'schedule' || (rebuilding && op.op === 'add')) return false
    const names = [workoutOf(op, program).name, op.exercise, op.from].filter(
      (name): name is string => Boolean(name),
    )
    const muscles = musclesOf(op, program)
    return phrases.some((phrase) => {
      const words = wordsIn(phrase)
      const groups = muscleGroups(withoutExerciseNames(phrase))
      return (
        names.some((name) => isMentioned(words, name)) ||
        muscles.some((muscle) => groups.includes(muscle))
      )
    })
  })
}

function tooMany(ops: PlanChangeOp[]): ScopeOpsResult {
  return {
    ok: false,
    kind: 'too_many',
    reason: 'That is too many changes at once. Try a smaller edit.',
    extraChanges: ops.slice(0, 8).map((op) => formatOpLine(op)),
    extraOps: [],
  }
}

/** Lower-case words without plurals; "pushA" gives push, a. */
function wordsIn(text: string): Set<string> {
  return new Set(
    text
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean)
      .map((word) => (word.length > 3 && !word.endsWith('ss') ? word.replace(/s$/, '') : word)),
  )
}

/** Shared by too many exercises to say which one someone means: "shoulder press" is not "leg press". */
const GENERIC = new Set([
  'dumbbell', 'barbell', 'cable', 'machine', 'smith', 'kettlebell', 'band', 'bodyweight',
  'seated', 'standing', 'press', 'row', 'curl', 'raise', 'extension', 'fly', 'workout', 'day',
  'session',
])

/** True when the text contains at least half of the words that identify the name. */
function isMentioned(text: Set<string>, name: string): boolean {
  const all = [...wordsIn(name)].filter((word) => word.length > 2)
  const telling = all.filter((word) => !GENERIC.has(word))
  const words = telling.length > 0 ? telling : all
  if (words.length === 0) return false
  return words.filter((word) => text.has(word)).length >= words.length / 2
}

const WEEKDAYS = ['mon', 'tues?', 'wed(?:nes)?', 'thu(?:rs)?', 'fri', 'sat(?:ur)?', 'sun']

/** day1 is Monday. Accepts "day 4", "day4", "4th day" and "Thursday". */
function mentionsDay(message: string, day: string): boolean {
  const number = Number(day.slice(3))
  return new RegExp(
    `\\b(?:day ?${number}|${number}(?:st|nd|rd|th) day|${WEEKDAYS[number - 1]}(?:days?)?)\\b`,
    'i',
  ).test(message)
}

function workoutOf(op: PlanChangeOp, program?: ProgramDocument): { id: string; name: string } {
  const key = program && resolveWorkoutKey(program, op.workout)
  return key ? { id: key, name: program.workouts[key]!.name } : { id: op.workout, name: op.workout }
}

/** Muscles trained by the exercise an edit touches or brings in. */
function musclesOf(op: PlanChangeOp, program?: ProgramDocument): string[] {
  const key = program && resolveWorkoutKey(program, op.workout)
  const current = (op.from ?? op.exercise)?.trim().toLowerCase()
  const existing = key
    ? program.workouts[key]!.exercises.find((item) => item.name.trim().toLowerCase() === current)
    : undefined
  // The first muscle listed is the main one; assisting muscles would tie almost anything.
  return [op.muscles?.[0], existing?.muscles[0], op.to, op.exercise].flatMap((name) =>
    name ? muscleGroups(name) : [],
  )
}

function formatOpLine(op: PlanChangeOp): string {
  switch (op.op) {
    case 'swap':
      return `${op.workout}: swap ${op.from ?? op.exercise ?? '?'} → ${op.to ?? '?'}`
    case 'set':
      return `${op.workout}: set ${op.exercise ?? '?'}`
    case 'add':
      return `${op.workout}: add ${op.exercise ?? '?'}`
    case 'remove':
      return `${op.workout}: remove ${op.exercise ?? '?'}`
    case 'schedule':
      return `schedule ${op.day ?? '?'} → ${op.scheduleWorkout ?? op.to ?? '?'}`
    default:
      return `${op.op} on ${op.workout}`
  }
}