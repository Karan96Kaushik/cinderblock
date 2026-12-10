/**
 * Edit-list response format for the onboarding coach.
 *
 * Returning the whole program on every answer made each Flash call emit ~3-5k output
 * tokens, which is what made revisions take 10-20 s. The coach now returns only the
 * edits it wants, and the Lambda applies them to the draft it already has.
 *
 * Every field is required and uses an empty array / empty string for "no change", so
 * the schema stays strict-mode compatible (no nullable objects, no unions).
 * Relative imports only: this file is bundled into the Lambda.
 */
import { cerebrasExerciseSchema, type CerebrasProgramExercise } from '../cerebras/program-schema'
import type { ProgramDocument, ProgramExercise, ProgramSchedule } from '../program-json/types'

const DAY_KEYS = ['day1', 'day2', 'day3', 'day4', 'day5', 'day6', 'day7'] as const
type DayKey = (typeof DAY_KEYS)[number]

export type CoachPatch = {
  /** Plan name; "" keeps it. */
  name: string
  /** Replacement goal list; [] keeps it. */
  goal: string[]
  /** Replacement global notes; [] keeps them. */
  globalNotes: string[]
  /** Only the days that change. */
  schedule: Array<{ day: DayKey; value: string }>
  removeWorkouts: string[]
  addWorkouts: Array<{ key: string; name: string; exercises: CerebrasProgramExercise[] }>
  renameWorkouts: Array<{ key: string; name: string }>
  removeExercises: Array<{ workout: string; name: string }>
  replaceExercises: Array<{ workout: string; name: string; exercise: CerebrasProgramExercise }>
  /** `after` is an existing exercise name, "" for the start of the workout. */
  addExercises: Array<{ workout: string; after: string; exercise: CerebrasProgramExercise }>
}

export type CoachPatchOutput = {
  headline: string
  changes: string[]
  edits: CoachPatch
}

const str = { type: 'string' } as const
const strList = { type: 'array', items: str } as const

export const coachPatchSchema = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'New plan name, or "" to keep it.' },
    goal: { ...strList, description: 'Full replacement goal list, or [] to keep it.' },
    globalNotes: { ...strList, description: 'Full replacement global notes, or [] to keep them.' },
    schedule: {
      type: 'array',
      description: 'Only days whose value changes. value is a workout name or "Rest".',
      items: {
        type: 'object',
        properties: { day: { type: 'string', enum: [...DAY_KEYS] }, value: str },
        required: ['day', 'value'],
        additionalProperties: false,
      },
    },
    removeWorkouts: { ...strList, description: 'Workout keys to delete.' },
    addWorkouts: {
      type: 'array',
      description: 'New workouts with their full exercise list.',
      items: {
        type: 'object',
        properties: { key: str, name: str, exercises: { type: 'array', items: cerebrasExerciseSchema } },
        required: ['key', 'name', 'exercises'],
        additionalProperties: false,
      },
    },
    renameWorkouts: {
      type: 'array',
      items: {
        type: 'object',
        properties: { key: str, name: str },
        required: ['key', 'name'],
        additionalProperties: false,
      },
    },
    removeExercises: {
      type: 'array',
      items: {
        type: 'object',
        properties: { workout: str, name: str },
        required: ['workout', 'name'],
        additionalProperties: false,
      },
    },
    replaceExercises: {
      type: 'array',
      description: 'Swap an exercise, or change its sets/reps/notes, by giving the full new exercise.',
      items: {
        type: 'object',
        properties: { workout: str, name: str, exercise: cerebrasExerciseSchema },
        required: ['workout', 'name', 'exercise'],
        additionalProperties: false,
      },
    },
    addExercises: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          workout: str,
          after: { type: 'string', description: 'Existing exercise to insert after, or "" for first.' },
          exercise: cerebrasExerciseSchema,
        },
        required: ['workout', 'after', 'exercise'],
        additionalProperties: false,
      },
    },
  },
  required: [
    'name',
    'goal',
    'globalNotes',
    'schedule',
    'removeWorkouts',
    'addWorkouts',
    'renameWorkouts',
    'removeExercises',
    'replaceExercises',
    'addExercises',
  ],
  additionalProperties: false,
} as const

export const PATCH_RULES = `Response format: return only the edits, never the whole plan.
- Refer to workouts by their key (the property name under "workouts") and to exercises by their exact current name.
- Every edit field is required. Use [] or "" for anything you are not changing.
- Edits apply in this order: removeWorkouts, addWorkouts, renameWorkouts, removeExercises, replaceExercises, addExercises, schedule, then name/goal/globalNotes.
- To change sets, reps or notes on an exercise, use replaceExercises with the same name and the full updated exercise.
- To move an exercise, put it in removeExercises and add it back with addExercises at the new position.
- When you add or rename a workout, update "schedule" so the days use the new name; when you remove one, set its days to another workout or "Rest".
- If nothing needs to change, return every edit field empty.`

const norm = (value: string) => value.trim().toLowerCase()

function toExercise(exercise: CerebrasProgramExercise): ProgramExercise {
  const out: ProgramExercise = {
    name: exercise.name.trim(),
    sets: exercise.sets,
    muscles: exercise.muscles,
    notes: exercise.notes,
  }
  if (exercise.reps) out.reps = exercise.reps
  if (exercise.duration) out.duration = exercise.duration
  if (exercise.seconds) out.seconds = exercise.seconds
  if (exercise.refVideo) out.refVideo = exercise.refVideo
  return out
}

function findKey(plan: ProgramDocument, key: string): string | undefined {
  if (plan.workouts[key]) return key
  const wanted = norm(key)
  return Object.keys(plan.workouts).find(
    (k) => norm(k) === wanted || norm(plan.workouts[k].name) === wanted,
  )
}

function exerciseIndex(list: ProgramExercise[], name: string): number {
  const wanted = norm(name)
  return list.findIndex((e) => norm(e.name) === wanted)
}

export type PatchResult = {
  plan: ProgramDocument
  /** Edits that pointed at something missing and were skipped. */
  skipped: string[]
  /** True when at least one edit changed the plan. */
  changed: boolean
}

/**
 * Applies the coach's edits to a copy of the plan. Lenient by design: an edit that
 * names a missing workout or exercise is skipped and reported, not fatal, and the
 * caller validates the result as a whole.
 */
export function applyCoachPatch(source: ProgramDocument, patch: CoachPatch): PatchResult {
  const plan: ProgramDocument = structuredClone(source)
  const skipped: string[] = []
  let changed = false

  // Workout renames keep schedule references in step automatically.
  const renameInSchedule = (from: string, to: string) => {
    for (const day of DAY_KEYS) {
      if (norm(plan.schedule[day]) === norm(from)) plan.schedule[day] = to
    }
  }

  for (const key of patch.removeWorkouts ?? []) {
    const found = findKey(plan, key)
    if (!found) {
      skipped.push(`removeWorkouts: no workout "${key}"`)
      continue
    }
    const name = plan.workouts[found].name
    delete plan.workouts[found]
    for (const day of DAY_KEYS) {
      if (norm(plan.schedule[day]) === norm(name)) plan.schedule[day] = 'Rest'
    }
    changed = true
  }

  for (const item of patch.addWorkouts ?? []) {
    const key = item.key.trim()
    if (!key) {
      skipped.push('addWorkouts: empty key')
      continue
    }
    plan.workouts[key] = { name: item.name.trim(), exercises: item.exercises.map(toExercise) }
    changed = true
  }

  for (const item of patch.renameWorkouts ?? []) {
    const found = findKey(plan, item.key)
    if (!found) {
      skipped.push(`renameWorkouts: no workout "${item.key}"`)
      continue
    }
    const from = plan.workouts[found].name
    const to = item.name.trim()
    if (!to || to === from) continue
    plan.workouts[found].name = to
    renameInSchedule(from, to)
    changed = true
  }

  for (const item of patch.removeExercises ?? []) {
    const found = findKey(plan, item.workout)
    const list = found ? plan.workouts[found].exercises : null
    const index = list ? exerciseIndex(list, item.name) : -1
    if (!list || index < 0) {
      skipped.push(`removeExercises: "${item.name}" not in "${item.workout}"`)
      continue
    }
    list.splice(index, 1)
    changed = true
  }

  for (const item of patch.replaceExercises ?? []) {
    const found = findKey(plan, item.workout)
    const list = found ? plan.workouts[found].exercises : null
    const index = list ? exerciseIndex(list, item.name) : -1
    if (!list || index < 0) {
      skipped.push(`replaceExercises: "${item.name}" not in "${item.workout}"`)
      continue
    }
    list[index] = toExercise(item.exercise)
    changed = true
  }

  for (const item of patch.addExercises ?? []) {
    const found = findKey(plan, item.workout)
    if (!found) {
      skipped.push(`addExercises: no workout "${item.workout}"`)
      continue
    }
    const list = plan.workouts[found].exercises
    const after = item.after.trim() ? exerciseIndex(list, item.after) : -1
    // Unknown anchor: append rather than drop the exercise.
    const at = item.after.trim() ? (after < 0 ? list.length : after + 1) : 0
    list.splice(at, 0, toExercise(item.exercise))
    changed = true
  }

  for (const item of patch.schedule ?? []) {
    if (!DAY_KEYS.includes(item.day)) continue
    const value = item.value.trim()
    if (!value || plan.schedule[item.day as keyof ProgramSchedule] === value) continue
    plan.schedule[item.day] = value
    changed = true
  }

  if (patch.name?.trim() && patch.name.trim() !== plan.name) {
    plan.name = patch.name.trim()
    changed = true
  }
  if (patch.goal?.length) {
    plan.goal = patch.goal
    changed = true
  }
  if (patch.globalNotes?.length) {
    plan.globalNotes = patch.globalNotes
    changed = true
  }

  return { plan, skipped, changed }
}
