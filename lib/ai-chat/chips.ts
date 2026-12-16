/**
 * Coach reply chips. A chip either sends its label as the next message, or runs a
 * local action (save, view plan) straight away without another model call.
 * Undo is not a chip: each edit in the list has its own.
 * Relative imports only: this file is bundled into the ai-chat Lambda.
 */

export const COACH_CHIP_ACTIONS = ['send', 'save', 'view_plan'] as const
export type CoachChipAction = (typeof COACH_CHIP_ACTIONS)[number]

export type CoachChip = {
  label: string
  action: CoachChipAction
}

const MAX_CHIPS = 4
export const MAX_CHIP_LABEL = 40

/** Infers the action for a plain-text chip (older Lambdas, or a model that skips the field). */
export function inferChipAction(label: string): CoachChipAction {
  const text = label.trim().toLowerCase()
  if (/^save\b/.test(text)) return 'save'
  if (/^(view|show|see|open)\b.*\b(plan|draft|program)\b/.test(text)) return 'view_plan'
  return 'send'
}

function isAction(value: unknown): value is CoachChipAction {
  return typeof value === 'string' && (COACH_CHIP_ACTIONS as readonly string[]).includes(value)
}

/** Accepts strings or {label, action} objects and returns clean, de-duplicated chips. */
export function normalizeChips(raw: unknown): CoachChip[] {
  if (!Array.isArray(raw)) return []
  const out: CoachChip[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    let label = ''
    let action: CoachChipAction | null = null
    if (typeof item === 'string') {
      label = item
    } else if (item && typeof item === 'object') {
      const row = item as { label?: unknown; action?: unknown }
      label = typeof row.label === 'string' ? row.label : ''
      action = isAction(row.action) ? row.action : null
    }
    label = label.trim().slice(0, MAX_CHIP_LABEL)
    // Coaches deployed before this change still suggest "Undo that".
    if (!label || /^(?:undo|revert)\b/i.test(label)) continue
    const key = label.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ label, action: action ?? inferChipAction(label) })
    if (out.length >= MAX_CHIPS) break
  }
  return out
}
