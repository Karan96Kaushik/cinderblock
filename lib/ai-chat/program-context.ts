import type { ProgramDocument } from '../program-json'
import { workoutsInOrder } from '../program-json/week'

/** Compact JSON context sent to the coach Lambda, with workouts in schedule order. */
export function programToCoachContext(program: ProgramDocument): string {
  return JSON.stringify({ ...program, workouts: Object.fromEntries(workoutsInOrder(program)) })
}
