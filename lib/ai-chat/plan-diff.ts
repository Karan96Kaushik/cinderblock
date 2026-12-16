import type { ProgramDocument } from '../program-json'
import { DAY_KEYS, dayName, workoutDays, workoutTitle } from '../program-json/week'
import { resolveWorkoutKey } from './apply-plan-ops'
import type { PlanChangeOp } from './coach-reply'

const DIFF_LINE_CAP = 80

const IGNORED_LINE_PREFIXES = [/^version:\s*/i]

export type PlanDiffSummary = {
  changed: boolean
  addedCount: number
  removedCount: number
  addedLines: string[]
  removedLines: string[]
}

function normalizeLine(line: string): string | null {
  const trimmed = line.trim()
  if (!trimmed) return null
  if (IGNORED_LINE_PREFIXES.some((pattern) => pattern.test(trimmed))) return null
  return trimmed
}

function lineSet(text: string): Set<string> {
  const lines = new Set<string>()
  for (const raw of text.split('\n')) {
    const line = normalizeLine(raw)
    if (line) lines.add(line)
  }
  return lines
}

/**
 * Set-of-lines diff for two plaintext plans. Ignores blank lines and the
 * Version: header so a restated plan with the same content is not a change.
 */
export function diffPlaintextPlans(previous: string, proposed: string): PlanDiffSummary {
  const before = lineSet(previous)
  const after = lineSet(proposed)
  const addedLines: string[] = []
  const removedLines: string[] = []

  for (const line of after) {
    if (!before.has(line)) addedLines.push(line)
  }
  for (const line of before) {
    if (!after.has(line)) removedLines.push(line)
  }

  return {
    changed: addedLines.length > 0 || removedLines.length > 0,
    addedCount: addedLines.length,
    removedCount: removedLines.length,
    addedLines,
    removedLines,
  }
}

export function formatPlanDiffForPrompt(diff: PlanDiffSummary): string {
  if (!diff.changed) return '(no material line-level changes)'

  const added = diff.addedLines.slice(0, DIFF_LINE_CAP)
  const removed = diff.removedLines.slice(0, DIFF_LINE_CAP)
  const parts = [
    `Added lines (${diff.addedCount}):`,
    added.length > 0 ? added.map((line) => `+ ${line}`).join('\n') : '(none)',
  ]

  if (diff.addedCount > added.length) {
    parts.push(`… ${diff.addedCount - added.length} more added lines omitted`)
  }

  parts.push(`Removed lines (${diff.removedCount}):`)
  parts.push(removed.length > 0 ? removed.map((line) => `- ${line}`).join('\n') : '(none)')

  if (diff.removedCount > removed.length) {
    parts.push(`… ${diff.removedCount - removed.length} more removed lines omitted`)
  }

  return parts.join('\n')
}

export type PlanChangeCard = {
  id: string
  op: PlanChangeOp
  label: string
  accepted: boolean
  /** Place in the week, for listing edits in schedule order. Edits apply in array order. */
  order: number
}

/** One card per edit, named after the plan as it is once the edits are in. */
export function planChangeCardsFromOps(
  ops: PlanChangeOp[],
  prefix: string,
  program: ProgramDocument,
): PlanChangeCard[] {
  return ops.map((op, index) => ({
    id: `${prefix}-${index}`,
    op,
    label: formatPlanChangeOp(op, program),
    accepted: true,
    order: weekPosition(op, program),
  }))
}

function weekPosition(op: PlanChangeOp, program: ProgramDocument): number {
  // A day's own change comes before the edits to its workout.
  if (op.op === 'schedule') return op.day ? DAY_KEYS.indexOf(op.day) : DAY_KEYS.length
  const key = resolveWorkoutKey(program, op.workout)
  const first = key && workoutDays(program, key)[0]
  return (first ? DAY_KEYS.indexOf(first) : DAY_KEYS.length) + 0.5
}

function newTarget(op: PlanChangeOp): string {
  const seconds = op.seconds && (/^\d+$/.test(op.seconds) ? `${op.seconds} seconds` : op.seconds)
  const amount = op.reps ?? op.duration ?? seconds
  if (op.sets !== undefined) {
    const sets = `${op.sets} set${op.sets === 1 ? '' : 's'}`
    return amount ? `${sets} of ${amount}` : sets
  }
  return op.reps && /^[\d\s–-]+$/.test(op.reps) ? `${op.reps} reps` : (amount ?? '')
}

/**
 * "Monday – Chest & Triceps: added Barbell Bench Press". Pass `asked` for edits that were
 * not made: "…: add Barbell Bench Press".
 */
export function formatPlanChangeOp(op: PlanChangeOp, program: ProgramDocument, asked = false): string {
  const verb = (done: string, todo: string) => (asked ? todo : done)
  if (op.op === 'schedule') {
    const target = op.scheduleWorkout ?? op.to ?? ''
    const key = resolveWorkoutKey(program, target)
    const workout = (key && program.workouts[key]!.name) || target || 'Rest'
    return `${op.day ? dayName(op.day) : 'Schedule'}: ${verb('changed', 'change')} to ${workout}`
  }

  const key = resolveWorkoutKey(program, op.workout)
  const where = key ? workoutTitle(program, key) : op.workout
  const exercise = op.exercise ?? op.from ?? 'an exercise'
  switch (op.op) {
    case 'swap':
      return `${where}: ${verb('swapped', 'swap')} ${op.from ?? exercise} for ${op.to ?? 'another exercise'}`
    case 'set': {
      const target = newTarget(op)
      return target
        ? `${where}: ${verb('changed', 'change')} ${exercise} to ${target}`
        : `${where}: ${verb('updated', 'update')} ${exercise}`
    }
    case 'add':
      return `${where}: ${verb('added', 'add')} ${exercise}`
    default:
      return `${where}: ${verb('removed', 'remove')} ${exercise}`
  }
}
