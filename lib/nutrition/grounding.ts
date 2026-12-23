import type { FoodLogItem, ParsedFoodItemDraft, Per100gNutrients } from './types'
import { newItemId, sumItems } from './types'
import staples from '@/public/data/ifct-staples.json'

const STAPLES = staples as Per100gNutrients[]

function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function scoreMatch(query: string, food: Per100gNutrients): number {
  const q = normalizeName(query)
  // Names in other scripts normalise to nothing, which every staple would "contain".
  if (!q) return 0
  const n = normalizeName(food.name)
  if (q === n) return 1
  if (n.includes(q) || q.includes(n)) return 0.85
  for (const alias of food.aliases ?? []) {
    const a = normalizeName(alias)
    if (a === q || a.includes(q) || q.includes(a)) return 0.75
  }
  const qTokens = new Set(q.split(' '))
  const overlap = n.split(' ').filter((t) => qTokens.has(t)).length
  return overlap > 0 ? 0.4 + overlap * 0.1 : 0
}

export function findBestStaple(name: string): { food: Per100gNutrients; score: number } | null {
  let best: { food: Per100gNutrients; score: number } | null = null
  for (const food of STAPLES) {
    const score = scoreMatch(name, food)
    if (score >= 0.5 && (!best || score > best.score)) {
      best = { food, score }
    }
  }
  return best
}

export function nutrientsForQty(food: Per100gNutrients, qtyG: number): Omit<FoodLogItem, 'id' | 'name'> {
  const factor = qtyG / 100
  return {
    qty_g: Math.round(qtyG),
    kcal: Math.round(food.kcal * factor),
    protein_g: round1(food.protein_g * factor),
    carbs_g: round1(food.carbs_g * factor),
    fat_g: round1(food.fat_g * factor),
    food_ref: food.id,
    ref_source: food.source,
    confidence: 0.9,
  }
}

export function draftToGroundedItem(draft: ParsedFoodItemDraft): FoodLogItem {
  const match = findBestStaple(draft.name)
  if (match) {
    return {
      id: newItemId(),
      name: match.food.name,
      ...nutrientsForQty(match.food, draft.qty_g),
      confidence: Math.min(1, draft.confidence * match.score),
    }
  }
  const factor = draft.qty_g / 100
  return {
    id: newItemId(),
    name: draft.name,
    qty_g: Math.round(draft.qty_g),
    kcal: Math.round(150 * factor),
    protein_g: round1(5 * factor),
    carbs_g: round1(20 * factor),
    fat_g: round1(5 * factor),
    ref_source: 'manual',
    confidence: Math.min(draft.confidence, 0.4),
  }
}

export function recomputeItemMacros(item: FoodLogItem, qtyG: number): FoodLogItem {
  const staple = item.food_ref ? STAPLES.find((s) => s.id === item.food_ref) : undefined
  // Manual and barcode items have no staple to recalculate from, so scale what was logged.
  if (!staple) {
    const ratio = qtyG / Math.max(1, item.qty_g)
    return {
      ...item,
      qty_g: Math.round(qtyG),
      kcal: Math.round(item.kcal * ratio),
      protein_g: round1(item.protein_g * ratio),
      carbs_g: round1(item.carbs_g * ratio),
      fat_g: round1(item.fat_g * ratio),
    }
  }
  return {
    ...item,
    name: staple.name,
    ...nutrientsForQty(staple, qtyG),
  }
}

export function entryFromItems(
  base: Omit<import('./types').FoodLogEntry, 'total_kcal' | 'total_protein_g' | 'total_carbs_g' | 'total_fat_g' | 'items'> & {
    items: FoodLogItem[]
  },
): import('./types').FoodLogEntry {
  return { ...base, ...sumItems(base.items) }
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

export function per100gFromOpenFoodFacts(product: {
  product_name?: string
  nutriments?: Record<string, number | undefined>
}): Per100gNutrients | null {
  const name = product.product_name?.trim()
  const n = product.nutriments
  if (!name || !n) return null
  const kcal = n['energy-kcal_100g'] ?? (n.energy_100g ? n.energy_100g / 4.184 : undefined)
  if (kcal == null) return null
  return {
    id: `off:${normalizeName(name)}`,
    name,
    source: 'open_food_facts',
    kcal: Math.round(kcal),
    protein_g: n.proteins_100g ?? 0,
    carbs_g: n.carbohydrates_100g ?? 0,
    fat_g: n.fat_100g ?? 0,
  }
}