import type { ProgramDocument } from '../program-json'
import { applyPlanChangeOps } from './apply-plan-ops'
import { MAX_CHIP_LABEL, normalizeChips, type CoachChip } from './chips'
import type { CoachReply, PlanChangeOp } from './coach-reply'
import {
  claimsEdit,
  countTrainingDays,
  describeAppliedEdits,
  describeWeek,
  scheduledWorkouts,
  explanationOnly,
  missedSplit,
  misdescribesPlan,
} from './coach-summary'
import { explicitRequests, findContradiction, unmetRequests } from './explicit-requests'
import {
  answersClarification,
  ASKED_NOTE,
  askedForDays,
  isPlainQuestion,
  isQuestion,
  isStatement,
  needsNoAction,
  statedWeekLength,
  wantsControl,
} from './message-kind'
import type { AiChatMode, ChatTurn } from './parse-sentinels'
import { formatPlanChangeOp } from './plan-diff'
import { checkOpsScope, keepsWholePlan, offLimitsOps } from './scope-ops'

/**
 * What actually happens to the plan when a coach reply is applied. The Lambda uses this to
 * let the model correct itself, and the app uses it to decide what to tell the user.
 * Relative imports only: this file is bundled into the ai-chat Lambda.
 */
export type CoachOutcome =
  /**
   * `ops` holds only the edits that changed something, `skipped` the edits left out and why,
   * and `unmet` what the user asked for and did not get.
   */
  | {
      status: 'applied'
      program: ProgramDocument
      ops: PlanChangeOp[]
      skipped: string[]
      unmet: string[]
    }
  /** The request is contradictory or unclear: nothing is edited until the user answers. */
  | { status: 'needs_answer'; clarification: NonNullable<CoachReply['needsClarification']> }
  /** The user said no or thanks, so the plan stays and nothing is asked again. */
  | { status: 'declined' }
  /** The user asked for something the app's own buttons do. */
  | { status: 'use_control'; control: 'undo' | 'save' }
  /** The user said to leave the plan alone, but the coach sent edits. */
  | { status: 'needs_confirmation'; about: 'keep_plan' }
  /** No edits and none expected: an answer, or a clarifying question. */
  | { status: 'no_changes'; unbacked?: UnbackedClaim[] }
  /** The user asked for an edit but the coach listed none, or none that change anything. */
  | { status: 'missing_changes' }
  /** The user shared something without asking for a change, so the coach checks first. */
  | { status: 'needs_confirmation'; about: 'information' }
  /** The coach answered a question but sent edits along with the answer. */
  | { status: 'needs_confirmation'; about: 'question'; isQuestion: boolean }
  /** The edits would change how many days they train, which they did not ask for. */
  | { status: 'needs_confirmation'; about: 'days'; from: number; to: number }
  | { status: 'rejected'; stage: 'scope' | 'apply'; reason: string }

/** Things the coach said that the plan does not support. */
export type UnbackedClaim = 'edit_claim' | 'wrong_split'

export function evaluateCoachReply(args: {
  mode: AiChatMode
  userMessage: string
  /** Conversation before this message. */
  recentTurns?: ChatTurn[]
  program: ProgramDocument
  reply: Pick<CoachReply, 'intent' | 'changes' | 'needsClarification'> &
    Partial<Pick<CoachReply, 'say' | 'detail' | 'requests'>>
}): CoachOutcome {
  const { mode, userMessage, program, reply, recentTurns = [] } = args

  if (mode === 'discuss' && needsNoAction(userMessage, recentTurns)) return { status: 'declined' }
  const control = mode === 'discuss' ? wantsControl(userMessage) : null
  if (control) return { status: 'use_control', control }
  if (reply.needsClarification && reply.changes.length > 0) {
    return { status: 'needs_answer', clarification: reply.needsClarification }
  }
  if (mode === 'discuss' && reply.intent !== 'question' && !reply.needsClarification) {
    const clarification = findContradiction(userMessage)
    if (clarification) return { status: 'needs_answer', clarification }
  }

  if (mode === 'discuss') {
    // The coach's own reading counts, but a plain statement never edits the plan even when
    // the coach misreads it as a request.
    const statement =
      isStatement(userMessage) &&
      !answersClarification(recentTurns) &&
      !(reply.needsClarification && reply.changes.length === 0)
    if (reply.intent === 'information' || statement) {
      return { status: 'needs_confirmation', about: 'information' }
    }
    if (reply.changes.length > 0 && keepsWholePlan(userMessage)) {
      return { status: 'needs_confirmation', about: 'keep_plan' }
    }
    if (reply.changes.length > 0 && isPlainQuestion(userMessage)) {
      return { status: 'needs_confirmation', about: 'question', isQuestion: true }
    }
  }

  if (reply.changes.length === 0) {
    const expectedEdit = reply.intent === 'edit' || reply.intent === 'restructure'
    if (expectedEdit && !reply.needsClarification) return { status: 'missing_changes' }

    const text = [reply.say, reply.detail].filter(Boolean).join('\n')
    const unbacked: UnbackedClaim[] = []
    if (claimsEdit(reply.say ?? '')) unbacked.push('edit_claim')
    if (misdescribesPlan(text, program)) unbacked.push('wrong_split')
    return unbacked.length > 0 ? { status: 'no_changes', unbacked } : { status: 'no_changes' }
  }

  const requests = explicitRequests(reply.requests, userMessage, recentTurns)
  // Meeting "5 chest exercises, legs on their own" means touching exercises nobody named.
  const reshapes = reply.intent === 'edit' && requests.some((request) => request.kind !== 'other')
  const kept = offLimitsOps(userMessage, reply.changes, program, reply.intent === 'restructure')
  const allowed = reply.changes.filter((op) => !kept.includes(op))
  const scope = checkOpsScope({
    mode,
    userMessage,
    changes: allowed,
    intent: reshapes ? 'restructure' : reply.intent,
    program,
    recentUserMessages: recentTurns
      .filter((turn) => turn.role === 'user')
      .slice(-3)
      .map((turn) => turn.content),
  })
  const describe = (op: PlanChangeOp) => formatPlanChangeOp(op, program, true)

  const skipped = kept.map((op) => `${describe(op)}. You asked me to leave this alone.`)
  let ops = allowed
  if (!scope.ok) {
    if (scope.kind === 'not_an_edit') {
      return { status: 'needs_confirmation', about: 'question', isQuestion: isQuestion(userMessage) }
    }
    if (scope.kind === 'too_many') {
      return { status: 'rejected', stage: 'scope', reason: scope.reason }
    }
    skipped.push(...scope.extraOps.map((op) => `${describe(op)}. You didn't ask for this.`))
    ops = ops.filter((op) => !scope.extraOps.includes(op))
  }

  // Half a rebuilt week makes no sense, but separate tweaks stand on their own.
  const allOrNothing = reply.intent === 'restructure' || mode === 'create'
  let applied = applyPlanChangeOps(program, ops)
  while (!applied.ok) {
    const index = applied.failedAt
    const op = index === undefined ? undefined : ops[index]
    const detail = applied.issues.map((issue) => issue.message).join('\n')
    const failure = op ? `${describe(op)}. ${detail}` : detail
    if (!op || allOrNothing || ops.length === 1) {
      return { status: 'rejected', stage: 'apply', reason: [...skipped, failure].join('\n') }
    }
    skipped.push(failure)
    ops = ops.filter((_, i) => i !== index)
    applied = applyPlanChangeOps(program, ops)
  }
  // Individual edits can cancel out (swap A for B, then back), so compare the whole plan too.
  if (
    applied.applied.length === 0 ||
    JSON.stringify(applied.program) === JSON.stringify(program)
  ) {
    return skipped.length > 0
      ? { status: 'rejected', stage: 'apply', reason: skipped.join('\n') }
      : { status: 'missing_changes' }
  }
  const from = countTrainingDays(program)
  const to = countTrainingDays(applied.program)
  if (mode !== 'create' && from !== to && !askedForDays(userMessage, recentTurns, to)) {
    return { status: 'needs_confirmation', about: 'days', from, to }
  }
  return {
    status: 'applied',
    program: applied.program,
    ops: applied.applied,
    skipped,
    unmet: [
      ...unmetRequests(applied.program, requests),
      ...unmetWeek(userMessage, program, applied.program, reply),
    ],
  }
}

/** Ways the finished week differs from the one asked for. */
function unmetWeek(
  message: string,
  before: ProgramDocument,
  after: ProgramDocument,
  reply: Pick<CoachReply, 'intent' | 'changes'>,
): string[] {
  const unmet: string[] = []
  const emptyBefore = scheduledWorkouts(before).filter((item) => item.exercises.length === 0)
  for (const { name, exercises } of scheduledWorkouts(after)) {
    if (exercises.length === 0 && !emptyBefore.some((item) => item.name === name)) {
      unmet.push(`${name} has no exercises left but is still in your week`)
    }
  }
  if (reply.intent === 'restructure' || reply.changes.some((op) => op.op === 'schedule')) {
    const wanted = statedWeekLength(message)
    const days = countTrainingDays(after)
    if (wanted !== null && wanted !== days) {
      unmet.push(`it has ${days} training day${days === 1 ? '' : 's'}, and you asked for ${wanted}`)
    }
  }
  const split = reply.intent === 'restructure' ? missedSplit(message, after) : null
  if (split) unmet.push(`the week doesn't follow the ${split} you asked for`)
  return unmet
}

/** What happened to the edits in a reply. Absent when there were none to make. */
export type EditState = 'applied' | 'partial' | 'blocked'

export type PresentedReply = {
  content: string
  editState?: EditState
  /** The coach's reservation about a request it carried out. */
  advice?: string
  detail?: string
  /** What was left out or corrected, shown inside the same reply. */
  note?: string
  /** Replaces the coach's suggestions when the app is waiting for a yes or no. */
  chips?: CoachChip[]
  clarification?: CoachReply['needsClarification']
}

/** Drops the lists of valid names, which are there for the coach. */
function forUser(reason: string): string {
  return reason.replace(/ (?:Exercises there|Workouts): [^\n]*/g, '')
}

const bullets = (lines: string[]) => lines.map((line) => `- ${line}`).join('\n')

const perWeek = (days: number) => `${days} day${days === 1 ? '' : 's'} a week`

/**
 * What the user reads. For anything that touches the plan the app writes the message from
 * what really happened; the coach's own words are only used for answers.
 */
export function presentCoachReply(
  outcome: CoachOutcome,
  reply: Pick<CoachReply, 'say' | 'detail'> &
    Partial<Pick<CoachReply, 'changes' | 'chips' | 'concern' | 'needsClarification'>>,
  programBefore: ProgramDocument,
): PresentedReply {
  // Edits that came with the reply but are waiting on the user.
  const held: EditState | undefined = reply.changes?.length ? 'blocked' : undefined
  switch (outcome.status) {
    case 'applied': {
      const advice = explanationOnly(reply.concern?.advice, outcome.program)
      const alternative = advice ? reply.concern?.alternative?.trim() : undefined
      const fitsChip = alternative !== undefined && alternative.length <= MAX_CHIP_LABEL
      return {
        content: describeAppliedEdits(outcome.program, outcome.ops, programBefore),
        editState: outcome.skipped.length > 0 || outcome.unmet.length > 0 ? 'partial' : 'applied',
        advice: advice && alternative && !fitsChip ? `${advice} Another option: ${alternative}` : advice,
        detail: explanationOnly(reply.detail, outcome.program),
        chips:
          alternative && fitsChip
            ? normalizeChips([{ label: alternative, action: 'send' }, ...(reply.chips ?? [])])
            : undefined,
        note:
          [
            outcome.skipped.length > 0 && `I left out:\n${bullets(outcome.skipped.map(forUser))}`,
            outcome.unmet.length > 0 &&
              `This draft doesn't fully match what you asked for: ${outcome.unmet.join('; ')}.`,
          ]
            .filter(Boolean)
            .join('\n\n') || undefined,
      }
    }
    case 'declined': {
      const say = reply.say.trim()
      const usable =
        !reply.changes?.length &&
        say !== '' &&
        !say.includes('?') &&
        !claimsEdit(say) &&
        !misdescribesPlan(say, programBefore)
      return { content: usable ? say : "No problem. I've left your plan as it is.", chips: [] }
    }
    case 'use_control':
      return {
        content:
          outcome.control === 'save'
            ? 'Tap Save below the chat to keep your draft. The button appears when you have edits that are not saved yet.'
            : "Tap Undo next to the edit you want to reverse. If it's already saved, you can go back to an earlier version from the version history, which is in the details of any past workout.",
        chips: [],
      }
    case 'needs_answer':
      return {
        content: 'One quick question before I change anything.',
        editState: held,
        clarification: outcome.clarification,
        chips: [],
      }
    case 'rejected':
      return {
        content: `I couldn't make that change, so nothing in your plan was changed.\n\n${forUser(outcome.reason)}`,
        editState: 'blocked',
      }
    case 'needs_confirmation': {
      if (outcome.about === 'days') {
        const { from, to } = outcome
        return {
          content: `That would change your training from ${from} to ${perWeek(to)}, which you didn't ask for, so I haven't changed anything. Do you want to switch to ${perWeek(to)}?`,
          editState: 'blocked',
          chips: [
            { label: `Yes, make it ${perWeek(to)}`, action: 'send' },
            { label: `No, keep ${perWeek(from)}`, action: 'send' },
          ],
        }
      }
      if (outcome.about === 'question' || outcome.about === 'keep_plan') {
        const answer = [reply.say, reply.detail]
          .map((text) => explanationOnly(text, programBefore))
          .filter(Boolean)
          .join('\n\n')
        const why =
          outcome.about === 'keep_plan'
            ? 'You asked me not to change anything, so I left your plan as it is.'
            : outcome.isQuestion
              ? 'You asked a question, so I left your plan as it is.'
              : "I wasn't sure you wanted a change, so I left your plan as it is."
        if (outcome.about === 'keep_plan') {
          return {
            content: [answer, why].filter(Boolean).join('\n\n'),
            editState: 'blocked',
            chips: [],
          }
        }
        return {
          content: [answer, `${why} Want me to make a change?`].filter(Boolean).join('\n\n'),
          editState: 'blocked',
          chips: [
            { label: 'Yes, make the change', action: 'send' },
            { label: 'No, leave it as it is', action: 'send' },
          ],
        }
      }
      // The coach's words are only safe to show if it did not go ahead with edits anyway.
      const usable =
        !reply.changes?.length &&
        reply.say.trim() !== '' &&
        !claimsEdit(reply.say) &&
        !misdescribesPlan(reply.say, programBefore)
      const say = usable ? reply.say.trim() : "Thanks, noted. I haven't changed your plan."
      return {
        content: say.includes('?') ? say : `${say} Want me to restructure around that?`,
        detail: usable ? reply.detail : undefined,
        editState: held,
        chips: [
          { label: 'Yes, update my plan', action: 'send' },
          { label: 'No, leave it as it is', action: 'send' },
        ],
      }
    }
    case 'missing_changes':
      return {
        content:
          "I didn't make any changes to your plan. Tell me which workout or exercise to change and I'll try again.",
        editState: 'blocked',
      }
    default: {
      const notes: string[] = []
      if (outcome.unbacked?.includes('edit_claim')) {
        notes.push('No changes were made to your plan in this reply.')
      }
      if (outcome.unbacked?.includes('wrong_split')) {
        notes.push(`Correction: your plan doesn't follow that split. It has ${describeWeek(programBefore)}.`)
      }
      return {
        content: reply.say,
        detail: reply.detail,
        note: notes.join(' ') || undefined,
        clarification: reply.needsClarification,
      }
    }
  }
}

/** Conversation history entry that tells the coach what really happened to its edits. */
export function noteOutcome(shown: PresentedReply, outcome: CoachOutcome): string {
  return [
    shown.content,
    shown.advice && `Advice: ${shown.advice}`,
    outcome.status === 'applied' &&
      `[App note: ${shown.editState === 'partial' ? 'partly applied' : 'applied'} to the unsaved draft.]`,
    outcome.status === 'needs_confirmation' && '[App note: nothing changed; waiting for a yes or no.]',
    shown.note && `[App note: ${shown.note}]`,
    shown.clarification && `${ASKED_NOTE} ${shown.clarification.question}]`,
  ]
    .filter(Boolean)
    .join('\n')
}
