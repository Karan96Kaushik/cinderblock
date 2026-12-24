/**
 * Runs the real Lambda handlers against live Vertex and records what each request costs.
 * Only the Supabase session check is faked. Any other network call is refused, so these runs
 * cannot touch real user data.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import type { APIGatewayProxyResultV2, Context, LambdaFunctionURLEvent } from 'aws-lambda'
import { readCall, type CostRecord } from '../lib/vertex/cost'

type Handler = (event: LambdaFunctionURLEvent, context: Context) => Promise<APIGatewayProxyResultV2>
export type HandlerResult = { status: number; body: Record<string, unknown>; cost: CostRecord; ms: number }

const SUPABASE_URL = 'https://example.supabase.co'
const TEST_USER = { id: '00000000-0000-4000-8000-000000000000', aud: 'authenticated' }

process.env.VITE_SUPABASE_URL = SUPABASE_URL
process.env.VITE_SUPABASE_SECRET_KEY = 'not-a-real-key'

/** Keeps the calls of requests that run at the same time apart. */
const current = new AsyncLocalStorage<CostRecord>()
const realFetch = globalThis.fetch

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input)
  if (url.href === `${SUPABASE_URL}/auth/v1/user`) return Response.json(TEST_USER)
  if (url.host === 'oauth2.googleapis.com') return realFetch(input, init)
  if (url.host !== 'aiplatform.googleapis.com') throw new Error(`Blocked request to ${url.host} in a live AI test`)

  const cost = current.getStore()
  let call = null
  try {
    const response = await realFetch(input, init)
    call = readCall(await response.clone().json().catch(() => null))
    return response
  } finally {
    if (call) cost?.calls.push(call)
    else if (cost) cost.unmetered++
  }
}

export async function callHandler(handler: Handler, body: unknown): Promise<HandlerResult> {
  const cost: CostRecord = { calls: [], unmetered: 0 }
  const event = {
    requestContext: { http: { method: 'POST' } },
    rawPath: '/',
    headers: { authorization: 'Bearer live-ai-test' },
    body: JSON.stringify(body),
  } as unknown as LambdaFunctionURLEvent
  const started = Date.now()
  const result = await current.run(cost, () => handler(event, { awsRequestId: 'live-ai-test' } as Context))
  const { statusCode, body: text } = result as { statusCode: number; body?: string }
  return { status: statusCode, body: text ? JSON.parse(text) : {}, cost, ms: Date.now() - started }
}
