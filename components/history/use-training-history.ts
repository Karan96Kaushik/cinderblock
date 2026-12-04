import { useCallback, useEffect, useMemo, useState } from 'react'
import { format, subDays } from 'date-fns'
import { useAuth } from '@/hooks/use-auth'
import { Haptic } from '@/lib/haptics'
import { friendlySyncMessage } from '@/lib/sync-status'
import { readGymLog, saveGymLog } from '@/lib/sync/storage'
import { TRAINING_LOG_EVENT } from '@/lib/sync/events'
import { getActiveProgram } from '@/lib/active-plan'
import { getWorkoutLabel, REST_DAY_KEY, type WorkoutKey } from '@/lib/program'
import {
  clearRunLog,
  deleteRunSession,
  readRunLog,
  removeRunsOlderThan,
  type RunSessionLog,
} from '@/lib/running'
import { initExercises, type GymStore } from '@/components/gym/gym-tracker'

export function useTrainingHistory() {
  const { token } = useAuth()
  const [gymStore, setGymStore] = useState<GymStore>({})
  const [runs, setRuns] = useState<RunSessionLog[]>([])
  const [actionError, setActionError] = useState<string | null>(null)

  const reload = useCallback(() => {
    setGymStore(readGymLog())
    setRuns(readRunLog())
  }, [])

  useEffect(() => {
    reload()
    window.addEventListener(TRAINING_LOG_EVENT, reload)
    return () => window.removeEventListener(TRAINING_LOG_EVENT, reload)
  }, [reload])

  const entries = useMemo(
    () =>
      Object.entries(gymStore)
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([date, log]) => ({ date, log })),
    [gymStore],
  )

  const guard = useCallback((fn: () => void) => {
    try {
      setActionError(null)
      fn()
    } catch (err) {
      setActionError(friendlySyncMessage(err, "Couldn't update history."))
      Haptic.error()
    }
  }, [])

  const persistGym = useCallback(
    (store: GymStore) => {
      setGymStore(store)
      saveGymLog(store, token)
    },
    [token],
  )

  const deleteWorkout = useCallback(
    (date: string) => {
      guard(() => {
        const next = { ...gymStore }
        delete next[date]
        persistGym(next)
        Haptic.warning()
      })
    },
    [guard, gymStore, persistGym],
  )

  const changeWorkout = useCallback(
    (date: string, key: WorkoutKey) => {
      const existing = gymStore[date]
      if (existing?.workoutKey === key) return
      guard(() => {
        if (key === REST_DAY_KEY) {
          persistGym({ ...gymStore, [date]: { workoutKey: REST_DAY_KEY, exercises: {} } })
        } else {
          const currentProgram = getActiveProgram()
          persistGym({
            ...gymStore,
            [date]: {
              workoutKey: key,
              workoutName: getWorkoutLabel(key),
              exercises: initExercises(key),
              programVersion: currentProgram.version,
            },
          })
        }
        Haptic.selection()
      })
    },
    [guard, gymStore, persistGym],
  )

  const removeWorkoutsOlderThan = useCallback(
    (days: number) => {
      guard(() => {
        const cutoff = format(subDays(new Date(), days), 'yyyy-MM-dd')
        const next = Object.fromEntries(Object.entries(gymStore).filter(([date]) => date >= cutoff))
        persistGym(next)
        Haptic.success()
      })
    },
    [guard, gymStore, persistGym],
  )

  const clearAllWorkouts = useCallback(() => {
    guard(() => {
      persistGym({})
      Haptic.success()
    })
  }, [guard, persistGym])

  const deleteRun = useCallback(
    (id: string) => {
      guard(() => {
        deleteRunSession(id)
        setRuns(readRunLog())
        Haptic.warning()
      })
    },
    [guard],
  )

  const removeRunsOlderThanDays = useCallback(
    (days: number) => {
      guard(() => {
        removeRunsOlderThan(days)
        setRuns(readRunLog())
        Haptic.success()
      })
    },
    [guard],
  )

  const clearAllRuns = useCallback(() => {
    guard(() => {
      clearRunLog()
      setRuns([])
      Haptic.success()
    })
  }, [guard])

  return {
    entries,
    runs,
    actionError,
    deleteWorkout,
    changeWorkout,
    removeWorkoutsOlderThan,
    clearAllWorkouts,
    deleteRun,
    removeRunsOlderThanDays,
    clearAllRuns,
  }
}
