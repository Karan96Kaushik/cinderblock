import type { APIGatewayProxyResultV2, Context, LambdaFunctionURLEvent } from 'aws-lambda'
import type { SupabaseClient } from '@supabase/supabase-js'
import { json, jsonHeaders, parseJsonBody } from '../_shared/http'
import { createLogger } from '../_shared/logger'
import { checkRateLimit } from '../_shared/rateLimit'
import { verifySupabaseAuth } from '../_shared/verifySupabaseAuth'
import { parseBcaFromMediaBase64 } from '../../../lib/bca/parse-request'
import { vertexConfigError } from '../../../lib/vertex/client'
import { BCA_STORAGE_BUCKET } from '../../../lib/bca/file-hash'

const log = createLogger('ai-parse-bca')

type ParseRequest = {
  storagePath?: string
  mimeType?: string
  fileSha256?: string
}

function isUserOwnedPath(userId: string, storagePath: string): boolean {
  const normalized = storagePath.replace(/^\/+/, '')
  return normalized.startsWith(`${userId}/bca/`)
}

async function downloadAsBase64(
  supabase: SupabaseClient,
  storagePath: string,
): Promise<{ base64: string; mimeType: string }> {
  const { data, error } = await supabase.storage.from(BCA_STORAGE_BUCKET).download(storagePath)
  if (error || !data) {
    throw new Error(error?.message ?? 'Could not download BCA file from storage')
  }
  const buffer = Buffer.from(await data.arrayBuffer())
  const mimeType = data.type || 'image/jpeg'
  return { base64: buffer.toString('base64'), mimeType }
}

export const handler = async (
  event: LambdaFunctionURLEvent,
  context: Context,
): Promise<APIGatewayProxyResultV2> => {
  const startedAt = Date.now()
  const requestId = context.awsRequestId
  const method = event.requestContext.http.method.toUpperCase()
  const base = { requestId, method, path: event.rawPath || '/' }

  try {
    if (method === 'OPTIONS') return { statusCode: 204, headers: jsonHeaders }
    if (method !== 'POST') return json(405, { ok: false, error: 'Method not allowed' })

    const authResult = await verifySupabaseAuth(event)
    if (!authResult.ok) {
      return json(authResult.failure.statusCode, { ok: false, error: authResult.failure.error })
    }

    const { user, supabase } = authResult.auth
    const rate = checkRateLimit(`bca:${user.id}`, { limit: 15, windowMs: 60 * 60 * 1000 })
    if (!rate.allowed) {
      return json(429, {
        ok: false,
        error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.`,
      })
    }

    const body = parseJsonBody<ParseRequest>(event)
    const storagePath = body?.storagePath?.trim() ?? ''
    const mimeType = body?.mimeType?.trim() ?? ''

    if (!storagePath) return json(400, { ok: false, error: 'storagePath is required' })
    if (!isUserOwnedPath(user.id, storagePath)) {
      return json(403, { ok: false, error: 'Invalid storage path' })
    }

    const vertexError = vertexConfigError()
    if (vertexError) return json(500, { ok: false, error: vertexError })

    let media: { base64: string; mimeType: string }
    try {
      media = await downloadAsBase64(supabase, storagePath)
    } catch (err) {
      log.errorWithCause('storage.download_failed', err, { ...base, userId: user.id, storagePath })
      return json(502, { ok: false, error: err instanceof Error ? err.message : 'Download failed' })
    }

    const effectiveMime = mimeType || media.mimeType

    let validated
    try {
      validated = await parseBcaFromMediaBase64({
        base64: media.base64,
        mimeType: effectiveMime,
      })
    } catch (err) {
      log.errorWithCause('vertex.parse_failed', err, { ...base, userId: user.id })
      return json(502, {
        ok: false,
        error: err instanceof Error ? err.message : 'BCA parse failed',
      })
    }

    if (!validated.ok) {
      return json(200, {
        ok: false,
        reason: 'validation_failed',
        error: validated.zodError,
        storagePath,
        fileSha256: body?.fileSha256 ?? null,
      })
    }

    log.info('request.done', {
      ...base,
      userId: user.id,
      durationMs: Date.now() - startedAt,
      needsReview: validated.needsReview,
    })

    return json(200, {
      ok: true,
      storagePath,
      fileSha256: body?.fileSha256 ?? null,
      document: validated.document,
      needsReview: validated.needsReview,
      lowConfidenceFields: validated.lowConfidenceFields,
      sanityIssues: validated.sanityIssues,
    })
  } catch (err) {
    log.errorWithCause('request.unhandled', err, { ...base, durationMs: Date.now() - startedAt })
    return json(500, { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' })
  }
}