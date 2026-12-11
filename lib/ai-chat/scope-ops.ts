import type { PlanChangeOp } from './coach-reply'
import type { AiChatMode } from './parse-sentinels'

export type ScopeOpsResult =
  | { ok: true }
  | { ok: false; reason: string; extraChanges: string[] }

/**
 * Words that signal the user wants the plan changed. Deliberately broad: a wrongly allowed
 * edit only lands in the unsaved draft (Revert and Save still gate it), while a wrongly
 * blocked edit throws away a request the user plainly made.
 */
const EDIT_INTENT =
  /\b(change|swap|replace|switch|substitute|add|include|remove|delete|drop|cut|skip|update|create|build|rewrite|rework|redo|increase|decrease|reduce|raise|lower|boost|bump|adjust|tweak|modify|edit|fix|move|rename|shorten|lengthen|make|set|put|give|fit|harder|easier|heavier|lighter|tougher|challenging|intense|intensity|volume|more|less|fewer|too (easy|hard|long|short|much|little))\b/i

/** True when the message asks for (or invites) a change to the plan. */
export function hasEditIntent(message: string): boolean {
  return EDIT_INTENT.test(message)
}

/** General requests ("make it harder", "my knee hurts") may touch many exercises, within reason. */
const MAX_GENERAL_CHANGES = 12

/**
 * Deterministic scope check: ops must not exceed what the user asked for.
 * Replaces LLM scope judge for structured coach turns when ops are explicit.
 */
export function checkOpsScope(args: {
  mode: AiChatMode
  userMessage: string
  changes: PlanChangeOp[]
  /** Recent user messages for save-time breadth check. */
  recentUserMessages?: string[]
}): ScopeOpsResult {
  if (args.changes.length === 0) {
    return { ok: true }
  }

  if (args.mode === 'discuss' && !hasEditIntent(args.userMessage)) {
    return {
      ok: false,
      reason:
        'This looked like a question, but the coach tried to change your plan. Ask explicitly if you want an edit.',
      extraChanges: args.changes.map((op) => formatOpLine(op)),
    }
  }

  const corpus = [
    args.userMessage,
    ...(args.recentUserMessages ?? []).slice(-4),
  ]
    .join(' ')
    .toLowerCase()

  const extras: string[] = []
  let anyMentioned = false

  for (const op of args.changes) {
    if (op.op === 'schedule') {
      const day = op.day ?? ''
      const workout = (op.scheduleWorkout ?? op.to ?? '').toLowerCase()
      if (day && !corpus.includes(day.toLowerCase()) && workout && !corpus.includes(workout)) {
        extras.push(formatOpLine(op))
        continue
      }
    }

    const names = [
      op.workout,
      op.exercise,
      op.from,
      op.to,
      op.scheduleWorkout,
    ]
      .filter((value): value is string => Boolean(value))
      .map((value) => value.toLowerCase())

    const mentioned = names.some((name) => tokenMentioned(corpus, name))
    if (mentioned) anyMentioned = true
    if (!mentioned && op.op !== 'add' && args.mode !== 'create') {
      extras.push(formatOpLine(op))
    }
  }

  if (args.mode === 'discuss') {
    // Targeted request ("swap the row machine"): the coach should touch only what was named.
    // General request (nothing it changed was named): it has to pick the exercises itself.
    if (anyMentioned && extras.length > 0) {
      return {
        ok: false,
        reason: 'Some changes were not clearly tied to your request.',
        extraChanges: extras,
      }
    }
    if (!anyMentioned && args.changes.length > MAX_GENERAL_CHANGES) {
      return {
        ok: false,
        reason: 'Too many changes at once. Try a smaller edit.',
        extraChanges: args.changes.slice(0, 8).map((op) => formatOpLine(op)),
      }
    }
    return { ok: true }
  }

  if (extras.length > 3) {
    return {
      ok: false,
      reason: 'Too many changes at once — try a smaller edit.',
      extraChanges: extras.slice(0, 8),
    }
  }

  return { ok: true }
}

function tokenMentioned(corpus: string, token: string): boolean {
  if (!token) return false
  if (corpus.includes(token)) return true
  const words = token.split(/\s+/).filter((w) => w.length > 2)
  if (words.length === 0) return false
  const hits = words.filter((word) => corpus.includes(word))
  return hits.length >= Math.max(1, Math.ceil(words.length * 0.5))
}

function formatOpLine(op: PlanChangeOp): string {
  switch (op.op) {
    case 'swap':
      return `${op.workout}: swap ${op.from ?? op.exercise ?? '?'} → ${op.to ?? '?'}`
    case 'set':
      return `${op.workout}: set ${op.exercise ?? '?'}`
    case 'add':
      return `${op.workout}: add ${op.exercise ?? '?'}`
    case 'remove':
      return `${op.workout}: remove ${op.exercise ?? '?'}`
    case 'schedule':
      return `schedule ${op.day ?? '?'} → ${op.scheduleWorkout ?? op.to ?? '?'}`
    default:
      return `${op.op} on ${op.workout}`
  }
}