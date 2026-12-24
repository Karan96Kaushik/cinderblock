import type { CerebrasChatRequest, CerebrasChatResponse, CerebrasRawChatCompletion } from '../cerebras/types'
import { VertexClient } from './client'

/** Estimates what Vertex calls cost, for the live AI scripts. List prices, not the actual bill. */

type Rate = { input: number; cachedInput: number; output: number }
type Price = Rate & {
  /** First day (UTC) these prices apply. */
  from: string
  /** Above 200K prompt tokens the whole call is charged at these prices. */
  long?: Rate
}

const LONG_CONTEXT_TOKENS = 200_000

const FLASH: Price[] = [
  { from: '2026-01-01', input: 0.75, cachedInput: 0.075, output: 3.75 },
  { from: '2027-01-01', input: 1.5, cachedInput: 0.15, output: 7.5 },
]

/**
 * USD per 1M tokens, standard on-demand, global endpoint, oldest first.
 * Checked 2026-12-24: https://cloud.google.com/vertex-ai/generative-ai/pricing
 */
const PRICES: Record<string, Price[]> = {
  'gemini-3.6-flash': FLASH,
  'gemini-3.7-flash': FLASH,
  'gemini-3.8-flash': FLASH,
  'gemini-3.1-pro-preview': [
    {
      from: '2026-01-01', input: 2, cachedInput: 0.2, output: 12,
      long: { input: 4, cachedInput: 0.4, output: 18 },
    },
  ],
}

export type AiCall = {
  model: string
  inputTokens: number
  /** Part of inputTokens that was served from cache. */
  cachedTokens: number
  /** Includes thinking tokens, which are billed as output. */
  outputTokens: number
}

/** What was spent on one request, which may take several calls. */
export type CostRecord = {
  calls: AiCall[]
  /** Calls that failed or came back without token counts. */
  unmetered: number
}

/** Reads a raw chat-completions response body. Null when it carries no usage. */
export function readCall(body: unknown): AiCall | null {
  const { model, usage } = (body ?? {}) as CerebrasRawChatCompletion & {
    usage?: { prompt_tokens_details?: { cached_tokens?: number } | null }
  }
  if (!model || !usage) return null
  const inputTokens = usage.prompt_tokens ?? 0
  return {
    model,
    inputTokens,
    cachedTokens: usage.prompt_tokens_details?.cached_tokens ?? 0,
    // Vertex leaves thinking tokens out of completion_tokens but counts them in the total.
    outputTokens: Math.max(usage.completion_tokens ?? 0, (usage.total_tokens ?? 0) - inputTokens),
  }
}

/** Null when the model has no listed price. */
export function callCostUsd(call: AiCall, on: Date): number | null {
  const day = on.toISOString().slice(0, 10)
  const prices = PRICES[call.model.split('/').pop() ?? '']
  const price = prices?.filter((p) => p.from <= day).pop()
  if (!price) return null
  const rate = (call.inputTokens > LONG_CONTEXT_TOKENS && price.long) || price
  return (
    ((call.inputTokens - call.cachedTokens) * rate.input +
      call.cachedTokens * rate.cachedInput +
      call.outputTokens * rate.output) /
    1_000_000
  )
}

/** Null when any call cannot be priced, so a partial total is never shown as the whole. */
export function totalCostUsd(calls: AiCall[], on: Date): number | null {
  return calls.reduce<number | null>((sum, call) => {
    const cost = callCostUsd(call, on)
    return sum === null || cost === null ? null : sum + cost
  }, 0)
}

/** The next announced price change for the models used, if any. */
function nextPriceDate(calls: AiCall[], on: Date): string | undefined {
  const day = on.toISOString().slice(0, 10)
  return calls
    .flatMap((call) => PRICES[call.model.split('/').pop() ?? ''] ?? [])
    .map((price) => price.from)
    .filter((from) => from > day)
    .sort()[0]
}

const usd = (value: number | null, digits: number) =>
  value === null ? 'unknown (no price listed for this model)' : `$${value.toFixed(digits)}`

/** One line for one test case. */
export function describeCost({ calls, unmetered }: CostRecord, on = new Date()): string {
  const sum = (key: 'inputTokens' | 'cachedTokens' | 'outputTokens') => calls.reduce((n, call) => n + call[key], 0)
  return [
    `cost: ${usd(totalCostUsd(calls, on), 5)}`,
    `${calls.length} call${calls.length === 1 ? '' : 's'}`,
    `${sum('inputTokens')} in (${sum('cachedTokens')} cached) / ${sum('outputTokens')} out tokens`,
    ...(unmetered ? [`${unmetered} not counted (failed or no usage)`] : []),
  ].join(', ')
}

/** Totals for a whole run, with the cost per 1,000 user requests at today's and announced prices. */
export function summariseCosts(records: CostRecord[], on = new Date()): string {
  const calls = records.flatMap((record) => record.calls)
  const unmetered = records.reduce((n, record) => n + record.unmetered, 0)
  const requests = records.filter((record) => record.calls.length > 0).length
  if (!requests) return 'AI cost estimate: no completed calls'

  const line = (label: string, date: Date) => {
    const total = totalCostUsd(calls, date)
    const each = total === null ? null : total / requests
    return total === null
      ? `  ${label}: ${usd(null, 0)}`
      : `  ${label}: ${usd(total, 4)} this run, ${usd(each, 5)} per request, ${usd(each! * 1000, 2)} per 1,000 requests`
  }
  const next = nextPriceDate(calls, on)
  return [
    `AI cost estimate (${[...new Set(calls.map((call) => call.model))].join(', ')}; ${requests} requests, ${calls.length} calls)`,
    line('today', on),
    ...(next ? [line(`from ${next}`, new Date(`${next}T00:00:00Z`))] : []),
    ...(unmetered ? [`  ${unmetered} calls not counted (failed or no usage)`] : []),
  ].join('\n')
}

/** A Vertex client that records token use. Create one per test case so costs stay separate. */
export class MeteredVertexClient extends VertexClient implements CostRecord {
  readonly calls: AiCall[] = []
  unmetered = 0

  override async chatCompletion(request: CerebrasChatRequest): Promise<CerebrasChatResponse> {
    let call: AiCall | null = null
    try {
      const response = await super.chatCompletion(request)
      call = readCall(response.raw)
      return response
    } finally {
      if (call) this.calls.push(call)
      else this.unmetered++
    }
  }
}
