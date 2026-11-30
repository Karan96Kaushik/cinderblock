import outputs from '@/amplify_outputs.json'
import { supabase } from '@/utils/supabase'
import {
  STREAM_ERROR_MARKER,
  stripStreamFlushPad,
  type AiChatMode,
  type ChatTurn,
} from '@/lib/ai-chat'
import type { ProgramDocument, ProgramIssue } from '@/lib/program-json'
import type { BcaDocument } from '@/lib/bca/schema'
import type { SanityIssue } from '@/lib/bca/sanity'

type AmplifyOutputsCustom = {
  testFunctionUrl?: string
  aiExtractJsonUrl?: string
  aiChatUrl?: string
  reportIssueUrl?: string
  aiScopeJudgeUrl?: string
  aiFoodLogUrl?: string
  aiParseBcaUrl?: string
}

function getCustom(): AmplifyOutputsCustom {
  return ((outputs as { custom?: AmplifyOutputsCustom }).custom ?? {}) as AmplifyOutputsCustom
}

function readUrl(key: keyof AmplifyOutputsCustom): string {
  const value = getCustom()[key]
  return typeof value === 'string' ? value.trim() : ''
}

export function isAiChatConfigured(): boolean {
  return Boolean(readUrl('aiChatUrl') && readUrl('aiExtractJsonUrl'))
}

export function isReportIssueConfigured(): boolean {
  return Boolean(readUrl('reportIssueUrl'))
}

export function isScopeJudgeConfigured(): boolean {
  return Boolean(readUrl('aiScopeJudgeUrl'))
}

export function isFoodLogAiConfigured(): boolean {
  return Boolean(readUrl('aiFoodLogUrl'))
}

export function isBcaParseConfigured(): boolean {
  return Boolean(readUrl('aiParseBcaUrl'))

}

async function getAccessToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession()
  if (error) throw new Error(error.message)
  const accessToken = data.session?.access_token
  if (!accessToken) {
    throw new AuthRequiredError('Sign in with Supabase to use AI workout chat.')
  }
  return accessToken
}

export class AuthRequiredError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AuthRequiredError'
  }
}

export class AiHttpError extends Error {
  readonly status: number
  readonly payload: unknown

  constructor(status: number, message: string, payload?: unknown) {
    super(message)
    this.name = 'AiHttpError'
    this.status = status
    this.payload = payload
  }
}

async function authorizedFetch(
  url: string,
  body: unknown,
  init?: { signal?: AbortSignal },
): Promise<Response> {
  const accessToken = await getAccessToken()
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: init?.signal,
  })

  if (response.status === 401) {
    throw new AuthRequiredError('Your session expired. Sign in again to continue.')
  }

  return response
}

export type StreamChatRequest = {
  mode: AiChatMode
  runningSummary: string
  currentPlanContext: string | null
  recentTurns: ChatTurn[]
  newMessage: string
  signal?: AbortSignal
  onDelta: (chunk: string) => void
}

/**
 * Streams plain-text assistant tokens from the ai-chat Function URL.
 */
export async function streamAiChat(request: StreamChatRequest): Promise<string> {
  const url = readUrl('aiChatUrl')
  if (!url) {
    throw new Error(
      'AI chat URL is not set. Run `npx ampx sandbox` so amplify_outputs.json includes custom.aiChatUrl.',
    )
  }

  const response = await authorizedFetch(
    url,
    {
      mode: request.mode,
      runningSummary: request.runningSummary,
      currentPlanContext: request.currentPlanContext,
      recentTurns: request.recentTurns,
      newMessage: request.newMessage,
    },
    { signal: request.signal },
  )

  const contentType = response.headers.get('content-type') ?? ''

  if (!response.ok) {
    let payload: unknown = null
    try {
      payload = contentType.includes('application/json')
        ? await response.json()
        : await response.text()
    } catch {
      payload = null
    }
    const message =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : `AI chat failed (HTTP ${response.status})`
    throw new AiHttpError(response.status, message, payload)
  }

  if (!response.body) {
    throw new AiHttpError(502, 'AI chat returned an empty body')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let full = ''

  const consume = (raw: string) => {
    const chunk = stripStreamFlushPad(raw)
    if (!chunk) return
    full += chunk

    // Server signals mid-stream LLM failures with a sentinel (headers are
    // already 200 text/plain by then). Drain the rest of the error message
    // and surface it as a real error instead of assistant content.
    if (full.includes(STREAM_ERROR_MARKER)) return

    request.onDelta(chunk)
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    consume(decoder.decode(value, { stream: true }))

    if (full.includes(STREAM_ERROR_MARKER)) {
      while (true) {
        const rest = await reader.read()
        if (rest.done) break
        full += stripStreamFlushPad(decoder.decode(rest.value, { stream: true }))
      }
      full += stripStreamFlushPad(decoder.decode())
      const markerIndex = full.indexOf(STREAM_ERROR_MARKER)
      const message = full.slice(markerIndex + STREAM_ERROR_MARKER.length).trim()
      throw new AiHttpError(502, message || 'AI chat stream failed')
    }
  }

  consume(decoder.decode())
  if (full.includes(STREAM_ERROR_MARKER)) {
    const markerIndex = full.indexOf(STREAM_ERROR_MARKER)
    const message = full.slice(markerIndex + STREAM_ERROR_MARKER.length).trim()
    throw new AiHttpError(502, message || 'AI chat stream failed')
  }
  return full
}

export type ExtractJsonSuccess = {
  ok: true
  plan: ProgramDocument
  schemaVersion: string
  attempts: number
}

export type ExtractJsonFailure = {
  ok: false
  reason?: string
  error?: string
  attempts?: Array<{ raw: string; issues: ProgramIssue[] }>
  validatorErrors?: ProgramIssue[]
  schemaVersion?: string
}

export async function extractPlanJson(args: {
  plaintextDraft: string
  runningSummary: string
  schemaVersion: string
}): Promise<ExtractJsonSuccess | ExtractJsonFailure> {
  const url = readUrl('aiExtractJsonUrl')
  if (!url) {
    throw new Error(
      'AI extract URL is not set. Run `npx ampx sandbox` so amplify_outputs.json includes custom.aiExtractJsonUrl.',
    )
  }

  const response = await authorizedFetch(url, args)
  let payload: ExtractJsonSuccess | ExtractJsonFailure
  try {
    payload = (await response.json()) as ExtractJsonSuccess | ExtractJsonFailure
  } catch {
    throw new AiHttpError(response.status, `AI extract returned non-JSON (HTTP ${response.status})`)
  }

  if (!response.ok) {
    throw new AiHttpError(
      response.status,
      payload && 'error' in payload && payload.error
        ? String(payload.error)
        : `AI extract failed (HTTP ${response.status})`,
      payload,
    )
  }

  return payload
}

export async function reportAiChatIssue(args: {
  chatHistoryFull: ChatTurn[]
  plaintextDraft: string
  runningSummary: string
  jsonAttempts: unknown
  validatorErrors: unknown
  schemaVersion: string
}): Promise<{ ok: true; reportId: string }> {
  const url = readUrl('reportIssueUrl')
  if (!url) {
    throw new Error(
      'Report URL is not set. Run `npx ampx sandbox` so amplify_outputs.json includes custom.reportIssueUrl.',
    )
  }

  const response = await authorizedFetch(url, args)
  const payload = (await response.json().catch(() => ({}))) as {
    ok?: boolean
    reportId?: string
    error?: string
  }

  if (!response.ok || !payload.ok || !payload.reportId) {
    throw new AiHttpError(
      response.status,
      payload.error ?? `Report failed (HTTP ${response.status})`,
      payload,
    )
  }

  return { ok: true, reportId: payload.reportId }
}

export type ScopeJudgeStage = 'apply' | 'save'

export type ScopeJudgeResult = {
  verdict: 'accept' | 'reject'
  reason: string
  requestedChanges: string[]
  extraChanges: string[]
}

export type ScopeJudgeRequest = {
  mode: AiChatMode
  stage: ScopeJudgeStage
  runningSummary: string
  recentTurns: ChatTurn[]
  previousPlan: string
  proposedPlan: string
}

export type ParseBcaResponse =
  | {
      ok: true
      storagePath: string
      fileSha256: string | null
      document: BcaDocument
      needsReview: boolean
      lowConfidenceFields: string[]
      sanityIssues: SanityIssue[]
    }
  | {
      ok: false
      error?: string
      reason?: string
      storagePath?: string
      fileSha256?: string | null
    }

export async function parseBcaUpload(args: {
  storagePath: string
  mimeType: string
  fileSha256: string
  signal?: AbortSignal
}): Promise<ParseBcaResponse> {
  const url = readUrl('aiParseBcaUrl')
  if (!url) {
    throw new Error(
      'BCA parse URL is not set. Run `npx ampx sandbox` so amplify_outputs.json includes custom.aiParseBcaUrl.',
    )
  }

  const response = await authorizedFetch(url, args, { signal: args.signal })
  const payload = (await response.json().catch(() => ({}))) as ParseBcaResponse & {
    error?: string
  }

  if (!response.ok) {
    throw new AiHttpError(
      response.status,
      payload.error ?? `BCA parse failed (HTTP ${response.status})`,
      payload,
    )
  }

  return payload
}

export async function judgePlanScope(
  args: ScopeJudgeRequest,
): Promise<ScopeJudgeResult> {
  const url = readUrl('aiScopeJudgeUrl')
  if (!url) {
    throw new Error(
      'Scope judge URL is not set. Run `npx ampx sandbox` so amplify_outputs.json includes custom.aiScopeJudgeUrl.',
    )
  }

  const response = await authorizedFetch(url, args)
  const payload = (await response.json().catch(() => ({}))) as {
    ok?: boolean
    error?: string
    verdict?: string
    reason?: string
    requestedChanges?: string[]
    extraChanges?: string[]
  }

  if (!response.ok || !payload.ok) {
    throw new AiHttpError(
      response.status,
      payload.error ?? `Scope check failed (HTTP ${response.status})`,
      payload,
    )
  }

  const extraChanges = Array.isArray(payload.extraChanges)
    ? payload.extraChanges.filter((item): item is string => typeof item === 'string')
    : []
  const requestedChanges = Array.isArray(payload.requestedChanges)
    ? payload.requestedChanges.filter((item): item is string => typeof item === 'string')
    : []
  const verdict = payload.verdict === 'reject' ? 'reject' : 'accept'

  return {
    verdict,
    reason:
      typeof payload.reason === 'string' && payload.reason.trim()
        ? payload.reason.trim()
        : verdict === 'reject'
          ? 'The proposed plan includes changes beyond what you asked for.'
          : 'Changes match the request.',
    requestedChanges,
    extraChanges,
  }
}

export type FoodIdentifySuccess = {
  ok: true
  result: {
    meal_hint: string
    notes: string
    items: Array<{ name: string; qty_g: number; confidence: number }>
  }
}

export async function identifyFoodWithAi(args: {
  mode: 'text' | 'photo'
  text?: string
  imageBase64?: string
  imageMime?: string
  signal?: AbortSignal
}): Promise<FoodIdentifySuccess> {
  const url = readUrl('aiFoodLogUrl')
  if (!url) {
    throw new Error(
      'Food log AI URL is not set. Run `npx ampx sandbox` so amplify_outputs.json includes custom.aiFoodLogUrl.',
    )
  }

  const response = await authorizedFetch(url, args, { signal: args.signal })
  const payload = (await response.json().catch(() => ({}))) as {
    ok?: boolean
    error?: string
    result?: FoodIdentifySuccess['result']
  }

  if (!response.ok || !payload.ok || !payload.result) {
    throw new AiHttpError(
      response.status,
      payload.error ?? `Food identify failed (HTTP ${response.status})`,
      payload,
    )
  }

  return { ok: true, result: payload.result }
}
