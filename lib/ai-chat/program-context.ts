import type { ProgramDocument } from '../program-json'

/** Compact JSON context sent to the coach Lambda. */
export function programToCoachContext(program: ProgramDocument): string {
  return JSON.stringify(program)
}