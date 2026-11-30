import type { APIGatewayProxyResultV2, Context, LambdaFunctionURLEvent } from 'aws-lambda'
import { createVertexClient, resolveVertexRequest, toApiModelId, vertexConfigError } from '../../../lib/vertex/client'
import { foodIdentifySchema, type FoodIdentifyResponse } from '../../../lib/nutrition/schema'
import { json, jsonHeaders, parseJsonBody } from '../_shared/http'
import { createLogger } from '../_shared/logger'
import { checkRateLimit } from '../_shared/rateLimit'
import { verifySupabaseAuth } from '../_shared/verifySupabaseAuth'

const log = createLogger('ai-food-log')

const SYSTEM = `You identify foods on a plate or from a short description for a nutrition log.
Return Indian and international foods with realistic gram estimates per item.
Prefer common portion sizes (one roti ~40g, one cup rice ~150g cooked).
Set confidence 0.0–1.0 based on certainty. Use meal_hint when obvious.`

type FoodLogRequest = {
  mode?: 'text' | 'photo'
  text?: string
  imageBase64?: string
  imageMime?: string
}

function endpointFor(project: string): string {
  return `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(project)}/locations/global/endpoints/openapi/chat/completions`
}

async function identifyFoods(args: FoodLogRequest): Promise<FoodLogResponse> {
  const mode = args.mode === 'photo' ? 'photo' : 'text'
  const model =
    toApiModelId(process.env.GOOGLE_VERTEX_MODEL?.trim() || 'gemini-3.6-flash') || 'google/gemini-3.6-flash'

  const auth = await resolveVertexRequest()
  const url = endpointFor(auth.projectId)

  const userContent: unknown =
    mode === 'photo' && args.imageBase64
      ? [
          { type: 'text', text: 'Identify each distinct food and estimate grams per item.' },
          {
            type: 'image_url',
            image_url: {
              url: `data:${args.imageMime || 'image/jpeg'};base64,${args.imageBase64}`,
            },
          },
        ]
      : `Meal description:\n${(args.text || '').trim() || '(empty)'}`

  const body = {
    model,
    temperature: 0.2,
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: userContent },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: 'food_identify',
        strict: true,
        schema: foodIdentifySchema,
      },
    },
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth.headers },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  let payload: { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string } }
  try {
    payload = text ? JSON.parse(text) : {}
  } catch {
    throw new Error(`Vertex returned non-JSON (${response.status})`)
  }
  if (!response.ok) {
    throw new Error(payload.error?.message || `Vertex failed (${response.status})`)
  }
  const content = payload.choices?.[0]?.message?.content
  if (!content) throw new Error('Empty model response')
  const parsed = JSON.parse(content) as FoodIdentifyResponse
  return { ok: true, result: parsed }
}

type FoodLogResponse =
  | { ok: true; result: FoodIdentifyResponse }
  | { ok: false; error: string }

export const handler = async (
  event: LambdaFunctionURLEvent,
  context: Context,
): Promise<APIGatewayProxyResultV2> => {
  const requestId = context.awsRequestId
  const method = event.requestContext.http.method.toUpperCase()

  try {
    if (method === 'OPTIONS') return { statusCode: 204, headers: jsonHeaders }
    if (method !== 'POST') return json(405, { ok: false, error: 'Method not allowed' })

    const misconfig = vertexConfigError()
    if (misconfig) return json(503, { ok: false, error: misconfig })

    const authResult = await verifySupabaseAuth(event)
    if (!authResult.ok) {
      return json(authResult.failure.statusCode, { ok: false, error: authResult.failure.error })
    }

    const { user } = authResult.auth
    const rate = checkRateLimit(`food:${user.id}`, { limit: 40, windowMs: 60 * 60 * 1000 })
    if (!rate.allowed) {
      return json(429, { ok: false, error: 'Rate limit exceeded. Try again shortly.' })
    }

    const body = parseJsonBody<FoodLogRequest>(event)
    if (!body?.text?.trim() && !body?.imageBase64?.trim()) {
      return json(400, { ok: false, error: 'Provide text or imageBase64.' })
    }

    if (body.imageBase64 && body.imageBase64.length > 4_000_000) {
      return json(413, { ok: false, error: 'Image too large; downscale on the client.' })
    }

    log.info('identify.start', { requestId, mode: body.mode || 'text' })
    const started = Date.now()
    const result = await identifyFoods(body)
    log.info('identify.done', { requestId, ms: Date.now() - started })

    return json(200, result)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Food log failed'
    log.error('identify.error', { requestId, message })
    return json(500, { ok: false, error: message })
  }
}

// Keep import referenced for tree-shaking in tests
void createVertexClient