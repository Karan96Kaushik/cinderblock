import { evaluateCoachReply, type CoachOutcome } from '../../../lib/ai-chat/coach-outcome'
import {
  coachReplyJsonSchema,
  normalizeCoachReplyDraft,
  parseCoachReply,
  type CoachReply,
} from '../../../lib/ai-chat/coach-reply'
import type { AiChatMode, ChatTurn } from '../../../lib/ai-chat/parse-sentinels'
import { isLastingProfileUpdate } from '../../../lib/profile/training-profile'
import { requestStructuredJson } from '../../../lib/cerebras/structured'
import { validateProgramDocument, type ProgramDocument } from '../../../lib/program-json'
import type { VertexClient } from '../../../lib/vertex/client'
import { buildCoachSystemPrompt, buildCorrectionPrompt } from './prompts'

/** Skip the correction call when the first one was this slow (the Lambda stops at 180s). */
const MAX_FIRST_CALL_MS = 75_000

export type CoachAgentResult = {
  reply: CoachReply
  /** Null when the program could not be read, so the edits were not checked here. */
  outcome: CoachOutcome['status'] | null
  retried: boolean
  retryError?: unknown
}

export async function requestCoachReply(args: {
  client: VertexClient
  mode: AiChatMode
  userPayload: string
  userMessage: string
  recentTurns?: ChatTurn[]
  programJson: string | null
}): Promise<CoachAgentResult> {
  async function ask(prompt: string) {
    const result = await requestStructuredJson<Record<string, unknown>>({
      client: args.client,
      temperature: 0.35,
      reasoningEffort: 'medium',
      schemaName: 'coach_reply_v2',
      schema: coachReplyJsonSchema as unknown as Record<string, unknown>,
      context: buildCoachSystemPrompt(args.mode),
      prompt,
    })
    const profileUpdate = isLastingProfileUpdate(result.data.profileUpdate, args.userMessage)
      ? result.data.profileUpdate
      : null
    return {
      raw: result.raw,
      reply: parseCoachReply(normalizeCoachReplyDraft({ ...result.data, profileUpdate })),
    }
  }

  const program = readProgram(args.programJson)
  const evaluate = (reply: CoachReply) =>
    program
      ? evaluateCoachReply({
          mode: args.mode,
          userMessage: args.userMessage,
          recentTurns: args.recentTurns,
          program,
          reply,
        })
      : null

  const startedAt = Date.now()
  const first = await ask(args.userPayload)
  const outcome = evaluate(first.reply)
  const problem = outcome ? describeProblem(outcome, first.reply) : null
  if (!problem || Date.now() - startedAt > MAX_FIRST_CALL_MS) {
    return { reply: first.reply, outcome: outcome?.status ?? null, retried: false }
  }

  try {
    const second = await ask(buildCorrectionPrompt(args.userPayload, first.raw, problem))
    const corrected = evaluate(second.reply)?.status ?? null
    // A draft that misses part of the request still beats one that cannot be used.
    if (outcome?.status === 'applied' && corrected !== 'applied' && corrected !== 'needs_answer') {
      return { reply: first.reply, outcome: outcome.status, retried: true }
    }
    return { reply: second.reply, outcome: corrected, retried: true }
  } catch (retryError) {
    // The app re-checks every reply, so the first one is still safe to return.
    return { reply: first.reply, outcome: outcome?.status ?? null, retried: true, retryError }
  }
}

function describeProblem(outcome: CoachOutcome, reply: CoachReply): string | null {
  if (outcome.status === 'rejected') return outcome.reason
  if (outcome.status === 'applied' && outcome.skipped.length > 0) {
    return `Some edits had to be left out:\n${outcome.skipped.join('\n')}\nFix the names, and drop anything the user did not ask for or said to leave alone.`
  }
  if (outcome.status === 'applied' && outcome.unmet.length > 0) {
    return `The edits do not give the user what they explicitly asked for: ${outcome.unmet.join('; ')}. Follow the request exactly. If you have a reservation, put it in concern instead of changing the request.`
  }
  if (outcome.status === 'declined' && reply.changes.length > 0) {
    return 'The user said no or thanks and did not ask for a change. Use intent "question", changes: [] and a short acknowledgement with no question.'
  }
  if (outcome.status === 'needs_confirmation') {
    if (outcome.about === 'days') {
      return `These edits change the week from ${outcome.from} to ${outcome.to} training days, which the user did not ask for. Keep exactly ${outcome.from} training days.`
    }
    if (outcome.about === 'keep_plan') {
      return 'The user said not to change anything. Answer in say with intent "question" and changes: [].'
    }
    if (outcome.about === 'question') {
      return 'The user asked a question, but you listed changes. Answer it in say with intent "question" and changes: []. If a change would help, offer it in one short question.'
    }
    // A reply that already just acknowledges is fine as it is.
    if (reply.intent === 'information' && reply.changes.length === 0) return null
    return 'The user only shared information and did not ask for a change. Use intent "information" and changes: []. In say, acknowledge it and ask whether to change the plan around it.'
  }
  if (outcome.status === 'missing_changes') {
    return 'You classified this as an edit but listed no changes that alter the plan. If you are declining or only giving advice, use intent "question".'
  }
  if (outcome.status === 'no_changes' && outcome.unbacked) {
    return [
      outcome.unbacked.includes('edit_claim') &&
        'say claims an edit was made, but changes is empty. List the edits or drop the claim.',
      outcome.unbacked.includes('wrong_split') &&
        'You named a split the plan does not follow. Describe the actual week given in the payload.',
    ]
      .filter(Boolean)
      .join('\n')
  }
  return null
}

export function readProgram(json: string | null): ProgramDocument | null {
  if (!json) return null
  try {
    const result = validateProgramDocument(JSON.parse(json))
    return result.ok ? result.data : null
  } catch {
    return null
  }
}
