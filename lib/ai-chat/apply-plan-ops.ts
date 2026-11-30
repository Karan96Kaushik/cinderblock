import type { ProgramDocument, ProgramExercise, ProgramIssue } from '../program-json'
import { validateProgramDocument } from '../program-json'
import type { PlanChangeOp } from './coach-reply'

export type ApplyOpsResult =
  | { ok: true; program: ProgramDocument; applied: PlanChangeOp[] }
  | { ok: false; issues: ProgramIssue[]; failedAt?: number }

function clone<T>(value: T): T {
  return structuredClone(value)
}

function findExerciseIndex(workout: ProgramDocument['workouts'][string], name: string): number {
  const lowered = name.trim().toLowerCase()
  return workout.exercises.findIndex((ex) => ex.name.trim().toLowerCase() === lowered)
}

function ensureWorkout(program: ProgramDocument, key: string, displayName?: string) {
  if (!program.workouts[key]) {
    program.workouts[key] = {
      name: displayName ?? key,
      exercises: [],
    }
  }
}

function defaultExercise(name: string, op: PlanChangeOp): ProgramExercise {
  return {
    name,
    sets: op.sets ?? 3,
    reps: op.reps ?? '8-12',
    duration: op.duration,
    seconds: op.seconds,
    muscles: op.muscles ?? [],
    notes: [],
  }
}

function applyOne(program: ProgramDocument, op: PlanChangeOp): ProgramIssue | null {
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
      program.schedule[day] = target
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
      ensureWorkout(program, op.workout)
      const workout = program.workouts[op.workout]!
      const index = findExerciseIndex(workout, op.exercise)
      if (index === -1) {
        return {
          severity: 'error',
          path: `workouts.${op.workout}`,
          code: 'not_found',
          message: `Exercise "${op.exercise}" not found in ${op.workout}.`,
        }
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
      ensureWorkout(program, op.workout)
      const workout = program.workouts[op.workout]!
      if (findExerciseIndex(workout, op.exercise) !== -1) {
        return {
          severity: 'error',
          path: `workouts.${op.workout}`,
          code: 'duplicate',
          message: `Exercise "${op.exercise}" already exists in ${op.workout}.`,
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
      ensureWorkout(program, op.workout)
      const workout = program.workouts[op.workout]!
      const index = findExerciseIndex(workout, op.exercise)
      if (index === -1) {
        return {
          severity: 'error',
          path: `workouts.${op.workout}`,
          code: 'not_found',
          message: `Exercise "${op.exercise}" not found in ${op.workout}.`,
        }
      }
      const exercise = workout.exercises[index]!
      if (op.sets !== undefined) exercise.sets = op.sets
      if (op.reps !== undefined) exercise.reps = op.reps
      if (op.duration !== undefined) exercise.duration = op.duration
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
      ensureWorkout(program, op.workout)
      const workout = program.workouts[op.workout]!
      const index = findExerciseIndex(workout, from)
      if (index === -1) {
        return {
          severity: 'error',
          path: `workouts.${op.workout}`,
          code: 'not_found',
          message: `Exercise "${from}" not found in ${op.workout}.`,
        }
      }
      const existing = workout.exercises[index]!
      workout.exercises[index] = {
        ...existing,
        name: to,
        sets: op.sets ?? existing.sets,
        reps: op.reps ?? existing.reps,
        duration: op.duration ?? existing.duration,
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

export function applyPlanChangeOps(
  base: ProgramDocument,
  ops: PlanChangeOp[],
): ApplyOpsResult {
  const program = clone(base)
  const applied: PlanChangeOp[] = []

  for (let i = 0; i < ops.length; i++) {
    const issue = applyOne(program, ops[i]!)
    if (issue) {
      return { ok: false, issues: [issue], failedAt: i }
    }
    applied.push(ops[i]!)
  }

  const validated = validateProgramDocument(program)
  if (!validated.ok) {
    return { ok: false, issues: validated.issues, failedAt: ops.length }
  }

  return { ok: true, program: validated.data, applied }
}