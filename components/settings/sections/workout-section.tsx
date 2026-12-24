import { useSettings } from '@/hooks/use-settings'
import { paths } from '@/lib/routes'
import { SettingsGroup, SettingsLink } from '@/components/settings/rows'
import { useNotificationStatusLabel } from '@/components/settings/sub-screens/notifications-screen'

function formatMinutes(minutes: number): string {
  const rounded = Math.round(minutes * 10) / 10
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
  return `${text} min`
}

export function WorkoutSection() {
  const { settings } = useSettings()
  const rest = settings.autoStartRestTimer
    ? `Auto · ${formatMinutes(settings.restTimerMinutes)}`
    : formatMinutes(settings.restTimerMinutes)
  const volume = Math.round(settings.soundVolume * 100)
  const sounds = settings.soundEnabled ? `On · ${volume}%` : 'Off'
  const notifications = useNotificationStatusLabel()

  return (
    <SettingsGroup label="Workout">
      <SettingsLink label="Training profile" to={paths.settingsProfile()} />
      <SettingsLink label="Rest timer" value={rest} to={paths.settingsRestTimer()} />
      <SettingsLink label="Sounds" value={sounds} to={paths.settingsSounds()} />
      <SettingsLink label="Notifications" value={notifications} to={paths.settingsNotifications()} />
    </SettingsGroup>
  )
}
