import type { ProgramDocument } from '../program-json'
import { DAY_KEYS } from '../program-json/week'

/** Relative imports only: this file is bundled into the ai-chat Lambda. */

export const SPLITS: Array<{ name: RegExp; days: RegExp[] }> = [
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
