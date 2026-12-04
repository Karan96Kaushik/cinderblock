import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { Haptic } from '@/lib/haptics'
import { friendlySyncMessage } from '@/lib/sync-status'
import { invokeAmplifyTest, isAmplifyTestConfigured } from '@/lib/amplify/test-function'
import { SettingsGroup } from '@/components/settings/rows'

export function DeveloperSection() {
  const { isAuthenticated, isSupabaseEnabled, authBackend } = useAuth()
  const cloudEnabled = isSupabaseEnabled && isAuthenticated && authBackend === 'supabase'
  const configured = isAmplifyTestConfigured()
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleTest = async () => {
    setLoading(true)
    setMessage(null)
    setError(null)
    try {
      const result = await invokeAmplifyTest()
      if (!result.ok) {
        setError(friendlySyncMessage(result.error ?? 'Server test failed', 'Server test failed.'))
        Haptic.error()
        return
      }
      const detail = result.hasSettingsRow ? 'Settings found' : 'No settings saved yet'
      setMessage(result.message ? `${result.message} · ${detail}` : detail)
      Haptic.success()
    } catch (err) {
      setError(friendlySyncMessage(err, 'Server test failed.'))
      Haptic.error()
    } finally {
      setLoading(false)
    }
  }

  return (
    <SettingsGroup label="Developer">
      <button
        type="button"
        onClick={() => void handleTest()}
        disabled={loading || !cloudEnabled || !configured}
        data-haptic="selection"
        className="w-full min-h-11 px-3 flex items-center justify-between gap-3 text-left disabled:opacity-50"
      >
        <span className="font-sans text-sm text-foreground">Server test</span>
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin text-neon-orange" />
        ) : (
          <span className="font-mono text-xs text-muted-foreground">Run</span>
        )}
      </button>
      {!cloudEnabled && (
        <p className="px-3 pb-2 font-mono text-[10px] text-muted-foreground">Sign in to run the server test.</p>
      )}
      {cloudEnabled && !configured && (
        <p className="px-3 pb-2 font-mono text-[10px] text-muted-foreground">
          This build has no server test URL.
        </p>
      )}
      {error && <p className="px-3 pb-2 font-mono text-[11px] text-neon-red">{error}</p>}
      {message && <p className="px-3 pb-2 font-mono text-[11px] text-neon-yellow">{message}</p>}
    </SettingsGroup>
  )
}
