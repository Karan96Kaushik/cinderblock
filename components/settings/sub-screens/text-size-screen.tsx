import { RotateCcw } from 'lucide-react'
import { Haptic } from '@/lib/haptics'
import { cn } from '@/lib/utils'
import {
  FONT_PRESETS,
  FONT_SIZES,
  type FontPresetKey,
  type FontSizeKey,
} from '@/lib/settings'
import { useSettings } from '@/hooks/use-settings'

export function TextSizeScreen() {
  const { settings, setFontSize, setFontPreset, resetSettings } = useSettings()
  const activeFont = FONT_PRESETS[settings.fontPreset] ?? FONT_PRESETS.cinderblock

  return (
    <div className="max-w-2xl mx-auto px-4 pt-4 pb-28 space-y-4">
      <div>
        <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Size</p>
        <div className="grid grid-cols-4 gap-2">
          {(Object.keys(FONT_SIZES) as FontSizeKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setFontSize(key)
                Haptic.selection()
              }}
              data-haptic="selection"
              className={cn(
                'min-h-11 rounded-lg border font-mono text-[10px] tracking-wider uppercase transition-colors px-1',
                settings.fontSize === key
                  ? 'bg-neon-orange/20 border-neon-orange/50 text-neon-orange'
                  : 'border-border text-muted-foreground hover:border-muted-foreground',
              )}
            >
              {FONT_SIZES[key].label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Font</p>
        <div className="rounded-xl border border-border bg-card/40 divide-y divide-border overflow-hidden">
          {(Object.keys(FONT_PRESETS) as FontPresetKey[]).map((key) => {
            const preset = FONT_PRESETS[key]
            const selected = settings.fontPreset === key
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setFontPreset(key)
                  Haptic.selection()
                }}
                data-haptic="selection"
                className={cn(
                  'w-full min-h-11 px-3 text-left font-sans text-sm',
                  selected ? 'text-neon-orange' : 'text-foreground',
                )}
                style={{ fontFamily: preset.sans }}
              >
                {preset.label}
              </button>
            )
          })}
        </div>
      </div>

      <p
        className="font-sans text-sm text-foreground"
        style={{ fontFamily: activeFont.sans, fontSize: `${FONT_SIZES[settings.fontSize].scale}rem` }}
      >
        Preview · MARK DONE
      </p>

      <button
        type="button"
        onClick={() => {
          resetSettings()
          Haptic.light()
        }}
        data-haptic="light"
        className="flex items-center gap-2 font-mono text-xs text-muted-foreground hover:text-neon-orange transition-colors min-h-11"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        Reset appearance to defaults
      </button>
    </div>
  )
}
