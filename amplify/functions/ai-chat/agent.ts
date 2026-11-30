import {
  coachReplyJsonSchema,
  normalizeCoachReplyDraft,
  parseCoachReply,
  type CoachReply,
} from '../../../lib/ai-chat/coach-reply'
import type { AiChatMode } from '../../../lib/ai-chat/parse-sentinels'
import { requestStructuredJson } from '../../../lib/cerebras/structured'
import type { VertexClient } from '../../../lib/vertex/client'
import { buildCoachContext, buildCoachSystemPrompt } from './prompts'

export async function requestCoachReply(args: {
  client: VertexClient
  mode: AiChatMode
  userPayload: string
}): Promise<CoachReply> {
  const result = await requestStructuredJson<Record<string, unknown>>({
    client: args.client,
    temperature: 0.35,
    schemaName: 'coach_reply_v2',
    schema: coachReplyJsonSchema as unknown as Record<string, unknown>,
    context: buildCoachSystemPrompt(args.mode),
    prompt: args.userPayload,
  })

  const normalized = normalizeCoachReplyDraft(result.data)
  return parseCoachReply(normalized)
}