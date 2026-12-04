import { Haptic } from '@/lib/haptics'
import { cn } from '@/lib/utils'
import {
  DARK_THEMES,
  LIGHT_THEMES,
  THEME_PRESETS,
  type ThemePresetKey,
} from '@/lib/settings'
import { useSettings } from '@/hooks/use-settings'

function ThemeSwatch({
  themeKey,
  selected,
  onSelect,
}: {
  themeKey: ThemePresetKey
  selected: boolean
  onSelect: () => void
}) {
  const preset = THEME_PRESETS[themeKey]
  const [bg, accent, glow] = preset.swatch

  return (
    <button
      type="button"
      onClick={onSelect}
      data-haptic="selection"
      className={cn(
        'w-full text-left rounded-xl border overflow-hidden transition-all min-h-11',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-orange/50',
        selected ? 'border-neon-orange/60 ring-1 ring-neon-orange/30' : 'border-border hover:border-muted-foreground',
      )}
    >
      <div
        className="h-10 flex items-end gap-1 p-2"
        style={{ background: `linear-gradient(135deg, ${bg} 0%, ${glow} 100%)` }}
      >
        <span className="w-5 h-5 rounded-md shrink-0 border border-white/10" style={{ backgroundColor: accent }} />
        <span className="flex-1 h-1.5 rounded-full opacity-80" style={{ backgroundColor: glow }} />
      </div>
      <div className="px-3 py-2" style={{ backgroundColor: preset.tokens.background }}>
        <div className="font-sans text-xs font-bold tracking-wider uppercase" style={{ color: preset.tokens.primaryText }}>
          {preset.label}
        </div>
      </div>
    </button>
  )
}

export function ThemeScreen() {
  const { settings, setTheme } = useSettings()

  return (
    <div className="max-w-2xl mx-auto px-4 pt-4 pb-28 space-y-4">
      <div>
        <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Dark</p>
        <div className="grid grid-cols-2 gap-2">
          {DARK_THEMES.map((key) => (
            <ThemeSwatch
              key={key}
              themeKey={key}
              selected={settings.theme === key}
              onSelect={() => {
                setTheme(key)
                Haptic.selection()
              }}
            />
          ))}
        </div>
      </div>
      <div>
        <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Light</p>
        <div className="grid grid-cols-2 gap-2">
          {LIGHT_THEMES.map((key) => (
            <ThemeSwatch
              key={key}
              themeKey={key}
              selected={settings.theme === key}
              onSelect={() => {
                setTheme(key)
                Haptic.selection()
              }}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
