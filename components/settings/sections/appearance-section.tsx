import { useSettings } from '@/hooks/use-settings'
import { FONT_PRESETS, FONT_SIZES, THEME_PRESETS } from '@/lib/settings'
import { paths } from '@/lib/routes'
import { SettingsGroup, SettingsLink } from '@/components/settings/rows'

export function AppearanceSection() {
  const { settings } = useSettings()
  const theme = THEME_PRESETS[settings.theme]?.label ?? 'Theme'
  const size = FONT_SIZES[settings.fontSize]?.label ?? 'Medium'
  const font = FONT_PRESETS[settings.fontPreset]?.label ?? ''
  const text = font ? `${size} · ${font}` : size

  return (
    <SettingsGroup label="Appearance">
      <SettingsLink label="Theme" value={theme} to={paths.settingsTheme()} />
      <SettingsLink label="Text size" value={text} to={paths.settingsText()} />
    </SettingsGroup>
  )
}
