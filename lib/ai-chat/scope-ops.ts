import type { PlanChangeOp } from './coach-reply'
import type { AiChatMode } from './parse-sentinels'

export type ScopeOpsResult =
  | { ok: true }
  | { ok: false; reason: string; extraChanges: string[] }

const CHANGE_VERB =
  /\b(change|swap|replace|add|remove|delete|update|create|build|rewrite|increase|decrease|drop|cut|edit|modify)\b/i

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

  if (args.mode === 'discuss' && !CHANGE_VERB.test(args.userMessage)) {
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
    if (!mentioned && op.op !== 'add' && args.mode !== 'create') {
      extras.push(formatOpLine(op))
    }
  }

  if (extras.length > 0 && args.mode === 'discuss') {
    return {
      ok: false,
      reason: 'Some changes were not clearly tied to your request.',
      extraChanges: extras,
    }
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