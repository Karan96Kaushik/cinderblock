export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack'

export type FoodLogSource = 'photo' | 'text' | 'barcode' | 'manual'

export type FoodRefSource = 'ifct' | 'usda' | 'open_food_facts' | 'manual'

export type FoodLogItem = {
  id: string
  name: string
  qty_g: number
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
  food_ref?: string
  ref_source?: FoodRefSource
  confidence?: number
}

export type FoodLogEntry = {
  id: string
  eaten_at: string
  meal: MealType
  source: FoodLogSource
  items: FoodLogItem[]
  total_kcal: number
  total_protein_g: number
  total_carbs_g: number
  total_fat_g: number
  photo_path?: string | null
  notes?: string | null
}

export type NutritionTargets = {
  kcal_target: number
  protein_g_target: number
  carbs_g_target?: number | null
  fat_g_target?: number | null
  activity_factor: number
  deficit_kcal: number
  protein_g_per_kg: number
  source_scan_id?: string | null
  notes?: string | null
  updated_at?: string
}

export type BodyScanSummary = {
  id: string
  scanned_at: string
  weight_kg?: number | null
  bmr_kcal?: number | null
  fat_control_kg?: number | null
  target_weight_kg?: number | null
  recommended_intake_kcal?: number | null
}

export type ParsedFoodItemDraft = {
  name: string
  qty_g: number
  confidence: number
}

export type Per100gNutrients = {
  id: string
  name: string
  source: FoodRefSource
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
  aliases?: string[]
}

export function mealLabel(meal: MealType): string {
  switch (meal) {
    case 'breakfast':
      return 'Breakfast'
    case 'lunch':
      return 'Lunch'
    case 'dinner':
      return 'Dinner'
    case 'snack':
      return 'Snack'
  }
}

export function sumItems(items: FoodLogItem[]): Pick<FoodLogEntry, 'total_kcal' | 'total_protein_g' | 'total_carbs_g' | 'total_fat_g'> {
  return items.reduce(
    (acc, item) => ({
      total_kcal: acc.total_kcal + item.kcal,
      total_protein_g: acc.total_protein_g + item.protein_g,
      total_carbs_g: acc.total_carbs_g + item.carbs_g,
      total_fat_g: acc.total_fat_g + item.fat_g,
    }),
    { total_kcal: 0, total_protein_g: 0, total_carbs_g: 0, total_fat_g: 0 },
  )
}

export function newItemId(): string {
  return crypto.randomUUID()
}