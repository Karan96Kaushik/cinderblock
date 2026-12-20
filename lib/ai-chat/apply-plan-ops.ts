import type { ProgramDocument, ProgramExercise, ProgramIssue } from '../program-json'
import { validateProgramDocument } from '../program-json'
import { refreshProgression, withFreshCues, withTimedCues } from '../coach-skills/plan-guidance'
import { DAY_KEYS, workoutDays, workoutsInOrder } from '../program-json/week'
import type { PlanChangeOp } from './coach-reply'
import { namesWrongSplit } from './split-names'

export type ApplyOpsResult =
  /** `applied` leaves out edits that changed nothing and uses the plan's own names. */
  | { ok: true; program: ProgramDocument; applied: PlanChangeOp[] }
  | { ok: false; issues: ProgramIssue[]; failedAt?: number }

function clone<T>(value: T): T {
  return structuredClone(value)
}

/** "Push A", "push-a" and "pushA" all compare equal. */
function looseWorkoutName(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
}

/** Ignores case, punctuation and plurals: "Lateral Raises" and "lateral-raise" compare equal. */
function looseExerciseName(value: string): string {
  return value
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => (word.length > 3 && !word.endsWith('ss') ? word.replace(/s$/, '') : word))
    .join('')
}

/** The coach sometimes names a new workout with a key: "fullBodyA" becomes "Full Body A". */
function newWorkoutName(raw: string): string {
  if (!/^[a-z]+(?:[A-Z0-9][a-z0-9]*)*$/.test(raw)) return raw
  const spaced = raw.replace(/([a-z])(?=[A-Z0-9])/g, '$1 ')
  return spaced[0]!.toUpperCase() + spaced.slice(1)
}

function onlyMatch<T>(matches: T[]): T | undefined {
  return matches.length === 1 ? matches[0] : undefined
}

/** Finds a workout by key, then by key or display name. Ambiguous names match nothing. */
export function resolveWorkoutKey(program: ProgramDocument, raw: string): string | undefined {
  if (Object.keys(program.workouts).includes(raw)) return raw
  const target = looseWorkoutName(raw)
  if (!target) return undefined
  return onlyMatch(
    Object.entries(program.workouts)
      .filter(
        ([key, workout]) =>
          looseWorkoutName(key) === target || looseWorkoutName(workout.name) === target,
      )
      .map(([key]) => key),
  )
}

function findExerciseIndex(workout: ProgramDocument['workouts'][string], name: string): number {
  const lowered = name.trim().toLowerCase()
  const exact = workout.exercises.findIndex((ex) => ex.name.trim().toLowerCase() === lowered)
  if (exact !== -1) return exact
  const target = looseExerciseName(name)
  if (!target) return -1
  const loose = workout.exercises.flatMap((ex, index) =>
    looseExerciseName(ex.name) === target ? [index] : [],
  )
  return onlyMatch(loose) ?? -1
}

/** Days without a workout in the plan, which the schedule may still name freely. */
export const OTHER_DAY = /\b(rest|recovery|cardio|run|running|walk|walking|mobility|yoga|stretch|stretching|swim|swimming|cycle|cycling|bike|rowing|sport|hike|off)\b/i

/** Accepts "Upper A + Run" as well as plain workout names. */
function isKnownDay(program: ProgramDocument, value: string): boolean {
  if (OTHER_DAY.test(value)) return true
  const target = looseWorkoutName(value)
  return Object.entries(program.workouts).some(([key, workout]) =>
    [key, workout.name].some((name) => {
      const loose = looseWorkoutName(name)
      return loose !== '' && target.includes(loose)
    }),
  )
}

/** Rewrites an op with the exact workout key and exercise name it matched. */
function withPlanNames(program: ProgramDocument, op: PlanChangeOp): PlanChangeOp {
  if (op.op === 'schedule') return op
  const key = resolveWorkoutKey(program, op.workout)
  if (!key) return op
  const named = { ...op, workout: key }
  const field = op.op === 'swap' && op.from ? 'from' : 'exercise'
  const name = op[field]
  if (op.op === 'add' || !name) return named
  const index = findExerciseIndex(program.workouts[key]!, name)
  return index === -1 ? named : { ...named, [field]: program.workouts[key]!.exercises[index]!.name }
}

function unknownWorkoutIssue(program: ProgramDocument, name: string): ProgramIssue {
  return {
    severity: 'error',
    path: `workouts.${name}`,
    code: 'unknown_workout',
    message: `Workout "${name}" is not in the plan. Workouts: ${Object.keys(program.workouts).join(', ')}.`,
  }
}

function exerciseNotFoundIssue(
  workout: ProgramDocument['workouts'][string],
  key: string,
  exercise: string,
): ProgramIssue {
  return {
    severity: 'error',
    path: `workouts.${key}`,
    code: 'not_found',
    message: `Exercise "${exercise}" not found in ${workout.name}. Exercises there: ${workout.exercises.map((ex) => ex.name).join(', ')}.`,
  }
}

function defaultExercise(name: string, op: PlanChangeOp): ProgramExercise {
  return {
    name,
    sets: op.sets ?? 3,
    reps: op.reps ?? (op.duration ? undefined : '8-12'),
    duration: op.duration,
    seconds: op.seconds,
    muscles: op.muscles ?? [],
    notes: [],
  }
}

/** An exercise is counted or timed. Changing to one drops the other unless both were given. */
function repsOrTime(
  existing: ProgramExercise,
  op: PlanChangeOp,
): Pick<ProgramExercise, 'reps' | 'duration'> {
  if (op.reps === undefined && op.duration === undefined) {
    return { reps: existing.reps, duration: existing.duration }
  }
  return { reps: op.reps, duration: op.duration }
}

/** Cues written for the old exercise or the old rep range no longer fit. */
function refreshCues(program: ProgramDocument, ops: PlanChangeOp[]): void {
  for (const op of ops) {
    const name = op.op === 'swap' ? op.to : op.op === 'add' || op.op === 'set' ? op.exercise : undefined
    const key = name && resolveWorkoutKey(program, op.workout)
    if (!name || !key) continue
    const { exercises } = program.workouts[key]!
    const index = findExerciseIndex(program.workouts[key]!, name)
    // A later edit may have removed it again.
    if (index === -1) continue
    const refresh = op.op === 'set' ? withTimedCues : withFreshCues
    exercises[index] = refresh(exercises[index]!)
  }
}

function applyOne(program: ProgramDocument, op: PlanChangeOp): ProgramIssue | null {
  if (op.sets !== undefined && op.sets < 1) {
    return {
      severity: 'error',
      path: `workouts.${op.workout}`,
      code: 'invalid_sets',
      message: 'An exercise needs at least 1 set. To drop it, remove it instead.',
    }
  }
  switch (op.op) {
    case 'schedule': {
      const day = op.day
      const target = op.scheduleWorkout ?? op.to
      if (!day || !target) {
        return {
          severity: 'error',
          path: 'schedule',
          code: 'missing_fields',
          message: `Schedule op requires day and scheduleWorkout.`,
        }
      }
      // The schedule holds display names, so store that when the coach sends a key.
      const key = resolveWorkoutKey(program, target)
      program.schedule[day] = key ? program.workouts[key]!.name : target
      return null
    }
    case 'remove': {
      if (!op.exercise) {
        return {
          severity: 'error',
          path: `workouts.${op.workout}`,
          code: 'missing_exercise',
          message: 'Remove op requires exercise.',
        }
      }
      const key = resolveWorkoutKey(program, op.workout)
      if (!key) return unknownWorkoutIssue(program, op.workout)
      const workout = program.workouts[key]!
      const index = findExerciseIndex(workout, op.exercise)
      if (index === -1) {
        return exerciseNotFoundIssue(workout, key, op.exercise)
      }
      workout.exercises.splice(index, 1)
      return null
    }
    case 'add': {
      if (!op.exercise) {
        return {
          severity: 'error',
          path: `workouts.${op.workout}`,
          code: 'missing_exercise',
          message: 'Add op requires exercise.',
        }
      }
      // Adding is how a new workout gets created, so an unknown name is fine here.
      const key = resolveWorkoutKey(program, op.workout) ?? op.workout
      program.workouts[key] ??= { name: newWorkoutName(op.workout), exercises: [] }
      const workout = program.workouts[key]!
      if (findExerciseIndex(workout, op.exercise) !== -1) {
        return {
          severity: 'error',
          path: `workouts.${op.workout}`,
          code: 'duplicate',
          message: `Exercise "${op.exercise}" is already in ${workout.name}.`,
        }
      }
      workout.exercises.push(defaultExercise(op.exercise, op))
      return null
    }
    case 'set': {
      if (!op.exercise) {
        return {
          severity: 'error',
          path: `workouts.${op.workout}`,
          code: 'missing_exercise',
          message: 'Set op requires exercise.',
        }
      }
      const key = resolveWorkoutKey(program, op.workout)
      if (!key) return unknownWorkoutIssue(program, op.workout)
      const workout = program.workouts[key]!
      const index = findExerciseIndex(workout, op.exercise)
      if (index === -1) {
        return exerciseNotFoundIssue(workout, key, op.exercise)
      }
      const exercise = workout.exercises[index]!
      if (op.sets !== undefined) exercise.sets = op.sets
      Object.assign(exercise, repsOrTime(exercise, op))
      if (op.seconds !== undefined) exercise.seconds = op.seconds
      if (op.muscles !== undefined) exercise.muscles = op.muscles
      return null
    }
    case 'swap': {
      const from = op.from ?? op.exercise
      const to = op.to
      if (!from || !to) {
        return {
          severity: 'error',
          path: `workouts.${op.workout}`,
          code: 'missing_fields',
          message: 'Swap op requires from and to exercise names.',
        }
      }
      const key = resolveWorkoutKey(program, op.workout)
      if (!key) return unknownWorkoutIssue(program, op.workout)
      const workout = program.workouts[key]!
      const index = findExerciseIndex(workout, from)
      if (index === -1) {
        return exerciseNotFoundIssue(workout, key, from)
      }
      const existing = workout.exercises[index]!
      workout.exercises[index] = {
        ...existing,
        name: to,
        sets: op.sets ?? existing.sets,
        ...repsOrTime(existing, op),
        seconds: op.seconds ?? existing.seconds,
        muscles: op.muscles ?? existing.muscles,
      }
      return null
    }
    default:
      return {
        severity: 'error',
        path: 'changes',
        code: 'unknown_op',
        message: `Unknown op: ${(op as PlanChangeOp).op}`,
      }
  }
}

/** Days with a lifting workout on them (a day with only a run does not count). */
function liftingDays(program: ProgramDocument): number {
  const days = new Set(Object.keys(program.workouts).flatMap((key) => workoutDays(program, key)))
  return DAY_KEYS.filter((day) => days.has(day)).length
}

/** "3-Day Full Body Plan" is stale once the week is a split, or has a different number of days. */
function nameIsStale(name: string, program: ProgramDocument): boolean {
  if (namesWrongSplit(name, program)) return true
  const days = name.match(/\b(\d)\s*-?\s*days?\b/i)
  return days !== null && Number(days[1]) !== liftingDays(program)
}

const MAX_SPLIT_LABEL = 48

/** "3-Day Push / Pull / Legs", or "3-Day Split" when the workout names would not fit. */
function splitName(program: ProgramDocument): string {
  const names = [
    ...new Set(
      workoutsInOrder(program)
        .filter(([key]) => workoutDays(program, key).length > 0)
        .map(([, workout]) => workout.name.trim()),
    ),
  ]
  const label = names.join(' / ')
  return `${liftingDays(program)}-Day ${label && label.length <= MAX_SPLIT_LABEL ? label : 'Split'}`
}

/**
 * A restructure builds new workouts and takes the old ones off the week. Left in place, the old
 * ones can never be trained, still show in the plan, and the coach keeps seeing and editing
 * them, so they are removed. When none of the old week is left, a plan name that describes the
 * old split is replaced. Taking a workout off the week without building a new one (a rest day)
 * keeps it, so it can go back on later.
 */
function tidyRestructure(base: ProgramDocument, program: ProgramDocument): void {
  const created = Object.keys(program.workouts).some((key) => !(key in base.workouts))
  if (!created) return
  const kept = Object.keys(base.workouts).filter((key) => key in program.workouts)
  const scheduledBefore = kept.filter((key) => workoutDays(base, key).length > 0)
  const dropped = scheduledBefore.filter((key) => workoutDays(program, key).length === 0)
  if (dropped.length === 0) return

  for (const key of dropped) delete program.workouts[key]
  const oldWeekLeft = kept.some((key) => key in program.workouts && workoutDays(program, key).length > 0)
  if (!oldWeekLeft && nameIsStale(program.name, program)) program.name = splitName(program)
}

export function applyPlanChangeOps(
  base: ProgramDocument,
  ops: PlanChangeOp[],
): ApplyOpsResult {
  const program = clone(base)
  const applied: PlanChangeOp[] = []

  for (let i = 0; i < ops.length; i++) {
    const op = withPlanNames(program, ops[i]!)
    const before = JSON.stringify(program)
    const issue = applyOne(program, op)
    if (issue) {
      return { ok: false, issues: [issue], failedAt: i }
    }
    if (JSON.stringify(program) !== before) applied.push(op)
  }

  // Checked last, because a workout may be scheduled before the op that creates it.
  for (const [i, op] of ops.entries()) {
    const value = op.op === 'schedule' && op.day ? program.schedule[op.day] : null
    if (value === null || isKnownDay(program, value)) continue
    return { ok: false, issues: [unknownWorkoutIssue(program, value)], failedAt: i }
  }

  tidyRestructure(base, program)
  refreshCues(program, applied)
  if (applied.length > 0) program.progression = refreshProgression(base, program)

  const validated = validateProgramDocument(program)
  if (!validated.ok) {
    return { ok: false, issues: validated.issues, failedAt: ops.length }
  }

  return { ok: true, program: validated.data, applied }
}