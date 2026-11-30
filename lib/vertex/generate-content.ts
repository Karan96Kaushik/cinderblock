import {
  resolveVertexRequest,
  toApiModelId,
  VertexApiError,
  type VertexClientOptions,
} from './client'

/** Native Vertex `generateContent` — use for responseSchema, videoMetadata.fps, and media resolution. */

const DEFAULT_MODEL_BARE = 'gemini-3.6-flash'
const NATIVE_LOCATION = 'global'

export type VertexMediaResolution = 'MEDIA_RESOLUTION_LOW' | 'MEDIA_RESOLUTION_MEDIUM' | 'MEDIA_RESOLUTION_HIGH'

export type GenerateContentPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } }
  | { fileData: { mimeType: string; fileUri: string } }
  | {
      videoMetadata?: { fps?: number; startOffset?: string; endOffset?: string }
      inlineData?: { mimeType: string; data: string }
      fileData?: { mimeType: string; fileUri: string }
      mediaResolution?: { level: VertexMediaResolution }
    }

export type GenerateContentRequest = {
  contents: Array<{
    role?: 'user' | 'model'
    parts: GenerateContentPart[]
  }>
  systemInstruction?: { parts: Array<{ text: string }> }
  generationConfig?: {
    temperature?: number
    maxOutputTokens?: number
    responseMimeType?: 'application/json' | 'text/plain'
    /** OpenAPI-style JSON Schema; Gemini converts to responseSchema internally. */
    responseSchema?: Record<string, unknown>
  }
  model?: string
}

export type GenerateContentUsage = {
  promptTokenCount?: number
  candidatesTokenCount?: number
  totalTokenCount?: number
}

export type GenerateContentResponse = {
  model: string
  text: string
  json: unknown | null
  usage?: GenerateContentUsage
  raw: unknown
}

function bareModelId(model?: string): string {
  const api = toApiModelId((model || process.env.GOOGLE_VERTEX_MODEL || DEFAULT_MODEL_BARE).trim())
  const slash = api.lastIndexOf('/')
  return slash >= 0 ? api.slice(slash + 1) : api
}

function nativeEndpoint(projectId: string, model: string): string {
  return (
    `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
    `/locations/${NATIVE_LOCATION}/publishers/google/models/${encodeURIComponent(model)}:generateContent`
  )
}

function extractText(raw: unknown): string {
  const candidates = (raw as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })
    ?.candidates
  const parts = candidates?.[0]?.content?.parts ?? []
  return parts.map((p) => p.text ?? '').join('')
}

export async function generateContent(
  request: GenerateContentRequest,
  options?: VertexClientOptions,
): Promise<GenerateContentResponse> {
  const model = bareModelId(request.model ?? options?.model)
  if (!model) throw new VertexApiError(0, 'Google Vertex requires a model id', null)

  const auth = await resolveVertexRequest()
  if (!auth.projectId) throw new VertexApiError(0, 'GOOGLE_VERTEX_PROJECT_ID is not set', null)

  const body: Record<string, unknown> = {
    contents: request.contents,
  }
  if (request.systemInstruction) body.systemInstruction = request.systemInstruction
  if (request.generationConfig) body.generationConfig = request.generationConfig

  const response = await fetch(nativeEndpoint(auth.projectId, model), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...auth.headers,
    },
    body: JSON.stringify(body),
  })

  const text = await response.text()
  let payload: unknown = {}
  try {
    payload = text ? JSON.parse(text) : {}
  } catch {
    payload = { raw: text }
  }

  if (!response.ok) {
    const err = payload as { error?: { message?: string } }
    throw new VertexApiError(
      response.status,
      err?.error?.message || text || `generateContent failed (${response.status})`,
      payload,
    )
  }

  const outText = extractText(payload)
  const mime = request.generationConfig?.responseMimeType
  let json: unknown | null = null
  if (mime === 'application/json' && outText) {
    try {
      json = JSON.parse(outText)
    } catch {
      json = null
    }
  }

  const usageRaw = (payload as { usageMetadata?: GenerateContentUsage }).usageMetadata

  return {
    model,
    text: outText,
    json,
    usage: usageRaw,
    raw: payload,
  }
}

/** Helper for a single user turn with optional JSON schema output. */
export async function generateStructuredContent<T = unknown>(args: {
  prompt: string
  context?: string
  schema: Record<string, unknown>
  parts?: GenerateContentPart[]
  model?: string
  temperature?: number
  videoFps?: number
}): Promise<{ data: T; response: GenerateContentResponse }> {
  const parts: GenerateContentPart[] = args.parts?.length ? [...args.parts] : [{ text: args.prompt }]
  if (args.parts?.length && args.prompt) {
    parts.push({ text: args.prompt })
  }

  if (args.videoFps !== undefined) {
    for (const part of parts) {
      if ('inlineData' in part && part.inlineData?.mimeType?.startsWith('video/')) {
        ;(part as { videoMetadata?: { fps: number } }).videoMetadata = { fps: args.videoFps }
      }
      if ('fileData' in part && part.fileData?.mimeType?.startsWith('video/')) {
        ;(part as { videoMetadata?: { fps: number } }).videoMetadata = { fps: args.videoFps }
      }
    }
  }

  const response = await generateContent({
    model: args.model,
    systemInstruction: args.context ? { parts: [{ text: args.context }] } : undefined,
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: args.temperature ?? 0,
      responseMimeType: 'application/json',
      responseSchema: args.schema,
    },
  })

  const parsed = (response.json ?? (response.text ? JSON.parse(response.text) : null)) as T
  return { data: parsed, response }
}