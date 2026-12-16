import type { ProgramDocument } from '../program-json'
import { DAY_KEYS, dayName, workoutDays, workoutsInOrder } from '../program-json/week'
import { OTHER_DAY, resolveWorkoutKey } from './apply-plan-ops'
import type { PlanChangeOp } from './coach-reply'

/**
 * Plain facts about the plan, worked out by the app rather than written by the model.
 * Relative imports only: this file is bundled into the ai-chat Lambda.
 */

/** The week split into lifting days and days with only a run or another activity. */
function activeDays(program: ProgramDocument): { training: string[]; other: string[] } {
  const lifting = new Set(Object.keys(program.workouts).flatMap((key) => workoutDays(program, key)))
  const training: string[] = []
  const other: string[] = []
  for (const day of DAY_KEYS) {
    const name = program.schedule[day].trim()
    if (!name || /^rest\b/i.test(name)) continue
    const list = !lifting.has(day) && OTHER_DAY.test(name) ? other : training
    list.push(`${name} on ${dayName(day)}`)
  }
  return { training, other }
}

/** Workouts that appear in the week, including inside labels such as "Upper A + Run". */
export function scheduledWorkouts(program: ProgramDocument): Array<ProgramDocument['workouts'][string]> {
  return workoutsInOrder(program)
    .filter(([key]) => workoutDays(program, key).length > 0)
    .map(([, workout]) => workout)
}

export function countTrainingDays(program: ProgramDocument): number {
  return activeDays(program).training.length
}

/** "4 training days: Push A on Monday, Pull A on Tuesday…, plus Run on Wednesday" */
export function describeWeek(program: ProgramDocument): string {
  const { training, other } = activeDays(program)
  const days =
    training.length === 0
      ? 'no training days'
      : `${training.length} training day${training.length === 1 ? '' : 's'}: ${training.join(', ')}`
  return other.length === 0 ? days : `${days}, plus ${joinList(other)}`
}

function joinList(items: string[]): string {
  if (items.length < 2) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

const OP_NOUNS: Array<[PlanChangeOp['op'], string, string]> = [
  ['swap', 'swap', 'swaps'],
  ['set', 'change to sets or reps', 'changes to sets or reps'],
  ['add', 'added exercise', 'added exercises'],
  ['remove', 'removed exercise', 'removed exercises'],
  ['schedule', 'schedule change', 'schedule changes'],
]

/** The coach's message for an edit, built only from edits that were applied. */
export function describeAppliedEdits(program: ProgramDocument, ops: PlanChangeOp[]): string {
  if (ops.length === 0) return 'All of these edits are undone, so this reply changes nothing.'

  const counts = OP_NOUNS.flatMap(([op, one, many]) => {
    const count = ops.filter((item) => item.op === op).length
    return count === 0 ? [] : [`${count} ${count === 1 ? one : many}`]
  })
  const week = workoutsInOrder(program).map(([, workout]) => workout.name)
  const workouts = [
    ...new Set(
      ops
        .filter((op) => op.op !== 'schedule')
        .map((op) => program.workouts[resolveWorkoutKey(program, op.workout) ?? '']?.name ?? op.workout),
    ),
  ].sort((a, b) => week.indexOf(a) - week.indexOf(b))
  const where =
    workouts.length === 0
      ? ''
      : workouts.length <= 3
        ? ` in ${joinList(workouts)}`
        : ` across ${workouts.length} workouts`
  // "1 swap in Push A and 2 schedule changes" reads wrongly if the place comes last.
  const scheduled = ops.some((op) => op.op === 'schedule')
  const exerciseCounts = scheduled ? counts.slice(0, -1) : counts
  const parts = [
    ...(exerciseCounts.length > 0 ? [`${joinList(exerciseCounts)}${where}`] : []),
    ...(scheduled ? [counts[counts.length - 1]!] : []),
  ]

  const message = `I've drafted ${parts.join(', plus ')}.`
  return scheduled ? `${message} Your week would be ${describeWeek(program)}.` : message
}

const SPLITS: Array<{ name: RegExp; days: RegExp[] }> = [
  {
    name: /\bupper(\s+body)?[\s/&,+-]*(and\s+)?lower(\s+body)?\b/i,
    days: [/\bupper/i, /\blower/i],
  },
  {
    name: /\bpush[\s/&,+-]*(and\s+)?pull[\s/&,+-]*(and\s+)?legs?\b|\bPPL\b/i,
    days: [/\bpush/i, /\bpull/i, /\bleg/i],
  },
  { name: /\bfull[\s-]?body\s+(split|plan|program(me)?|routine)\b/i, days: [/\bfull[\s-]?body/i] },
]

/** True when the text names a well-known split that the scheduled workouts do not follow. */
export function namesWrongSplit(text: string, program: ProgramDocument): boolean {
  const workoutNames = Object.values(program.workouts).map((workout) => workout.name.toLowerCase())
  const days = DAY_KEYS.map((day) => program.schedule[day]).filter((value) =>
    workoutNames.some((name) => name && value.toLowerCase().includes(name)),
  )
  return SPLITS.some(
    ({ name, days: expected }) =>
      name.test(text) &&
      !(
        expected.every((pattern) => days.some((day) => pattern.test(day))) &&
        days.every((day) => expected.some((pattern) => pattern.test(day)))
      ),
  )
}

/** The split a request names when the finished week is something else. */
export function missedSplit(message: string, program: ProgramDocument): string | null {
  // "From PPL to full body" names two, so it is unclear which one is wanted.
  const named = SPLITS.flatMap(({ name }) => message.match(name)?.[0] ?? [])
  if (named.length !== 1 || /\b(?:from|instead of|off|not|no more|stop)\b/i.test(message)) return null
  return namesWrongSplit(message, program) ? named[0]! : null
}

const CLAIMS_EDIT =
  /\b(I|we)(['’]ve| have)?\s+(also |now |just )?(updated|changed|swapped|replaced|added|removed|moved|adjusted|restructured|reorgani[sz]ed|rebuilt|drafted|lined up|switched|increased|reduced|made|set|scheduled)\b|\b(your|the) (plan|routine|program(me)?|week|split) (is now|now|has been)\b/i

const DESCRIBES_PLAN =
  /\b(your|this|the) (current |existing )?(plan|routine|program(me)?|week|split|schedule)( here)? (is|uses|follows|has|runs)\b|\byou(['’]re| are) (on|running|following|doing)\b/i

export function claimsEdit(text: string): boolean {
  return CLAIMS_EDIT.test(text)
}

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+|\n+/).filter((part) => part.trim())
}

/** "Your plan is an Upper/Lower split" when it is not. Suggestions and comparisons are fine. */
export function misdescribesPlan(text: string, program: ProgramDocument): boolean {
  return sentences(text).some(
    (sentence) => DESCRIBES_PLAN.test(sentence) && namesWrongSplit(sentence, program),
  )
}

/**
 * The model's explanation beside applied edits, without sentences that restate the edits or
 * name a split the plan does not follow. Those facts come from {@link describeAppliedEdits}.
 */
export function explanationOnly(
  text: string | undefined,
  program: ProgramDocument,
): string | undefined {
  if (!text) return undefined
  const kept = text
    .split('\n')
    .map((line) =>
      sentences(line)
        .filter((sentence) => !claimsEdit(sentence) && !namesWrongSplit(sentence, program))
        .join(' '),
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return kept || undefined
}
