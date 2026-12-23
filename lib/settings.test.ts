// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SETTINGS_EVENT } from '@/lib/sync/events'
import { applySettings, clampRestTimerMinutes, DEFAULT_SETTINGS, readSettings, STORAGE_KEY, writeSettings } from './settings'
import { DARK_THEMES, LIGHT_THEMES, normalizeThemeKey, THEME_PRESETS } from './themes'

beforeEach(() => localStorage.clear())

describe('reading settings', () => {
  it('starts with the defaults and returns what was saved', () => {
    expect(readSettings()).toEqual(DEFAULT_SETTINGS)
    const saved = { ...DEFAULT_SETTINGS, theme: 'cream', restTimerMinutes: 3.5, soundVolume: 0 } as const
    writeSettings(saved)
    expect(readSettings()).toEqual(saved)
  })

  it('replaces only the values that are invalid', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ fontSize: 'huge', theme: 'nope', soundVolume: 5, restTimerMinutes: '3', alwaysAwake: false }),
    )
    expect(readSettings()).toMatchObject({
      fontSize: 'md', theme: 'night', soundVolume: 0.7, restTimerMinutes: 2, alwaysAwake: false,
    })
    localStorage.setItem(STORAGE_KEY, '{oops')
    expect(readSettings()).toEqual(DEFAULT_SETTINGS)
  })

  it('keeps the rest timer between 30 seconds and 10 minutes', () => {
    expect([0, 0.5, 4, 99, NaN, null].map(clampRestTimerMinutes)).toEqual([0.5, 0.5, 4, 10, 2, 2])
  })
})

describe('saving settings', () => {
  it('announces the change unless told not to', () => {
    const heard = vi.fn()
    window.addEventListener(SETTINGS_EVENT, heard)
    writeSettings(DEFAULT_SETTINGS, { silent: true })
    expect(heard).not.toHaveBeenCalled()
    writeSettings(DEFAULT_SETTINGS)
    expect(heard).toHaveBeenCalledTimes(1)
    window.removeEventListener(SETTINGS_EVENT, heard)
  })
})

describe('themes', () => {
  it('maps retired theme names to a current one', () => {
    expect(['orange', 'ash', 'daylight', 'blue', 'toString', 7].map(normalizeThemeKey)).toEqual([
      'night', 'cream', 'white', 'blue', 'night', 'night',
    ])
  })

  it('offers every theme in the list for its mode', () => {
    const byMode = (mode: string) =>
      Object.entries(THEME_PRESETS).filter(([, preset]) => preset.mode === mode).map(([key]) => key).sort()
    expect([...DARK_THEMES].sort()).toEqual(byMode('dark'))
    expect([...LIGHT_THEMES].sort()).toEqual(byMode('light'))
  })

  it('puts the theme and text size on the page', () => {
    document.head.innerHTML = '<meta name="theme-color" content="">'
    applySettings({ ...DEFAULT_SETTINGS, theme: 'cream', fontSize: 'lg' })
    const root = document.documentElement
    expect(root.dataset).toMatchObject({ theme: 'cream', themeMode: 'light', fontSize: 'lg' })
    expect(root.style.getPropertyValue('--app-font-scale')).toBe('1.125')
    expect(document.querySelector('meta')!.content).toBe(THEME_PRESETS.cream.tokens.themeColor)
  })
})
