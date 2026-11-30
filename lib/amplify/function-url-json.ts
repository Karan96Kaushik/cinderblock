/**
 * Buffered Function URLs unwrap a proxy result and return `body`.
 * A URL left on RESPONSE_STREAM returns the proxy object itself:
 * `{ statusCode, headers, body: "{\"ok\":true,...}" }` with HTTP 200.
 */
export function unwrapFunctionUrlJson(payload: unknown): unknown {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return payload
  const record = payload as Record<string, unknown>
  if (typeof record.statusCode !== 'number' || typeof record.body !== 'string') return payload
  try {
    const inner = JSON.parse(record.body) as unknown
    if (!inner || typeof inner !== 'object' || Array.isArray(inner)) return payload
    return inner
  } catch {
    return payload
  }
}
