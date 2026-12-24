import type { APIGatewayProxyResultV2, Context, LambdaFunctionURLEvent } from 'aws-lambda'
import { createVertexClient, vertexConfigError } from '../../../lib/vertex/client'
import {
  AI_CHAT_MAX_MESSAGE_CHARS,
  AI_CHAT_MAX_PLAN_CONTEXT_CHARS,
  AI_CHAT_MAX_PROFILE_CONTEXT_CHARS,
  AI_CHAT_MAX_RECENT_TURNS,
  AI_CHAT_MAX_SCAN_CONTEXT_CHARS,
  AI_CHAT_MAX_SUMMARY_CHARS,
  AI_CHAT_MAX_TURN_CONTENT_CHARS,
  type AiChatMode,
  type ChatTurn,
} from '../../../lib/ai-chat/parse-sentinels'
import { json, jsonHeaders, parseJsonBody } from '../_shared/http'
import { createLogger } from '../_shared/logger'
import { checkRateLimit } from '../_shared/rateLimit'
import { verifySupabaseAuth } from '../_shared/verifySupabaseAuth'
import { describeWeek } from '../../../lib/ai-chat/coach-summary'
import { readProgram, requestCoachReply } from './agent'
import { buildCoachContext } from './prompts'

const log = createLogger('ai-chat')

type ChatRequest = {
  mode?: AiChatMode
  runningSummary?: string
  programContext?: string | null
  recentTurns?: ChatTurn[]
  newMessage?: string
  /** The user's body scans in plain text (lib/bca/coach-context). Absent when the app could not read them. */
  scanContext?: string | null
  /** The user's saved profile in plain text (lib/profile). Absent when the app could not read it. */
  profileContext?: string | null
  /** Legacy field name — same as programContext (plaintext plan). */
  currentPlanContext?: string | null
}

export const handler = async (
  event: LambdaFunctionURLEvent,
  context: Context,
): Promise<APIGatewayProxyResultV2> => {
  const startedAt = Date.now()
  const requestId = context.awsRequestId
  const method = event.requestContext.http.method.toUpperCase()
  const path = event.rawPath || '/'
  const base = { requestId, method, path }

  log.info('request.start', { ...base })

  try {
    if (method === 'OPTIONS') {
      return { statusCode: 204, headers: jsonHeaders }
    }

    if (method !== 'POST') {
      return json(405, { ok: false, error: 'Method not allowed' })
    }

    const authResult = await verifySupabaseAuth(event)
    if (!authResult.ok) {
      log.warn('auth.failed', {
        ...base,
        statusCode: authResult.failure.statusCode,
        error: authResult.failure.error,
      })
      return json(authResult.failure.statusCode, {
        ok: false,
        error: authResult.failure.error,
      })
    }

    const { user } = authResult.auth
    const rate = checkRateLimit(`chat:${user.id}`, { limit: 60, windowMs: 60 * 60 * 1000 })
    if (!rate.allowed) {
      return json(429, {
        ok: false,
        error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.`,
      })
    }

    const vertexError = vertexConfigError()
    if (vertexError) {
      return json(500, { ok: false, error: vertexError })
    }

    const body = parseJsonBody<ChatRequest>(event)
    const newMessage = body?.newMessage?.trim() ?? ''
    if (!newMessage) {
      return json(400, { ok: false, error: 'newMessage is required' })
    }
    if (newMessage.length > AI_CHAT_MAX_MESSAGE_CHARS) {
      return json(413, {
        ok: false,
        error: `Message is too long (max ${AI_CHAT_MAX_MESSAGE_CHARS} characters).`,
      })
    }

    const mode: AiChatMode =
      body?.mode === 'edit' || body?.mode === 'discuss' || body?.mode === 'create'
        ? body.mode
        : body?.mode === 'explain'
          ? 'discuss'
          : 'create'

    const recentTurns = Array.isArray(body?.recentTurns)
      ? body!.recentTurns!
          .filter(
            (turn): turn is ChatTurn =>
              !!turn &&
              (turn.role === 'user' || turn.role === 'assistant') &&
              typeof turn.content === 'string',
          )
          .slice(-AI_CHAT_MAX_RECENT_TURNS)
          .map((turn) => ({
            role: turn.role,
            content: turn.content.slice(0, AI_CHAT_MAX_TURN_CONTENT_CHARS),
          }))
      : []

    const runningSummary = (body?.runningSummary ?? '').slice(0, AI_CHAT_MAX_SUMMARY_CHARS)
    const rawProgram =
      typeof body?.programContext === 'string'
        ? body.programContext
        : typeof body?.currentPlanContext === 'string'
          ? body.currentPlanContext
          : null
    const programContext = rawProgram
      ? rawProgram.slice(0, AI_CHAT_MAX_PLAN_CONTEXT_CHARS)
      : null

    const client = createVertexClient({
      model: process.env.GOOGLE_VERTEX_MODEL?.trim() || undefined,
    })

    const scanContext =
      typeof body?.scanContext === 'string' && body.scanContext.trim()
        ? body.scanContext.trim().slice(0, AI_CHAT_MAX_SCAN_CONTEXT_CHARS)
        : null

    const profileContext =
      typeof body?.profileContext === 'string' && body.profileContext.trim()
        ? body.profileContext.trim().slice(0, AI_CHAT_MAX_PROFILE_CONTEXT_CHARS)
        : null

    const program = readProgram(rawProgram)
    const userPayload = buildCoachContext({
      actualWeek: program ? describeWeek(program) : null,
      runningSummary,
      programJson: programContext,
      bodyScans: scanContext,
      profile: profileContext,
      recentTurns,
      newMessage,
    })

    const { reply, outcome, retried, retryError } = await requestCoachReply({
      client,
      mode,
      userPayload,
      userMessage: newMessage,
      recentTurns,
      // Untruncated, so edits are checked against the whole program.
      programJson: rawProgram,
    })

    if (retryError) {
      log.errorWithCause('coach.retry_failed', retryError, { ...base })
    }

    log.info('request.done', {
      ...base,
      statusCode: 200,
      durationMs: Date.now() - startedAt,
      userId: user.id,
      mode,
      changeCount: reply.changes.length,
      intent: reply.intent,
      hasScans: scanContext !== null,
      hasProfile: profileContext !== null,
      suggestedProfileUpdate: reply.profileUpdate !== undefined,
      outcome,
      retried,
    })

    return json(200, { ok: true, reply })
  } catch (err) {
    log.errorWithCause('request.unhandled', err, {
      ...base,
      durationMs: Date.now() - startedAt,
    })
    return json(500, {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected server error',
    })
  }
}