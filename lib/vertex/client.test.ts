import { generateKeyPairSync } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { requestStructuredJson, StructuredOutputParseError } from '../cerebras/structured'
import { createVertexClient, resolveVertexRequest, toApiModelId, vertexConfigError } from './client'

const PLACEHOLDER = '<value will be resolved during runtime>'
const fetchMock = vi.fn<typeof fetch>()
const messages = [{ role: 'user' as const, content: 'Hi' }]
const sent = () => {
  const [url, init] = fetchMock.mock.lastCall!
  return { url: String(url), headers: init!.headers as Record<string, string>, body: JSON.parse(String(init!.body)) }
}
const answer = (content: string) => Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] })

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock.mockReset())
  vi.stubEnv('GOOGLE_VERTEX_SERVICE_ACCOUNT', '')
  vi.stubEnv('GOOGLE_VERTEX_MODEL', '')
  vi.stubEnv('GOOGLE_VERTEX_ACCESS_TOKEN', 'test-key')
  vi.stubEnv('GOOGLE_VERTEX_PROJECT_ID', 'test-project')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('configuration', () => {
  it('needs a key and a project, and treats an unresolved secret as missing', () => {
    expect(vertexConfigError()).toBeNull()
    vi.stubEnv('GOOGLE_VERTEX_ACCESS_TOKEN', PLACEHOLDER)
    expect(vertexConfigError()).toMatch(/misconfigured/)
  })

  it('reports a malformed service account without repeating it', () => {
    vi.stubEnv('GOOGLE_VERTEX_ACCESS_TOKEN', '')
    vi.stubEnv('GOOGLE_VERTEX_SERVICE_ACCOUNT', '{"private_key":"hush"')
    expect(vertexConfigError()).toMatch(/not a service account/)
    expect(vertexConfigError()).not.toContain('hush')
  })

  it('sends OAuth tokens and API keys in the right header', async () => {
    expect((await resolveVertexRequest()).headers).toEqual({ 'x-goog-api-key': 'test-key' })
    vi.stubEnv('GOOGLE_VERTEX_ACCESS_TOKEN', '"ya29.test"')
    expect((await resolveVertexRequest()).headers).toEqual({ Authorization: 'Bearer ya29.test' })
  })

  it('exchanges a service account for a token once and reuses it', async () => {
    const { privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    })
    vi.stubEnv('GOOGLE_VERTEX_SERVICE_ACCOUNT', JSON.stringify({
      type: 'service_account', private_key: privateKey, client_email: 'bot@example.test', project_id: 'other',
    }))
    fetchMock.mockResolvedValue(Response.json({ access_token: 'ya29.minted', expires_in: 3600 }))
    const first = await resolveVertexRequest()
    expect(first).toEqual({ projectId: 'test-project', headers: { Authorization: 'Bearer ya29.minted' } })
    expect(await resolveVertexRequest()).toEqual(first)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('adds the publisher to a model name', () => {
    expect(['vertex:gemini-x', 'gemini-x', 'other/model', ' '].map(toApiModelId)).toEqual([
      'google/gemini-x', 'google/gemini-x', 'other/model', '',
    ])
  })
})

describe('asking the model', () => {
  it('returns the answer', async () => {
    fetchMock.mockResolvedValue(answer('Hello'))
    const reply = await createVertexClient({ model: 'gemini-x' }).chatCompletion({ messages, temperature: 0 })
    expect(reply).toMatchObject({ content: 'Hello', finishReason: 'stop' })
    expect(sent().url).toContain('/projects/test-project/')
    expect(sent().body).toEqual({ model: 'google/gemini-x', messages, temperature: 0 })
  })

  it("passes on Google's error, including when it is wrapped in a list", async () => {
    fetchMock.mockResolvedValue(Response.json([{ error: { message: 'Quota exceeded' } }], { status: 429 }))
    await expect(createVertexClient().chatCompletion({ messages })).rejects.toMatchObject({
      status: 429, message: 'Quota exceeded',
    })
  })

  it('streams text even when a line is split between chunks', async () => {
    const line = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n`
    const text = `: ping\n${line('Hé')}data: broken\n${line('llo')}data: [DONE]\n${line('ignored')}`
    const bytes = new TextEncoder().encode(text)
    const body = new ReadableStream({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7))
        controller.close()
      },
    })
    fetchMock.mockResolvedValue(new Response(body))
    const parts: string[] = []
    for await (const part of createVertexClient().streamChatCompletion({ messages })) parts.push(part)
    expect(parts).toEqual(['Hé', 'llo'])
  })
})

describe('structured answers', () => {
  const ask = () => requestStructuredJson({ prompt: 'Go', context: 'Rules', schemaName: 's', schema: { type: 'object' } })

  it('parses the JSON and asks for a strict schema', async () => {
    fetchMock.mockResolvedValue(answer('{"a":1}'))
    expect((await ask()).data).toEqual({ a: 1 })
    expect(sent().body.messages.map((message: { role: string }) => message.role)).toEqual(['system', 'user'])
    expect(sent().body.response_format.json_schema).toMatchObject({ name: 's', strict: true })
  })

  it('keeps the raw text when it is not JSON', async () => {
    fetchMock.mockResolvedValue(answer('Sorry'))
    const error = await ask().catch((err: unknown) => err)
    expect(error).toBeInstanceOf(StructuredOutputParseError)
    expect((error as StructuredOutputParseError).raw).toBe('Sorry')
  })
})
