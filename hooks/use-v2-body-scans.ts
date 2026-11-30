import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { fetchV2BodyScans } from '@/lib/v2/client'
import type { V2BodyScanRow } from '@/lib/v2/database.types'

/** Stub hook for BCA feature PR — no upload UI here. */
export function useV2BodyScans(limit = 20) {
  const { user } = useAuth()
  const [scans, setScans] = useState<V2BodyScanRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  const refresh = useCallback(async () => {
    if (!user?.id) {
      setScans([])
      return
    }
    setLoading(true)
    setError(null)
    try {
      setScans(await fetchV2BodyScans(user.id, limit))
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)))
    } finally {
      setLoading(false)
    }
  }, [user?.id, limit])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { scans, loading, error, refresh }
}