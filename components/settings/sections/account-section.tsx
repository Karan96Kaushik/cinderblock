import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { paths } from '@/lib/routes'
import { clearLoginSkipped } from '@/lib/auth/login-skip'
import { friendlySyncMessage, syncStatusLine } from '@/lib/sync-status'
import { Haptic } from '@/lib/haptics'
import { SettingsGroup, SettingsRow } from '@/components/settings/rows'

export function AccountSection() {
  const navigate = useNavigate()
  const {
    user,
    isAuthenticated,
    isCloudEnabled,
    isSyncing,
    error,
    lastSyncedAt,
    logout,
    syncNow,
  } = useAuth()
  const [now, setNow] = useState(() => Date.now())
  const [signOutError, setSignOutError] = useState<string | null>(null)

  useEffect(() => {
    const tick = () => setNow(Date.now())
    const id = window.setInterval(tick, 30_000)
    window.addEventListener('focus', tick)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('focus', tick)
    }
  }, [])

  const status = syncStatusLine({
    cloudEnabled: isCloudEnabled,
    authenticated: isAuthenticated,
    syncing: isSyncing,
    error,
    lastSyncedAt,
    now,
  })

  const retry = () => {
    if (!isAuthenticated || !isCloudEnabled || isSyncing) return
    syncNow().catch(() => undefined)
  }

  const signOut = async () => {
    setSignOutError(null)
    try {
      await logout()
      Haptic.selection()
    } catch (err) {
      setSignOutError(friendlySyncMessage(err, "Couldn't sign out. Try again."))
      Haptic.error()
    }
  }

  return (
    <SettingsGroup label="Account">
      {isAuthenticated ? (
        <SettingsRow label="Signed in" value={user?.email || 'Account'} />
      ) : (
        <SettingsRow
          label="Sign in"
          value="Not signed in"
          chevron
          onClick={() => {
            clearLoginSkipped()
            navigate(paths.login())
          }}
        />
      )}
      <SettingsRow
        label="Sync"
        value={status.split(' · ')[0]}
        hint={status.includes(' · ') ? status.split(' · ').slice(1).join(' · ') : undefined}
        onClick={isAuthenticated && isCloudEnabled ? retry : undefined}
      />
      {isAuthenticated && (
        <SettingsRow label="Sign out" destructive onClick={() => void signOut()} />
      )}
      {signOutError && (
        <p className="px-3 py-2 font-mono text-[11px] text-neon-red">{signOutError}</p>
      )}
    </SettingsGroup>
  )
}
