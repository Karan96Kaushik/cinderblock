import type { FoodLogEntry, NutritionTargets } from './types'

const FOOD_LOGS_KEY = 'cinderblock_food_logs_v1'
const TARGETS_KEY = 'cinderblock_nutrition_targets_v1'

export function readFoodLogsLocal(): FoodLogEntry[] {
  try {
    const raw = localStorage.getItem(FOOD_LOGS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as FoodLogEntry[]
    return [...parsed].sort((a, b) => b.eaten_at.localeCompare(a.eaten_at))
  } catch {
    return []
  }
}

export function writeFoodLogsLocal(entries: FoodLogEntry[]) {
  localStorage.setItem(FOOD_LOGS_KEY, JSON.stringify(entries))
}

export function readTargetsLocal(): NutritionTargets | null {
  try {
    const raw = localStorage.getItem(TARGETS_KEY)
    if (!raw) return null
    return JSON.parse(raw) as NutritionTargets
  } catch {
    return null
  }
}

export function writeTargetsLocal(targets: NutritionTargets) {
  localStorage.setItem(TARGETS_KEY, JSON.stringify(targets))
}

export const NUTRITION_CHANGED_EVENT = 'cinderblock_nutrition_changed'

export function notifyNutritionChanged() {
  window.dispatchEvent(new Event(NUTRITION_CHANGED_EVENT))
}