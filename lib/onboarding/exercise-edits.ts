import type { ProgramDocument, ProgramExercise } from '@/lib/program-json'
import { EXERCISE_CATALOGUE } from './catalogue'
import type { CatalogueExercise, EquipmentTag } from './types'

/**
 * Athlete edits made on the "Your exercises" step. They are keyed by exercise name
 * and apply to every day the exercise appears: "I don't have this" or "I don't like
 * this" is about the exercise, not one session.
 */
export type ExerciseEdit =
  | { kind: 'remove'; name: string }
  | { kind: 'replace'; from: string; to: ProgramExercise }

/** Compact form sent to the coach so it never reintroduces what the athlete rejected. */
export type ExerciseEditsSummary = {
  removed: string[]
  replaced: Array<{ from: string; to: string }>
}

export type EquipmentFilter = 'all' | 'dumbbell' | 'machine' | 'barbell' | 'bodyweight'

const norm = (name: string) => name.trim().toLowerCase()

export function summariseEdits(edits: ExerciseEdit[]): ExerciseEditsSummary {
  const removed: string[] = []
  const replaced: Array<{ from: string; to: string }> = []
  for (const edit of edits) {
    if (edit.kind === 'remove') removed.push(edit.name)
    else replaced.push({ from: edit.from, to: edit.to.name })
  }
  return { removed, replaced }
}

/** Names the athlete has rejected, lower-cased. */
export function rejectedNames(edits: ExerciseEdit[]): Set<string> {
  const names = new Set<string>()
  for (const edit of edits) names.add(norm(edit.kind === 'remove' ? edit.name : edit.from))
  return names
}

/** Number of workouts that contain the exercise. */
export function occurrences(plan: ProgramDocument, name: string): number {
  const key = norm(name)
  return Object.values(plan.workouts).filter((w) => w.exercises.some((e) => norm(e.name) === key)).length
}

/** True when removing the exercise would leave any workout with nothing in it. */
export function removalEmptiesWorkout(plan: ProgramDocument, name: string): boolean {
  const key = norm(name)
  return Object.values(plan.workouts).some((workout) => {
    const hasIt = workout.exercises.some((e) => norm(e.name) === key)
    return hasIt && workout.exercises.every((e) => norm(e.name) === key)
  })
}

/**
 * Applies the edits to a plan. Safe to run repeatedly (a coach revision can bring
 * a rejected exercise back, and this takes it out again). Never empties a workout.
 */
export function applyExerciseEdits(plan: ProgramDocument, edits: ExerciseEdit[]): ProgramDocument {
  if (!edits.length) return plan
  const workouts: ProgramDocument['workouts'] = {}
  for (const [key, workout] of Object.entries(plan.workouts)) {
    let exercises = workout.exercises.map((e) => ({ ...e }))
    for (const edit of edits) {
      if (edit.kind === 'remove') {
        const kept = exercises.filter((e) => norm(e.name) !== norm(edit.name))
        if (kept.length) exercises = kept
      } else {
        const from = norm(edit.from)
        exercises = exercises.flatMap((e, index) => {
          if (norm(e.name) !== from) return [e]
          // Drop the replacement if this workout already has it.
          const duplicate = exercises.some(
            (other, otherIndex) => otherIndex !== index && norm(other.name) === norm(edit.to.name),
          )
          if (duplicate) return []
          return [{ ...edit.to, sets: e.sets }]
        })
        if (!exercises.length) exercises = workout.exercises.map((e) => ({ ...e }))
      }
    }
    workouts[key] = { ...workout, exercises }
  }
  return { ...plan, workouts }
}

export function catalogueToProgramExercise(exercise: CatalogueExercise, sets: number): ProgramExercise {
  return {
    name: exercise.name,
    sets,
    reps: exercise.reps,
    duration: exercise.duration,
    muscles: [...exercise.muscles],
    notes: [...exercise.notes],
  }
}

/** A user-typed exercise inherits the muscles of the one it replaces. */
export function customExercise(name: string, like: ProgramExercise): ProgramExercise {
  return {
    name: name.trim(),
    sets: like.sets,
    reps: like.reps,
    duration: like.duration,
    muscles: [...like.muscles],
    notes: ['Chosen by you during setup'],
  }
}

const FILTER_TAGS: Record<Exclude<EquipmentFilter, 'all'>, EquipmentTag[]> = {
  dumbbell: ['dumbbell', 'kettlebell'],
  machine: ['machine', 'cable', 'smith'],
  barbell: ['barbell'],
  bodyweight: ['bodyweight'],
}

function matchesFilter(exercise: CatalogueExercise, filter: EquipmentFilter): boolean {
  if (filter === 'all') return true
  return exercise.equipment.some((tag) => FILTER_TAGS[filter].includes(tag))
}

/**
 * Catalogue alternatives for an exercise, best match first: same movement as the
 * current exercise, then muscle overlap. Anything already in the plan or rejected is left out.
 */
export function replacementOptions(
  plan: ProgramDocument,
  current: ProgramExercise,
  edits: ExerciseEdit[],
  filter: EquipmentFilter,
): CatalogueExercise[] {
  const inPlan = new Set(
    Object.values(plan.workouts).flatMap((w) => w.exercises.map((e) => norm(e.name))),
  )
  const rejected = rejectedNames(edits)
  const same = EXERCISE_CATALOGUE.find((e) => norm(e.name) === norm(current.name))
  const muscles = new Set(current.muscles.map(norm))
  const primary = current.muscles[0] ? norm(current.muscles[0]) : ''

  const scored = EXERCISE_CATALOGUE.filter(
    (e) => !inPlan.has(norm(e.name)) && !rejected.has(norm(e.name)) && matchesFilter(e, filter),
  ).map((e) => {
    const overlap = e.muscles.filter((m) => muscles.has(norm(m))).length
    const primaryMatch = Boolean(primary) && e.muscles.some((m) => norm(m) === primary)
    const sameGroup = Boolean(same) && e.swapGroup === same!.swapGroup
    const samePattern = Boolean(same) && e.pattern === same!.pattern
    let score = overlap * 10
    if (primaryMatch) score += 30
    if (sameGroup) score += 100
    else if (samePattern) score += 40
    // A secondary-muscle match alone is not a real substitute.
    const eligible = primaryMatch || sameGroup || samePattern
    return { exercise: e, score: eligible ? score : 0, overlap }
  })

  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.exercise.name.localeCompare(b.exercise.name))
    .map((s) => s.exercise)
}
