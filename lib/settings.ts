import { applyTheme, normalizeThemeKey, type ThemePresetKey } from './themes'
import { notifySettingsChanged } from '@/lib/sync/events'

export type FontSizeKey = 'sm' | 'md' | 'lg' | 'xl'

export type FontPresetKey = 'cinderblock' | 'readable' | 'mono'

export type { ThemePresetKey }
export { THEME_PRESETS, DARK_THEMES, LIGHT_THEMES, normalizeThemeKey } from './themes'

export type AppSettings = {
  fontSize: FontSizeKey
  fontPreset: FontPresetKey
  theme: ThemePresetKey
  alwaysAwake: boolean
  autoStartRestTimer: boolean
  restTimerMinutes: number
  soundEnabled: boolean
  soundVolume: number
}

export const STORAGE_KEY = 'cinderblock_settings'

export const FONT_SIZES: Record<FontSizeKey, { label: string; scale: number }> = {
  sm: { label: 'Small', scale: 0.875 },
  md: { label: 'Medium', scale: 1 },
  lg: { label: 'Large', scale: 1.125 },
  xl: { label: 'Extra large', scale: 1.25 },
}

export const FONT_PRESETS: Record<
  FontPresetKey,
  { label: string; description: string; sans: string; mono: string }
> = {
  cinderblock: {
    label: 'Cinderblock',
    description: 'System headings and body',
    sans: "system-ui, -apple-system, 'Segoe UI', sans-serif",
    mono: "system-ui, -apple-system, 'Segoe UI', sans-serif",
  },
  readable: {
    label: 'Readable',
    description: 'System UI fonts for easier reading',
    sans: "system-ui, -apple-system, 'Segoe UI', sans-serif",
    mono: "ui-monospace, 'SF Mono', Menlo, monospace",
  },
  mono: {
    label: 'All mono',
    description: 'Share Tech Mono everywhere',
    sans: "'Share Tech Mono', monospace",
    mono: "'Share Tech Mono', monospace",
  },
}

export const DEFAULT_SETTINGS: AppSettings = {
  fontSize: 'md',
  fontPreset: 'readable',
  theme: 'night',
  alwaysAwake: true,
  autoStartRestTimer: false,
  restTimerMinutes: 2,
  soundEnabled: true,
  soundVolume: 0.7,
}

const MIN_REST_TIMER_MINUTES = 0.5
const MAX_REST_TIMER_MINUTES = 10

export function clampRestTimerMinutes(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_SETTINGS.restTimerMinutes
  return Math.min(MAX_REST_TIMER_MINUTES, Math.max(MIN_REST_TIMER_MINUTES, value))
}

export function readSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_SETTINGS
    const parsed = JSON.parse(raw) as Partial<AppSettings>
    return {
      fontSize: parsed.fontSize && parsed.fontSize in FONT_SIZES ? parsed.fontSize : 'md',
      fontPreset:
        parsed.fontPreset && parsed.fontPreset in FONT_PRESETS ? parsed.fontPreset : 'cinderblock',
      theme: normalizeThemeKey(parsed.theme),
      alwaysAwake: typeof parsed.alwaysAwake === 'boolean' ? parsed.alwaysAwake : true,
      autoStartRestTimer:
        typeof parsed.autoStartRestTimer === 'boolean'
          ? parsed.autoStartRestTimer
          : DEFAULT_SETTINGS.autoStartRestTimer,
      restTimerMinutes: clampRestTimerMinutes(parsed.restTimerMinutes),
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      soundVolume:
        typeof parsed.soundVolume === 'number' && parsed.soundVolume >= 0 && parsed.soundVolume <= 1
          ? parsed.soundVolume
          : 0.7,
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function writeSettings(settings: AppSettings, opts?: { silent?: boolean }) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  if (!opts?.silent) notifySettingsChanged(settings)
}

export function applySettings(settings: AppSettings) {
  const root = document.documentElement
  const fontPresetKey: FontPresetKey = Object.prototype.hasOwnProperty.call(
    FONT_PRESETS,
    settings.fontPreset,
  )
    ? settings.fontPreset
    : 'cinderblock'
  const fontSizeKey: FontSizeKey = Object.prototype.hasOwnProperty.call(FONT_SIZES, settings.fontSize)
    ? settings.fontSize
    : 'md'
  const preset = FONT_PRESETS[fontPresetKey]
  const scale = FONT_SIZES[fontSizeKey].scale

  applyTheme(settings.theme)

  root.style.setProperty('--font-orbitron', preset.sans)
  root.style.setProperty('--font-share-tech', preset.mono)
  root.style.setProperty('--app-font-scale', String(scale))
  root.dataset.fontPreset = fontPresetKey
  root.dataset.fontSize = fontSizeKey
}
