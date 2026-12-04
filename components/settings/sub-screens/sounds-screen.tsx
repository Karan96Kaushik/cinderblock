import { Slider } from '@/components/ui/slider'
import { Haptic } from '@/lib/haptics'
import { Sound } from '@/lib/sounds'
import { useSettings } from '@/hooks/use-settings'
import { SettingsGroup, SettingsToggle } from '@/components/settings/rows'

export function SoundsScreen() {
  const { settings, setSoundEnabled, setSoundVolume } = useSettings()
  const volumePercent = Math.round(settings.soundVolume * 100)

  return (
    <div className="max-w-2xl mx-auto px-4 pt-4 pb-28 space-y-3">
      <SettingsGroup label="Sounds">
        <SettingsToggle
          label="Workout sounds"
          checked={settings.soundEnabled}
          ariaLabel="Enable workout sounds"
          onCheckedChange={(checked) => {
            setSoundEnabled(checked)
            Haptic.selection()
            if (checked) Sound.preview('exerciseChange')
          }}
        />
        <div className={settings.soundEnabled ? 'px-3 py-3 space-y-2' : 'px-3 py-3 space-y-2 opacity-50 pointer-events-none'}>
          <div className="flex items-center justify-between">
            <span className="font-sans text-sm text-foreground">Volume</span>
            <span className="font-mono text-xs text-neon-orange tabular-nums">{volumePercent}%</span>
          </div>
          <Slider
            value={[volumePercent]}
            min={0}
            max={100}
            step={5}
            onValueChange={([value]) => setSoundVolume(value / 100)}
            aria-label="Sound volume"
            className="h-11"
          />
        </div>
      </SettingsGroup>
      <button
        type="button"
        onClick={() => {
          Sound.preview('timerComplete')
          Haptic.selection()
        }}
        disabled={!settings.soundEnabled}
        data-haptic="light"
        className="w-full min-h-11 rounded-xl border border-neon-orange/40 font-mono text-xs tracking-widest uppercase text-neon-orange hover:bg-neon-orange/10 transition-colors disabled:opacity-40"
      >
        Preview timer sound
      </button>
    </div>
  )
}
