import { Haptic } from '@/lib/haptics'
import { useSettings } from '@/hooks/use-settings'
import { clampRestTimerMinutes } from '@/lib/settings'
import { SettingsGroup, SettingsToggle } from '@/components/settings/rows'

function formatMinutes(minutes: number): string {
  const rounded = Math.round(minutes * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

export function RestTimerScreen() {
  const { settings, setAutoStartRestTimer, setRestTimerMinutes } = useSettings()

  const step = (delta: number) => {
    setRestTimerMinutes(clampRestTimerMinutes(Math.round((settings.restTimerMinutes + delta) * 2) / 2))
    Haptic.selection()
  }

  return (
    <div className="max-w-2xl mx-auto px-4 pt-4 pb-28 space-y-3">
      <SettingsGroup label="Rest timer">
        <SettingsToggle
          label="Auto-start between sets"
          checked={settings.autoStartRestTimer}
          ariaLabel="Auto-start rest timer between sets"
          onCheckedChange={(checked) => {
            setAutoStartRestTimer(checked)
            Haptic.selection()
          }}
        />
        <div className="min-h-11 px-3 py-2 flex items-center gap-3">
          <span className="flex-1 font-sans text-sm text-foreground">Duration</span>
          <button
            type="button"
            onClick={() => step(-0.5)}
            data-haptic="selection"
            aria-label="Shorter rest"
            className="min-h-11 min-w-11 rounded-lg border border-border font-mono text-lg text-foreground"
          >
            −
          </button>
          <span className="w-16 text-center font-mono text-sm text-neon-orange tabular-nums">
            {formatMinutes(settings.restTimerMinutes)} min
          </span>
          <button
            type="button"
            onClick={() => step(0.5)}
            data-haptic="selection"
            aria-label="Longer rest"
            className="min-h-11 min-w-11 rounded-lg border border-border font-mono text-lg text-foreground"
          >
            +
          </button>
        </div>
      </SettingsGroup>
      <p className="px-1 font-mono text-[10px] text-muted-foreground">0.5–10 min. Does not start after the last set.</p>
    </div>
  )
}
