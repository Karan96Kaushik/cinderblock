import type { FoodLogItem } from './types'
import { newItemId } from './types'
import { nutrientsForQty, per100gFromOpenFoodFacts } from './grounding'

const OFF_BASE = 'https://world.openfoodfacts.org/api/v2/product'
const cache = new Map<string, FoodLogItem | null>()

export async function lookupBarcode(barcode: string): Promise<FoodLogItem | null> {
  const code = barcode.trim()
  if (!code) return null
  if (cache.has(code)) return cache.get(code) ?? null

  try {
    const response = await fetch(`${OFF_BASE}/${encodeURIComponent(code)}.json`, {
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) {
      // Only 404 means "no such product"; other failures may pass.
      if (response.status === 404) cache.set(code, null)
      return null
    }
    const payload = (await response.json()) as {
      status?: number
      product?: {
        product_name?: string
        serving_size?: string
        nutriments?: Record<string, number | undefined>
      }
    }
    if (payload.status !== 1 || !payload.product) {
      cache.set(code, null)
      return null
    }
    const per100 = per100gFromOpenFoodFacts(payload.product)
    if (!per100) {
      cache.set(code, null)
      return null
    }
    const defaultG = parseServingGrams(payload.product.serving_size) ?? 100
    const item: FoodLogItem = {
      id: newItemId(),
      name: per100.name,
      ...nutrientsForQty(per100, defaultG),
      confidence: 0.95,
    }
    cache.set(code, item)
    return item
  } catch {
    // Offline or a broken response: not cached, so the next scan tries again.
    return null
  }
}

function parseServingGrams(serving?: string): number | null {
  if (!serving) return null
  const match = serving.match(/(\d+(?:\.\d+)?)\s*g/i)
  if (match) return parseFloat(match[1])
  return null
}