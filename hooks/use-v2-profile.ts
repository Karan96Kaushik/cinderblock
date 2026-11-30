import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { fetchV2Profile, upsertV2Profile } from '@/lib/v2/client'
import type { V2ProfileRow } from '@/lib/v2/database.types'

/** Stub hook for onboarding / profile feature PRs. */
export function useV2Profile() {
  const { user } = useAuth()
  const [profile, setProfile] = useState<V2ProfileRow | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  const refresh = useCallback(async () => {
    if (!user?.id) {
      setProfile(null)
      return
    }
    setLoading(true)
    setError(null)
    try {
      setProfile(await fetchV2Profile(user.id))
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)))
    } finally {
      setLoading(false)
    }
  }, [user?.id])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const save = useCallback(
    async (patch: Partial<V2ProfileRow>) => {
      if (!user?.id) throw new Error('Not signed in')
      const next = await upsertV2Profile({ user_id: user.id, ...patch })
      setProfile(next)
      return next
    },
    [user?.id],
  )

  return { profile, loading, error, refresh, save }
}