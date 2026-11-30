import { describe, expect, it } from 'vitest'
import { unwrapFunctionUrlJson } from './function-url-json'

describe('unwrapFunctionUrlJson', () => {
  it('reads the coach payload out of a Function URL proxy envelope', () => {
    const inner = { ok: true, reply: { say: 'Add a set of squats.' } }
    const envelope = {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(inner),
    }
    expect(unwrapFunctionUrlJson(envelope)).toEqual(inner)
  })

  it('leaves an already-unwrapped payload unchanged', () => {
    const payload = { ok: false, error: 'Missing Authorization Bearer token' }
    expect(unwrapFunctionUrlJson(payload)).toBe(payload)
  })

  it('keeps a non-JSON body on the envelope', () => {
    const payload = { statusCode: 200, headers: {}, body: 'not-json' }
    expect(unwrapFunctionUrlJson(payload)).toBe(payload)
  })
})
