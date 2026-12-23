const MAX_BASE64_CHARS = 8_000_000

export type BcaParseRequestBody = {
  storagePath?: string
  mimeType?: string
  fileSha256?: string
  fileBase64?: string
}

export type ResolvedBcaParseInput =
  | {
      ok: true
      source: 'base64'
      base64: string
      mimeType: string
      storagePath: string | null
    }
  | {
      ok: true
      source: 'storage'
      storagePath: string
      mimeType: string
    }
  | { ok: false; status: number; error: string }

/**
 * The file name must be plain: the storage client resolves "..", also when percent-encoded or
 * written with backslashes, which would reach another user's folder.
 */
export function isUserOwnedBcaPath(userId: string, storagePath: string): boolean {
  const normalized = storagePath.replace(/^\/+/, '')
  const prefix = `${userId}/bca/`
  return normalized.startsWith(prefix) && /^[\w-]+(\.[\w-]+)*$/.test(normalized.slice(prefix.length))
}

/** Strip a data-URL prefix and whitespace so the model receives raw base64. */
export function normalizeBase64(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('data:')) {
    const comma = trimmed.indexOf(',')
    if (comma === -1) return ''
    return trimmed.slice(comma + 1).replace(/\s/g, '')
  }
  return trimmed.replace(/\s/g, '')
}

/**
 * Prefer inline base64 so a missing storage grant cannot block the parse.
 * Storage download remains the fallback when the client only has a path.
 */
export function resolveBcaParseInput(
  userId: string,
  body: BcaParseRequestBody | null | undefined,
): ResolvedBcaParseInput {
  const storagePath = body?.storagePath?.trim() ?? ''
  const mimeType = body?.mimeType?.trim() || 'image/jpeg'
  const fileBase64 = normalizeBase64(body?.fileBase64 ?? '')

  if (fileBase64) {
    if (fileBase64.length > MAX_BASE64_CHARS) {
      return { ok: false, status: 413, error: 'Scan file is too large to parse.' }
    }
    if (storagePath && !isUserOwnedBcaPath(userId, storagePath)) {
      return { ok: false, status: 403, error: 'Invalid storage path' }
    }
    return {
      ok: true,
      source: 'base64',
      base64: fileBase64,
      mimeType,
      storagePath: storagePath || null,
    }
  }

  if (!storagePath) {
    return { ok: false, status: 400, error: 'storagePath or fileBase64 is required' }
  }
  if (!isUserOwnedBcaPath(userId, storagePath)) {
    return { ok: false, status: 403, error: 'Invalid storage path' }
  }
  return { ok: true, source: 'storage', storagePath, mimeType }
}
