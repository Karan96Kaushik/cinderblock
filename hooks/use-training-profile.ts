import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { loadProfile, saveProfile } from '@/lib/profile/profile-store'
import { EMPTY_PROFILE, type TrainingProfile } from '@/lib/profile/training-profile'

/** The signed-in user's saved profile. `profile` stays null until it has really been read. */
export function useTrainingProfile() {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [profile, setProfile] = useState<TrainingProfile | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    setProfile(null)
    setFailed(false)
    if (!userId) return
    let current = true
    loadProfile(userId).then(
      (loaded) => current && setProfile(loaded ?? EMPTY_PROFILE),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [userId, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  const save = useCallback(
    async (patch: Partial<TrainingProfile>) => {
      if (!userId) throw new Error('Not signed in')
      setProfile(await saveProfile(userId, patch))
    },
    [userId],
  )

  return { userId, profile, failed, retry, save }
}
