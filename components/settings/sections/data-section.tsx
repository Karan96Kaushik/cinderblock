import { paths } from '@/lib/routes'
import { SettingsGroup, SettingsLink } from '@/components/settings/rows'

export function DataSection() {
  return (
    <SettingsGroup label="Data">
      <SettingsLink label="Backup & restore" to={paths.settingsBackup()} />
      <SettingsLink label="Clear history" destructive to={paths.settingsHistoryCleanup()} />
    </SettingsGroup>
  )
}
