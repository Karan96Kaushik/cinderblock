import { supabase } from '@/utils/supabase'
import { v2From, fetchV2BodyScans } from '@/lib/v2/client'
import type { V2BodyScanRow, V2FoodLogRow, V2NutritionTargetsRow } from '@/lib/v2/database.types'
import type { BodyScanSummary, FoodLogEntry, MealType, NutritionTargets } from './types'
import { computeNutritionTargets } from './compute-targets'
import { getLatestMetrics } from '@/components/metrics/metrics-tracker'
import { fetchV2Profile } from '@/lib/v2/client'

const PRIVATE_BUCKET = 'cinderblock-v2-private'

function scanToSummary(row: V2BodyScanRow): BodyScanSummary {
  const data = row.data as {
    control?: { fatKg?: number }
    energy?: { recommendedIntakeKcal?: number }
  }
  return {
    id: row.id,
    scanned_at: row.scanned_at,
    weight_kg: row.weight_kg,
    bmr_kcal: row.bmr_kcal,
    fat_control_kg: data.control?.fatKg ?? null,
    target_weight_kg: null,
    recommended_intake_kcal: data.energy?.recommendedIntakeKcal ?? null,
  }
}

export async function fetchLatestBodyScan(userId: string): Promise<BodyScanSummary | null> {
  const rows = await fetchV2BodyScans(userId, 1)
  if (!rows[0]) return null
  return scanToSummary(rows[0])
}

function targetsFromV2(row: V2NutritionTargetsRow): NutritionTargets | null {
  if (row.target_kcal == null || row.protein_g == null) return null
  return {
    kcal_target: row.target_kcal,
    protein_g_target: row.protein_g,
    carbs_g_target: row.carbs_g,
    fat_g_target: row.fat_g,
    activity_factor: 1.55,
    deficit_kcal: row.tdee_kcal && row.target_kcal ? row.tdee_kcal - row.target_kcal : 500,
    protein_g_per_kg: 1.8,
    source_scan_id: row.derived_from_scan_id,
    notes: row.notes,
    updated_at: row.updated_at,
  }
}

function targetsToV2(userId: string, targets: NutritionTargets, tdee: number): V2NutritionTargetsRow {
  return {
    user_id: userId,
    goal: 'fat_loss',
    target_weight_kg: null,
    tdee_kcal: Math.round(tdee),
    target_kcal: Math.round(targets.kcal_target),
    protein_g: Math.round(targets.protein_g_target),
    carbs_g: targets.carbs_g_target != null ? Math.round(targets.carbs_g_target) : null,
    fat_g: targets.fat_g_target != null ? Math.round(targets.fat_g_target) : null,
    derived_from_scan_id: targets.source_scan_id ?? null,
    notes: targets.notes ?? null,
    updated_at: new Date().toISOString(),
  }
}

export async function fetchNutritionTargets(userId: string): Promise<NutritionTargets | null> {
  const { data, error } = await v2From('nutrition_targets').select('*').eq('user_id', userId).maybeSingle()
  if (error) throw error
  if (!data) return null
  return targetsFromV2(data as V2NutritionTargetsRow)
}

export async function upsertNutritionTargets(userId: string, targets: NutritionTargets, tdee: number): Promise<void> {
  const row = targetsToV2(userId, targets, tdee)
  const { error } = await v2From('nutrition_targets').upsert(row)
  if (error) throw error
}

export async function deriveAndSaveTargets(userId: string): Promise<NutritionTargets> {
  const scan = await fetchLatestBodyScan(userId)
  const profile = await fetchV2Profile(userId)
  const metrics = getLatestMetrics()
  const latest = metrics[0]
  const weight =
    scan?.weight_kg ??
    (latest?.weight ? parseFloat(latest.weight) : NaN) ??
    70
  const trainingDays = profile?.training_days_per_week ?? 3
  const targets = computeNutritionTargets({
    trainingDaysPerWeek: trainingDays,
    bodyweightKg: Number.isFinite(weight) ? weight : 70,
    scan,
  })
  const bmr =
    scan?.bmr_kcal && scan.bmr_kcal > 0
      ? scan.bmr_kcal
      : targets.kcal_target + targets.deficit_kcal
  const tdee = bmr * targets.activity_factor
  await upsertNutritionTargets(userId, targets, tdee)
  return targets
}

function rowToEntry(row: V2FoodLogRow): FoodLogEntry {
  const totals = (row.totals ?? {}) as {
    kcal?: number
    protein_g?: number
    carbs_g?: number
    fat_g?: number
  }
  const meal = (row.meal ?? 'lunch') as MealType
  return {
    id: row.id,
    eaten_at: row.eaten_at,
    meal,
    source: row.source,
    items: Array.isArray(row.items) ? (row.items as FoodLogEntry['items']) : [],
    total_kcal: Number(totals.kcal ?? 0),
    total_protein_g: Number(totals.protein_g ?? 0),
    total_carbs_g: Number(totals.carbs_g ?? 0),
    total_fat_g: Number(totals.fat_g ?? 0),
    photo_path: row.photo_path,
    notes: null,
  }
}

function entryToRow(userId: string, entry: FoodLogEntry): V2FoodLogRow {
  return {
    id: entry.id,
    user_id: userId,
    eaten_at: entry.eaten_at,
    meal: entry.meal,
    source: entry.source,
    items: entry.items,
    totals: {
      kcal: entry.total_kcal,
      protein_g: entry.total_protein_g,
      carbs_g: entry.total_carbs_g,
      fat_g: entry.total_fat_g,
    },
    photo_path: entry.photo_path ?? null,
    created_at: new Date().toISOString(),
  }
}

export async function fetchFoodLogs(userId: string, day?: string): Promise<FoodLogEntry[]> {
  let query = v2From('food_logs').select('*').eq('user_id', userId).order('eaten_at', { ascending: false })
  if (day) {
    query = query.gte('eaten_at', `${day}T00:00:00.000Z`).lte('eaten_at', `${day}T23:59:59.999Z`)
  }
  const { data, error } = await query.limit(200)
  if (error) throw error
  return (data ?? []).map((row) => rowToEntry(row as V2FoodLogRow))
}

export async function insertFoodLog(userId: string, entry: FoodLogEntry): Promise<FoodLogEntry> {
  const row = entryToRow(userId, entry)
  const { data, error } = await v2From('food_logs').upsert(row).select('*').single()
  if (error) throw error
  return rowToEntry(data as V2FoodLogRow)
}

export async function updateFoodLog(userId: string, entry: FoodLogEntry): Promise<void> {
  const row = entryToRow(userId, entry)
  const { error } = await v2From('food_logs')
    .update({
      items: row.items,
      totals: row.totals,
      meal: row.meal,
      photo_path: row.photo_path,
    })
    .eq('user_id', userId)
    .eq('id', entry.id)
  if (error) throw error
}

export async function deleteFoodLog(userId: string, id: string): Promise<void> {
  const { error } = await v2From('food_logs').delete().eq('user_id', userId).eq('id', id)
  if (error) throw error
}

export async function uploadNutritionPhoto(userId: string, logId: string, file: File): Promise<string | null> {
  const path = `${userId}/nutrition/${logId}/${file.name}`
  const { error } = await supabase.storage.from(PRIVATE_BUCKET).upload(path, file, { upsert: true })
  if (error) {
    console.error(error)
    return null
  }
  return path
}