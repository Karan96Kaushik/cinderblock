import type { Context, LambdaFunctionURLEvent } from 'aws-lambda'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getBearerToken, parseJsonBody } from '../../amplify/functions/_shared/http'
import { checkRateLimit } from '../../amplify/functions/_shared/rateLimit'
import { readResolvedSecret } from '../../amplify/functions/_shared/secrets'
import { normalizeSupabaseUrl } from '../../amplify/functions/_shared/supabaseUrl'
import { handler as chat } from '../../amplify/functions/ai-chat/handler'
import { handler as foodLog } from '../../amplify/functions/ai-food-log/handler'
import { handler as parseBca } from '../../amplify/functions/ai-parse-bca/handler'
import { handler as scopeJudge } from '../../amplify/functions/ai-scope-judge/handler'
import { handler as reportIssue } from '../../amplify/functions/report-issue/handler'
import { normalizeSupabaseUrl as normalizeInApp } from '../../utils/supabase'
import { makeBcaDocument } from '../bca/test-document'

const server = vi.hoisted(() => ({ user: null as { id: string } | null, download: vi.fn(), insert: vi.fn() }))
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: server.user }, error: server.user ? null : { message: 'expired' } }),
    },
    storage: { from: () => ({ download: server.download }) },
    from: () => ({ insert: (row: unknown) => ({ select: () => ({ single: () => server.insert(row) }) }) }),
  }),
}))

type Handler = typeof chat
const fetchMock = vi.fn<typeof fetch>()
let userCount = 0

function event(body?: unknown, { method = 'POST', headers = { authorization: 'Bearer t' } as Record<string, string> } = {}) {
  return {
    requestContext: { http: { method } },
    rawPath: '/',
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  } as unknown as LambdaFunctionURLEvent
}
async function call(handler: Handler, ...args: Parameters<typeof event>) {
  const result = (await handler(event(...args), { awsRequestId: 'r' } as Context)) as { statusCode: number; body?: string }
  return { status: result.statusCode, body: result.body ? JSON.parse(result.body) : null }
}
const modelSays = (value: unknown) =>
  fetchMock.mockImplementation(async () =>
    Response.json({ choices: [{ message: { content: typeof value === 'string' ? value : JSON.stringify(value) } }] }))

beforeEach(() => {
  for (const level of ['log', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => {})
  vi.stubGlobal('fetch', fetchMock.mockReset())
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co')
  vi.stubEnv('VITE_SUPABASE_SECRET_KEY', 'test')
  vi.stubEnv('GOOGLE_VERTEX_SERVICE_ACCOUNT', '')
  vi.stubEnv('GOOGLE_VERTEX_ACCESS_TOKEN', 'test-key')
  vi.stubEnv('GOOGLE_VERTEX_PROJECT_ID', 'test-project')
  // Rate limits are per user and live for the whole file.
  server.user = { id: `user-${(userCount += 1)}` }
  server.download.mockReset()
  server.insert.mockReset().mockResolvedValue({ data: { id: 'report-1', created_at: 'now' }, error: null })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe.each<[string, Handler, number]>([
  ['ai-chat', chat, 60],
  ['ai-food-log', foodLog, 40],
  ['ai-parse-bca', parseBca, 15],
  ['ai-scope-judge', scopeJudge, 40],
  ['report-issue', reportIssue, 30],
])('%s', (_name, handler, limit) => {
  it('answers preflight and refuses other methods', async () => {
    expect((await call(handler, undefined, { method: 'OPTIONS' })).status).toBe(204)
    expect((await call(handler, undefined, { method: 'GET' })).status).toBe(405)
  })

  it('refuses callers without a valid session', async () => {
    expect((await call(handler, {}, { headers: {} })).status).toBe(401)
    server.user = null
    expect((await call(handler, {})).status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reports missing server settings', async () => {
    vi.stubEnv('VITE_SUPABASE_SECRET_KEY', '')
    expect((await call(handler, {})).status).toBe(500)
  })

  it('refuses an unreadable body', async () => {
    expect((await call(handler, '{oops')).status).toBe(400)
  })

  it(`stops one user after ${limit} requests an hour, but not others`, async () => {
    for (let i = 0; i < limit; i += 1) expect((await call(handler, '{oops')).status).toBe(400)
    expect((await call(handler, '{oops')).status).toBe(429)
    server.user = { id: `user-${(userCount += 1)}` }
    expect((await call(handler, '{oops')).status).toBe(400)
  })
})

describe('chat requests', () => {
  it('needs a message of a reasonable length', async () => {
    expect((await call(chat, { newMessage: '  ' })).status).toBe(400)
    expect((await call(chat, { newMessage: 'a'.repeat(4001) })).status).toBe(413)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('scope checks', () => {
  it('accepts an unchanged plan without asking the model', async () => {
    const plan = 'Monday: Push'
    const { body } = await call(scopeJudge, { previousPlan: plan, proposedPlan: plan })
    expect(body).toMatchObject({ ok: true, verdict: 'accept' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('food photos and descriptions', () => {
  it('returns the foods the model found', async () => {
    const result = { meal_hint: 'lunch', notes: '', items: [{ name: 'Roti', qty_g: 40, confidence: 0.9 }] }
    modelSays(result)
    expect(await call(foodLog, { text: 'one roti' })).toEqual({ status: 200, body: { ok: true, result } })
  })

  it('refuses an oversized photo and reports a failed model call', async () => {
    expect((await call(foodLog, { mode: 'photo', imageBase64: 'A'.repeat(4_000_001) })).status).toBe(413)
    fetchMock.mockResolvedValue(Response.json({ error: { message: 'Quota' } }, { status: 429 }))
    expect(await call(foodLog, { text: 'roti' })).toEqual({ status: 500, body: { ok: false, error: 'Quota' } })
  })
})

describe('body scans', () => {
  it('returns the scan with its review flags', async () => {
    modelSays(makeBcaDocument({ obesity: { bmi: 30, pbfPct: 20, visceralFatLevel: 6 } }))
    const { body } = await call(parseBca, { fileBase64: 'AAAA', fileSha256: 'hash' })
    expect(body).toMatchObject({
      ok: true, fileSha256: 'hash', needsReview: true, lowConfidenceFields: ['obesity.bmi'],
    })
  })

  it("reads the user's stored file but not someone else's", async () => {
    modelSays(makeBcaDocument())
    server.download.mockResolvedValue({ data: new Blob(['scan'], { type: 'image/jpeg' }), error: null })
    expect((await call(parseBca, { storagePath: 'someone-else/bca/a.jpg' })).status).toBe(403)
    expect(server.download).not.toHaveBeenCalled()
    const own = `${server.user!.id}/bca/a.jpg`
    expect((await call(parseBca, { storagePath: own })).body.ok).toBe(true)
    expect(server.download).toHaveBeenCalledWith(own)
  })

  it('separates an unusable scan from a failed request', async () => {
    modelSays({ nothing: 'here' })
    expect((await call(parseBca, { fileBase64: 'AAAA' })).body).toMatchObject({ ok: false, reason: 'validation_failed' })
    modelSays('Sorry, no')
    expect((await call(parseBca, { fileBase64: 'AAAA' })).status).toBe(502)
  })
})

describe('issue reports', () => {
  it('stores the report under the signed-in user', async () => {
    const sent = { user_id: 'someone-else', plaintextDraft: 'Plan' }
    expect((await call(reportIssue, sent)).body).toMatchObject({ ok: true, reportId: 'report-1' })
    expect(server.insert).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: server.user!.id, plaintext_draft: 'Plan', chat_history: [] }),
    )
  })

  it('refuses a huge report and reports a failed save', async () => {
    expect((await call(reportIssue, { plaintextDraft: 'a'.repeat(512_001) })).status).toBe(413)
    server.insert.mockResolvedValue({ data: null, error: { message: 'down' } })
    expect((await call(reportIssue, {})).status).toBe(500)
  })
})

describe('shared helpers', () => {
  it('finds the token whatever the header case', () => {
    expect(getBearerToken(event('', { headers: { Authorization: 'bearer  abc ' } }))).toBe('abc')
    expect(getBearerToken(event('', { headers: { authorization: 'Basic abc' } }))).toBeNull()
  })

  it('decodes a base64 body', () => {
    const encoded = { ...event(), body: Buffer.from('{"a":"é"}').toString('base64'), isBase64Encoded: true }
    expect(parseJsonBody(encoded)).toEqual({ a: 'é' })
  })

  it('opens the rate limit again after the window', () => {
    vi.useFakeTimers()
    const check = () => checkRateLimit('window-test', { limit: 1, windowMs: 60_000 })
    expect(check()).toEqual({ allowed: true, remaining: 0 })
    vi.advanceTimersByTime(45_000)
    expect(check()).toEqual({ allowed: false, retryAfterSeconds: 15 })
    vi.advanceTimersByTime(15_000)
    expect(check().allowed).toBe(true)
    vi.useRealTimers()
  })

  it('treats an unresolved secret as missing', () => {
    vi.stubEnv('SOME_SECRET', '<value will be resolved during runtime>')
    expect(readResolvedSecret('SOME_SECRET')).toBeNull()
    vi.stubEnv('SOME_SECRET', ' x ')
    expect(readResolvedSecret('SOME_SECRET')).toBe('x')
  })

  it.each([
    ['https://a.supabase.co/rest/v1/', 'https://a.supabase.co'],
    ['https://a.supabase.co/auth/v1?x=1#y', 'https://a.supabase.co'],
    [' https://a.supabase.co ', 'https://a.supabase.co'],
    [undefined, ''],
  ])('cleans the project URL %s the same way in the app and on the server', (raw, url) => {
    expect(normalizeSupabaseUrl(raw)).toBe(url)
    expect(normalizeInApp(raw)).toBe(url)
  })
})
