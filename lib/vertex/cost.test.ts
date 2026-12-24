import { describe, expect, it } from 'vitest'
import { callCostUsd, describeCost, MeteredVertexClient, readCall, summariseCosts, totalCostUsd } from './cost'

const before = new Date('2026-12-24T12:00:00Z')
const after = new Date('2027-01-01T00:00:00Z')
const flash = { model: 'google/gemini-3.6-flash', inputTokens: 1_000_000, cachedTokens: 0, outputTokens: 1_000_000 }

describe('AI cost estimate', () => {
  it('counts thinking tokens as output', () => {
    // Usage from a real Vertex response: 1568 visible + 4624 thinking.
    const call = readCall({
      model: 'google/gemini-3.6-flash',
      usage: {
        prompt_tokens: 1455, completion_tokens: 1568, total_tokens: 7647,
        prompt_tokens_details: { cached_tokens: 1000 },
      },
    })
    expect(call).toEqual({ model: 'google/gemini-3.6-flash', inputTokens: 1455, cachedTokens: 1000, outputTokens: 6192 })
  })

  it('reports no call when token counts are missing', () => {
    expect(readCall({ model: 'google/gemini-3.6-flash' })).toBeNull()
    expect(readCall(null)).toBeNull()
  })

  it('uses the price in force on the day', () => {
    expect(callCostUsd(flash, before)).toBeCloseTo(4.5)
    expect(callCostUsd(flash, after)).toBeCloseTo(9)
  })

  it('charges cached input and long prompts at their own rates', () => {
    expect(callCostUsd({ ...flash, cachedTokens: 1_000_000 }, before)).toBeCloseTo(3.825)
    const pro = { ...flash, model: 'gemini-3.1-pro-preview' }
    expect(callCostUsd(pro, before)).toBeCloseTo(22)
    expect(callCostUsd({ ...pro, inputTokens: 200_000 }, before)).toBeCloseTo(12.4)
  })

  it('never shows a partial total when a model has no price', () => {
    expect(totalCostUsd([flash, { ...flash, model: 'google/other' }], before)).toBeNull()
  })

  it('reports each case and the run', () => {
    const client = new MeteredVertexClient()
    client.calls.push(flash, flash)
    expect(describeCost(client, before)).toBe('cost: $9.00000, 2 calls, 2000000 in (0 cached) / 2000000 out tokens')
    const summary = summariseCosts([client, new MeteredVertexClient()], before)
    expect(summary).toContain('today: $9.0000 this run, $9.00000 per request, $9000.00 per 1,000 requests')
    expect(summary).toContain('from 2027-01-01: $18.0000 this run')
  })
})
