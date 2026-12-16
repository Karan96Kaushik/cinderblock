import type { ProgramDocument } from '../program-json'
import { applyPlanChangeOps } from './apply-plan-ops'
import type { PlanChangeCard } from './plan-diff'

export type ReplayResult =
  | { ok: true; program: ProgramDocument; changed: boolean }
  | { ok: false; message: string }

/**
 * The draft is the saved plan plus every unsaved edit that is switched on, in the order they
 * were made. Rebuilding it this way lets any edit be undone, not only the latest.
 */
export function replayEdits(saved: ProgramDocument, cards: PlanChangeCard[]): ReplayResult {
  const active = cards.filter((card) => card.accepted)
  if (active.length === 0) return { ok: true, program: structuredClone(saved), changed: false }

  const next = applyPlanChangeOps(saved, active.map((card) => card.op))
  if (!next.ok) {
    const blocked = next.failedAt === undefined ? undefined : active[next.failedAt]
    return {
      ok: false,
      message: blocked
        ? `"${blocked.label}" depends on another edit, so these can't be switched separately. Undo the later edit first, or redo the earlier one.`
        : "The plan wouldn't be valid with that change, so I left it as it is.",
    }
  }
  // Run the saved plan through the same step, so field order alone never counts as a change.
  const same = applyPlanChangeOps(saved, [])
  return {
    ok: true,
    program: next.program,
    changed: !same.ok || JSON.stringify(same.program) !== JSON.stringify(next.program),
  }
}
