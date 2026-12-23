import { useCallback, useEffect, useMemo, useState } from 'react'
import { format } from 'date-fns'
import { useAuth } from '@/hooks/use-auth'
import { isSupabaseConfigured } from '@/utils/supabase'
import type { MealType, NutritionTargets } from '@/lib/nutrition/types'
import { newItemId, sumItems, type FoodLogEntry } from '@/lib/nutrition/types'
import { entryFromItems } from '@/lib/nutrition/grounding'
import {
  NUTRITION_CHANGED_EVENT,
  notifyNutritionChanged,
  readFoodLogsLocal,
  readTargetsLocal,
  writeFoodLogsLocal,
  writeTargetsLocal,
} from '@/lib/nutrition/local-store'
import {
  deleteFoodLog,
  deriveAndSaveTargets,
  fetchFoodLogs,
  fetchNutritionTargets,
  insertFoodLog,
  updateFoodLog,
  uploadNutritionPhoto,
} from '@/lib/nutrition/supabase-sync'

export function useNutrition(day?: string) {
  const { user, isAuthenticated } = useAuth()
  const selectedDay = day ?? format(new Date(), 'yyyy-MM-dd')
  const [logs, setLogs] = useState<FoodLogEntry[]>([])
  const [targets, setTargets] = useState<NutritionTargets | null>(null)
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      if (isAuthenticated && user?.id && isSupabaseConfigured()) {
        const [remoteLogs, remoteTargets] = await Promise.all([
          fetchFoodLogs(user.id, selectedDay),
          fetchNutritionTargets(user.id),
        ])
        setLogs(remoteLogs)
        if (remoteTargets) {
          setTargets(remoteTargets)
          writeTargetsLocal(remoteTargets)
        } else {
          const derived = await deriveAndSaveTargets(user.id)
          setTargets(derived)
          writeTargetsLocal(derived)
        }
        writeFoodLogsLocal(remoteLogs)
      } else {
        const local = readFoodLogsLocal().filter((e) => e.eaten_at.startsWith(selectedDay))
        setLogs(local)
        setTargets(readTargetsLocal())
      }
    } catch (error) {
      console.error('Nutrition load failed', error)
      const local = readFoodLogsLocal().filter((e) => e.eaten_at.startsWith(selectedDay))
      setLogs(local)
      setTargets(readTargetsLocal())
    } finally {
      setLoading(false)
    }
  }, [isAuthenticated, user?.id, selectedDay])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    const onChange = () => void reload()
    window.addEventListener(NUTRITION_CHANGED_EVENT, onChange)
    return () => window.removeEventListener(NUTRITION_CHANGED_EVENT, onChange)
  }, [reload])

  const totals = useMemo(() => {
    const merged = logs.reduce(
      (acc, log) => ({
        kcal: acc.kcal + log.total_kcal,
        protein: acc.protein + log.total_protein_g,
        carbs: acc.carbs + log.total_carbs_g,
        fat: acc.fat + log.total_fat_g,
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    )
    return merged
  }, [logs])

  const logsByMeal = useMemo(() => {
    const map: Record<MealType, FoodLogEntry[]> = {
      breakfast: [],
      lunch: [],
      dinner: [],
      snack: [],
    }
    for (const log of logs) map[log.meal].push(log)
    return map
  }, [logs])

  const saveLog = useCallback(
    async (entry: FoodLogEntry) => {
      const withEntry = (list: FoodLogEntry[]) =>
        [...list.filter((p) => p.id !== entry.id), entry].sort((a, b) =>
          b.eaten_at.localeCompare(a.eaten_at),
        )
      // Store before notifying: the reload that follows reads from here. Other days stay in place.
      writeFoodLogsLocal(withEntry(readFoodLogsLocal()))
      setLogs((prev) => withEntry(prev).filter((e) => e.eaten_at.startsWith(selectedDay)))
      if (isAuthenticated && user?.id && isSupabaseConfigured()) {
        await insertFoodLog(user.id, entry)
      }
      notifyNutritionChanged()
    },
    [isAuthenticated, user?.id, selectedDay],
  )

  const patchLog = useCallback(
    async (entry: FoodLogEntry) => {
      const stamped = entryFromItems(entry)
      setLogs((prev) => prev.map((p) => (p.id === stamped.id ? stamped : p)))
      const all = readFoodLogsLocal().map((p) => (p.id === stamped.id ? stamped : p))
      writeFoodLogsLocal(all)
      if (isAuthenticated && user?.id && isSupabaseConfigured()) {
        await updateFoodLog(user.id, stamped)
      }
      notifyNutritionChanged()
    },
    [isAuthenticated, user?.id],
  )

  const removeLog = useCallback(
    async (id: string) => {
      setLogs((prev) => prev.filter((p) => p.id !== id))
      writeFoodLogsLocal(readFoodLogsLocal().filter((p) => p.id !== id))
      if (isAuthenticated && user?.id && isSupabaseConfigured()) {
        await deleteFoodLog(user.id, id)
      }
      notifyNutritionChanged()
    },
    [isAuthenticated, user?.id],
  )

  const refreshTargets = useCallback(async () => {
    if (isAuthenticated && user?.id && isSupabaseConfigured()) {
      const derived = await deriveAndSaveTargets(user.id)
      setTargets(derived)
      writeTargetsLocal(derived)
      notifyNutritionChanged()
    }
  }, [isAuthenticated, user?.id])

  const uploadMealPhoto = useCallback(
    async (file: File, logId: string): Promise<string | null> => {
      if (!isAuthenticated || !user?.id || !isSupabaseConfigured()) return null
      return uploadNutritionPhoto(user.id, logId, file)
    },
    [isAuthenticated, user?.id],
  )

  const createEmptyLog = useCallback(
    (meal: MealType, source: FoodLogEntry['source']): FoodLogEntry => ({
      id: newItemId(),
      eaten_at: new Date().toISOString(),
      meal,
      source,
      items: [],
      ...sumItems([]),
    }),
    [],
  )

  return {
    selectedDay,
    logs,
    logsByMeal,
    targets,
    totals,
    loading,
    reload,
    saveLog,
    patchLog,
    removeLog,
    refreshTargets,
    uploadMealPhoto,
    createEmptyLog,
  }
}