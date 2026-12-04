import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Haptic } from '@/lib/haptics'
import { friendlySyncMessage } from '@/lib/sync-status'
import { usePushNotifications } from '@/hooks/use-push-notifications'

export function notificationStatusLabel(opts: {
  permission: NotificationPermission | 'unsupported' | 'loading'
  isEnabled: boolean
  isSupported: boolean
  isReady: boolean
}): string {
  if (!opts.isSupported || opts.permission === 'unsupported') return 'Unavailable'
  if (opts.permission === 'denied') return 'Blocked'
  if (opts.isEnabled) return 'On'
  if (opts.permission === 'loading' || !opts.isReady) return '…'
  return 'Off'
}

export function useNotificationStatusLabel(): string {
  const state = usePushNotifications()
  return notificationStatusLabel(state)
}

export function NotificationsScreen() {
  const {
    permission,
    isEnabled,
    isSupported,
    isReady,
    error,
    enableNotifications,
    sendTestNotification,
    checkSWStatus,
  } = usePushNotifications()
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)

  const handleEnable = async () => {
    setLoading(true)
    setMessage(null)
    setLocalError(null)
    const state = await checkSWStatus()
    if (state !== 'active') {
      setLocalError('Notifications are not ready. Refresh and try again.')
      setLoading(false)
      Haptic.warning()
      return
    }
    const ok = await enableNotifications()
    setLoading(false)
    if (ok) {
      setMessage('Notifications are on.')
      Haptic.success()
    } else {
      Haptic.error()
    }
  }

  const handleTest = async () => {
    setLocalError(null)
    const sent = await sendTestNotification('CINDERBLOCK', 'Test notification — your alerts are working.')
    if (sent) {
      setMessage('Test notification sent.')
      Haptic.success()
    } else if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
      setLocalError('Turn on notifications first.')
      Haptic.error()
    } else {
      setLocalError("Couldn't send a test. Check browser notification settings.")
      Haptic.error()
    }
  }

  const shownError = localError ?? (error ? friendlySyncMessage(error, "Couldn't enable notifications.") : null)

  return (
    <div className="max-w-2xl mx-auto px-4 pt-4 pb-28 space-y-3">
      <div className="rounded-xl border border-border bg-card/40 px-3 py-3 flex items-center justify-between gap-3 min-h-11">
        <span className="font-sans text-sm text-foreground">Status</span>
        <span className="font-mono text-xs text-muted-foreground">
          {notificationStatusLabel({ permission, isEnabled, isSupported, isReady })}
        </span>
      </div>

      {!isEnabled && isSupported && permission !== 'denied' && (
        <button
          type="button"
          onClick={() => void handleEnable()}
          disabled={loading || !isReady}
          data-haptic="success"
          className="w-full min-h-11 rounded-xl bg-neon-orange text-primary-foreground font-mono text-xs font-bold tracking-widest uppercase hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          Enable notifications
        </button>
      )}

      {permission === 'granted' && (
        <button
          type="button"
          onClick={() => void handleTest()}
          data-haptic="light"
          className="w-full min-h-11 rounded-xl border border-neon-orange/40 font-mono text-xs tracking-widest uppercase text-neon-orange hover:bg-neon-orange/10 transition-colors"
        >
          Send test notification
        </button>
      )}

      {permission === 'denied' && (
        <p className="font-mono text-[11px] text-neon-red">
          Notifications are blocked. Allow them in browser settings, then refresh.
        </p>
      )}
      {!isEnabled && permission !== 'denied' && (
        <p className="font-mono text-[10px] text-muted-foreground">
          On iPhone, add Cinderblock to your home screen first.
        </p>
      )}
      {shownError && <p className="font-mono text-[11px] text-neon-red">{shownError}</p>}
      {message && <p className="font-mono text-[11px] text-neon-yellow">{message}</p>}
    </div>
  )
}
