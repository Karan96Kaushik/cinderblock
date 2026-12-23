# Theme

## Part 1: compact token summary

The app ships the **night** preset by default (`DEFAULT_SETTINGS.theme` in `lib/settings.ts`), applied at runtime by `applyTheme`. The orange "fire" values in `src/index.css` are overridden before first use and are NOT the brand. Legacy names such as `--neon-orange` resolve to mint.

| Token | Night value |
| --- | --- |
| background | `oklch(0.17 0.032 255)` |
| foreground | `oklch(0.86 0.02 200)` |
| card | `oklch(0.215 0.028 255)` |
| cardForeground | `oklch(0.86 0.02 200)` |
| popover | `oklch(0.20 0.03 255)` |
| popoverForeground | `oklch(0.86 0.02 200)` |
| primary | `oklch(0.84 0.14 168)` |
| primaryForeground | `oklch(0.17 0.032 255)` |
| secondary | `oklch(0.24 0.03 255)` |
| secondaryForeground | `oklch(0.70 0.03 200)` |
| muted | `oklch(0.26 0.028 255)` |
| mutedForeground | `oklch(0.68 0.03 210)` |
| accent | `oklch(0.78 0.12 168)` |
| accentForeground | `oklch(0.17 0.032 255)` |
| destructive | `oklch(0.55 0.18 25)` |
| destructiveForeground | `oklch(0.95 0.01 200)` |
| border | `oklch(0.32 0.03 255)` |
| input | `oklch(0.22 0.03 255)` |
| ring | `oklch(0.84 0.14 168)` |
| primaryText | `oklch(0.86 0.02 200)` |
| secondaryText | `oklch(0.68 0.03 210)` |
| accentText | `oklch(0.84 0.14 168)` |
| neonOrange | `oklch(0.84 0.14 168)` |
| neonRed | `oklch(0.55 0.18 30)` |
| neonYellow | `oklch(0.86 0.11 155)` |
| neonAmber | `oklch(0.74 0.08 200)` |
| gridColor | `oklch(0.28 0.03 255)` |
| themeColor | `#0e1c33` |
| cyberVignette | `radial-gradient(ellipse at center, transparent 0%, transparent 100%)` |

- Fonts: `system-ui, -apple-system, 'Segoe UI', sans-serif` for headings and body; `ui-monospace, 'SF Mono', Menlo, monospace` for small labels. Orbitron and Share Tech Mono are loaded but not used by default.
- Type in use: hero `text-3xl` bold, section `text-lg` bold, body `text-sm`, labels `text-xs`.
- Radius: base 1.25rem; cards 1.4rem; hero 1.75rem; buttons are full pills, at least 48px high.
- Depth: 1px borders at 60% opacity on flat cards. Little or no shadow, no glow.
- Spacing: Tailwind 4px scale; content width `max-w-3xl` in the app. Breakpoints: Tailwind defaults.

## Part 2: raw source

There is no Tailwind config file (Tailwind 4, configured in CSS).

`src/index.css`

```css
@import 'tailwindcss';
@import 'tw-animate-css';

@source "../index.html";
@source "../src/**/*.{html,js,ts,jsx,tsx}";
@source "../components/**/*.{html,js,ts,jsx,tsx}";

@custom-variant dark (&:is(.dark *));

:root {
  --font-orbitron: 'Orbitron', sans-serif;
  --font-share-tech: 'Share Tech Mono', monospace;
  --app-font-scale: 1;

  /* CINDERBLOCK Dark Theme - Orange/Red/Yellow Fire Theme */
  --background: oklch(0.07 0.025 25);
  --foreground: oklch(0.95 0.04 65);
  --card: oklch(0.11 0.03 28);
  --card-foreground: oklch(0.95 0.04 65);
  --popover: oklch(0.09 0.025 28);
  --popover-foreground: oklch(0.95 0.04 65);
  --primary: oklch(0.72 0.22 42);
  --primary-foreground: oklch(0.08 0.02 25);
  --secondary: oklch(0.14 0.04 28);
  --secondary-foreground: oklch(0.92 0.04 65);
  --muted: oklch(0.17 0.035 28);
  --muted-foreground: oklch(0.58 0.04 55);
  --accent: oklch(0.63 0.26 22);
  --accent-foreground: oklch(0.08 0.02 25);
  --destructive: oklch(0.52 0.27 22);
  --destructive-foreground: oklch(0.95 0 0);
  --border: oklch(0.26 0.07 32);
  --input: oklch(0.14 0.03 28);
  --ring: oklch(0.72 0.22 42);
  --chart-1: oklch(0.72 0.22 42);
  --chart-2: oklch(0.63 0.26 22);
  --chart-3: oklch(0.85 0.19 88);
  --chart-4: oklch(0.58 0.22 32);
  --chart-5: oklch(0.7 0.18 58);
  --radius: 1.25rem;
  --sidebar: oklch(0.09 0.025 25);
  --sidebar-foreground: oklch(0.95 0.04 65);
  --sidebar-primary: oklch(0.72 0.22 42);
  --sidebar-primary-foreground: oklch(0.08 0.02 25);
  --sidebar-accent: oklch(0.17 0.035 28);
  --sidebar-accent-foreground: oklch(0.92 0.04 65);
  --sidebar-border: oklch(0.26 0.07 32);
  --sidebar-ring: oklch(0.72 0.22 42);

  /* Cybercore Custom Colors - Fire Theme */
  --neon-orange: oklch(0.75 0.24 42);
  --neon-red:    oklch(0.62 0.28 22);
  --neon-yellow: oklch(0.88 0.20 90);
  --neon-amber:  oklch(0.72 0.22 58);
  --neon-green:  oklch(0.80 0.20 150);
  --grid-color:  oklch(0.28 0.07 32);

  /* Semantic text colors — overridden by theme presets */
  --text-primary: var(--foreground);
  --text-secondary: var(--muted-foreground);
  --text-accent: var(--neon-orange);

  /* CyberGrid overlay — overridden by theme presets */
  --cyber-vignette: radial-gradient(ellipse at center, transparent 0%, oklch(0.08 0.03 45 / 0.9) 100%);
  --cyber-grid-opacity: 0.5;
  --cyber-scanline-opacity: 0.2;
}

.dark {
  --background: oklch(0.07 0.025 25);
  --foreground: oklch(0.95 0.04 65);
  --card: oklch(0.11 0.03 28);
  --card-foreground: oklch(0.95 0.04 65);
  --popover: oklch(0.09 0.025 28);
  --popover-foreground: oklch(0.95 0.04 65);
  --primary: oklch(0.72 0.22 42);
  --primary-foreground: oklch(0.08 0.02 25);
  --secondary: oklch(0.14 0.04 28);
  --secondary-foreground: oklch(0.92 0.04 65);
  --muted: oklch(0.17 0.035 28);
  --muted-foreground: oklch(0.58 0.04 55);
  --accent: oklch(0.63 0.26 22);
  --accent-foreground: oklch(0.08 0.02 25);
  --destructive: oklch(0.52 0.27 22);
  --destructive-foreground: oklch(0.95 0 0);
  --border: oklch(0.26 0.07 32);
  --input: oklch(0.14 0.03 28);
  --ring: oklch(0.72 0.22 42);
  --chart-1: oklch(0.72 0.22 42);
  --chart-2: oklch(0.63 0.26 22);
  --chart-3: oklch(0.85 0.19 88);
  --chart-4: oklch(0.58 0.22 32);
  --chart-5: oklch(0.7 0.18 58);
  --sidebar: oklch(0.09 0.025 25);
  --sidebar-foreground: oklch(0.95 0.04 65);
  --sidebar-primary: oklch(0.72 0.22 42);
  --sidebar-primary-foreground: oklch(0.08 0.02 25);
  --sidebar-accent: oklch(0.17 0.035 28);
  --sidebar-accent-foreground: oklch(0.92 0.04 65);
  --sidebar-border: oklch(0.26 0.07 32);
  --sidebar-ring: oklch(0.72 0.22 42);
}

@theme inline {
  --font-sans: var(--font-orbitron);
  --font-mono: var(--font-share-tech);
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-destructive-foreground: var(--destructive-foreground);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
  --color-chart-4: var(--chart-4);
  --color-chart-5: var(--chart-5);
  --radius-sm: calc(var(--radius) - 2px);
  --radius-md: var(--radius);
  --radius-lg: calc(var(--radius) + 4px);
  --radius-xl: calc(var(--radius) + 8px);
  --color-sidebar: var(--sidebar);
  --color-sidebar-foreground: var(--sidebar-foreground);
  --color-sidebar-primary: var(--sidebar-primary);
  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);
  --color-sidebar-accent: var(--sidebar-accent);
  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);
  --color-sidebar-border: var(--sidebar-border);
  --color-sidebar-ring: var(--sidebar-ring);
  --color-neon-orange: var(--neon-orange);
  --color-neon-red:    var(--neon-red);
  --color-neon-yellow: var(--neon-yellow);
  --color-neon-amber:  var(--neon-amber);
  --color-neon-green:  var(--neon-green);
  --color-grid:        var(--grid-color);
  --color-text-primary: var(--text-primary);
  --color-text-secondary: var(--text-secondary);
  --color-text-accent: var(--text-accent);
}

@layer base {
  * {
    @apply border-border outline-ring/50;
  }
  html {
    font-size: calc(16px * var(--app-font-scale));
  }
  body {
    @apply bg-background text-text-primary;
  }
}

/* ============================================================
   CINDERBLOCK ANIMATIONS — FIRE EDITION
   ============================================================ */
@keyframes glitch {
  0%, 100% {
    transform: translate(0);
    text-shadow:
      0 0 3px var(--neon-orange),
      0 0 8px var(--neon-orange),
      0 0 18px var(--neon-orange);
  }
  20% {
    transform: translate(-3px, 2px);
    text-shadow:
      -2px 0 var(--neon-red),
       2px 0 var(--neon-yellow);
  }
  40% {
    transform: translate(-2px, -2px);
    text-shadow:
       2px 0 var(--neon-red),
      -2px 0 var(--neon-yellow);
  }
  60% {
    transform: translate(3px, 2px);
    text-shadow:
      -2px 0 var(--neon-yellow),
       2px 0 var(--neon-red);
  }
  80% {
    transform: translate(2px, -3px);
    text-shadow:
       2px 0 var(--neon-yellow),
      -2px 0 var(--neon-red);
  }
}

@keyframes scanline {
  0%   { transform: translateY(-100%); }
  100% { transform: translateY(100vh); }
}

@keyframes pulse-neon {
  0%, 100% {
    opacity: 1;
    box-shadow:
      0 0 6px  var(--neon-orange),
      0 0 14px var(--neon-orange),
      0 0 28px var(--neon-orange),
      0 0 50px var(--neon-red);
  }
  50% {
    opacity: 0.85;
    box-shadow:
      0 0 12px var(--neon-orange),
      0 0 24px var(--neon-orange),
      0 0 50px var(--neon-orange),
      0 0 80px var(--neon-red);
  }
}

@keyframes float {
  0%, 100% { transform: translateY(0); }
  50%       { transform: translateY(-10px); }
}

@keyframes fire-flicker {
  0%, 100% { opacity: 1;    filter: brightness(1);    }
  20%       { opacity: 0.92; filter: brightness(1.12); }
  50%       { opacity: 0.97; filter: brightness(0.93); }
  75%       { opacity: 0.94; filter: brightness(1.07); }
}

@keyframes ember-drift {
  0%   { transform: translate(0, 0) scale(1);        opacity: 0.8; }
  50%  { transform: translate(-8px, -30px) scale(0.8); opacity: 0.5; }
  100% { transform: translate(4px, -60px) scale(0.4);  opacity: 0; }
}

.animate-glitch      { animation: glitch 2.4s infinite; }
.animate-scanline    { animation: scanline 7s linear infinite; }
.animate-pulse-neon  { animation: pulse-neon 2s ease-in-out infinite; }
.animate-float       { animation: float 3s ease-in-out infinite; }
.animate-fire        { animation: fire-flicker 0.55s ease-in-out infinite; }
.animate-ember       { animation: ember-drift 2s ease-out infinite; }

/* ============================================================
   CINDERBLOCK GRID BACKGROUND
   ============================================================ */
.cyber-grid {
  background-image:
    linear-gradient(var(--grid-color) 1px, transparent 1px),
    linear-gradient(90deg, var(--grid-color) 1px, transparent 1px);
  background-size: 50px 50px;
}

.cyber-grid-layer {
  opacity: var(--cyber-grid-opacity);
}

.cyber-vignette {
  background: var(--cyber-vignette);
}

.cyber-scanline {
  background-color: color-mix(in oklch, var(--neon-orange) calc(var(--cyber-scanline-opacity) * 100%), transparent);
  box-shadow: 0 0 20px color-mix(in oklch, var(--neon-orange) calc(var(--cyber-scanline-opacity) * 100%), transparent);
}

/* ============================================================
   NEON GLOW UTILITIES — FIRE PALETTE
   ============================================================ */
.neon-text-orange {
  text-shadow:
    0 0 4px  var(--neon-orange),
    0 0 10px var(--neon-orange),
    /* 0 0 22px var(--neon-orange), */
    0 0 44px var(--neon-red);
}

.neon-text-red {
  text-shadow:
    0 0 4px  var(--neon-red),
    0 0 10px var(--neon-red),
    0 0 22px var(--neon-red),
    0 0 44px oklch(0.45 0.3 18);
}

.neon-text-yellow {
  text-shadow:
    0 0 4px  var(--neon-yellow),
    0 0 10px var(--neon-yellow),
    0 0 22px var(--neon-yellow),
    0 0 44px var(--neon-amber);
}

.neon-border-orange {
  box-shadow:
    0 0 6px  var(--neon-orange),
    0 0 14px var(--neon-orange),
    inset 0 0 6px color-mix(in oklch, var(--neon-orange) 25%, transparent);
}

/* Light themes — no vignette, softer glows, solid home surfaces */
[data-theme-mode='light'] .cyber-vignette {
  display: none;
}

[data-theme-mode='light'] .neon-text-orange {
  text-shadow:
    0 0 2px color-mix(in oklch, var(--neon-orange) 35%, transparent),
    0 0 8px color-mix(in oklch, var(--neon-orange) 20%, transparent);
}

[data-theme-mode='light'] .neon-border-orange {
  box-shadow:
    0 0 4px color-mix(in oklch, var(--neon-orange) 45%, transparent),
    0 0 10px color-mix(in oklch, var(--neon-orange) 25%, transparent),
    inset 0 0 4px color-mix(in oklch, var(--neon-orange) 12%, transparent);
}

[data-theme-mode='light'] .home-surface {
  background-color: color-mix(in oklch, var(--card) 94%, var(--background));
}

[data-theme-mode='light'] .home-surface-muted {
  background-color: color-mix(in oklch, var(--card) 88%, var(--background));
}

[data-theme-mode='light'] .home-page-panel [class*='bg-card'] {
  background-color: color-mix(in oklch, var(--card) 94%, var(--background));
}

/* Status pills — fixed hues so status reads the same across theme presets */
.status-pill-complete {
  color: oklch(0.8 0.18 150);
  background-color: oklch(0.72 0.18 150 / 0.16);
  border-color: oklch(0.72 0.18 150 / 0.45);
}

.status-pill-progress {
  color: oklch(0.86 0.16 85);
  background-color: oklch(0.8 0.16 85 / 0.14);
  border-color: oklch(0.8 0.16 85 / 0.45);
}

.status-pill-run {
  color: oklch(0.8 0.06 240);
  background-color: oklch(0.7 0.06 240 / 0.16);
  border-color: oklch(0.7 0.06 240 / 0.4);
}

.status-pill-neutral {
  color: var(--muted-foreground);
  background-color: var(--muted);
  border-color: var(--border);
}

[data-theme-mode='light'] .status-pill-complete {
  color: oklch(0.45 0.14 150);
}

[data-theme-mode='light'] .status-pill-progress {
  color: oklch(0.5 0.12 75);
}

[data-theme-mode='light'] .status-pill-run {
  color: oklch(0.45 0.07 240);
}

.trend-up {
  color: oklch(0.78 0.17 150);
}

.trend-down {
  color: oklch(0.7 0.18 25);
}

[data-theme-mode='light'] .trend-up {
  color: oklch(0.48 0.14 150);
}

[data-theme-mode='light'] .trend-down {
  color: oklch(0.52 0.18 25);
}

.neon-border-red {
  box-shadow:
    0 0 6px  var(--neon-red),
    0 0 14px var(--neon-red),
    inset 0 0 6px oklch(0.62 0.28 22 / 0.25);
}

.neon-border-yellow {
  box-shadow:
    0 0 6px  var(--neon-yellow),
    0 0 14px var(--neon-yellow),
    inset 0 0 6px oklch(0.85 0.19 88 / 0.25);
}

/* ============================================================
   FIRE GRADIENT UTILITIES
   ============================================================ */
.fire-gradient {
  background: linear-gradient(135deg, var(--neon-red), var(--neon-orange), var(--neon-yellow));
}

.fire-gradient-text {
  background: linear-gradient(90deg, var(--neon-red) 0%, var(--text-accent) 45%, var(--neon-yellow) 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

/* Theme-aware text utilities — sync with preset text tokens */
@layer utilities {
  .text-foreground {
    color: var(--text-primary);
  }
  .text-muted-foreground {
    color: var(--text-secondary);
  }
  .text-neon-orange {
    color: var(--text-accent);
  }
  .text-primary {
    color: var(--text-accent);
  }
  .text-secondary-foreground {
    color: var(--text-secondary);
  }
}

/*
  iOS Safari zooms the page when a focused text field is under 16px, and a
  standalone PWA does not zoom back out on blur. Floor text fields at 16px
  on touch Safari while keeping the user's larger type scale.
  Unlayered so this wins over Tailwind text-sm / text-xs utilities.
*/
@supports (-webkit-touch-callout: none) {
  @media (pointer: coarse) {
    :is(input, textarea, select):not(
      [type='button'],
      [type='checkbox'],
      [type='color'],
      [type='file'],
      [type='hidden'],
      [type='image'],
      [type='radio'],
      [type='range'],
      [type='reset'],
      [type='submit']
    ) {
      font-size: max(16px, 1rem);
    }

    :is(input, textarea, select).text-lg {
      font-size: max(16px, 1.125rem);
    }

    :is(input, textarea, select).text-xl {
      font-size: max(16px, 1.25rem);
    }
  }
}

```

`lib/themes.ts` night preset

```ts
  night: {
    label: 'Night',
    description: 'Deep navy base · mint actions',
    mode: 'dark',
    swatch: ['oklch(0.17 0.032 255)', 'oklch(0.80 0.02 255)', 'oklch(0.84 0.14 168)'],
    tokens: {
      background: 'oklch(0.17 0.032 255)',
      foreground: 'oklch(0.86 0.02 200)',
      card: 'oklch(0.215 0.028 255)',
      cardForeground: 'oklch(0.86 0.02 200)',
      popover: 'oklch(0.20 0.03 255)',
      popoverForeground: 'oklch(0.86 0.02 200)',
      primary: 'oklch(0.84 0.14 168)',
      primaryForeground: 'oklch(0.17 0.032 255)',
      secondary: 'oklch(0.24 0.03 255)',
      secondaryForeground: 'oklch(0.70 0.03 200)',
      muted: 'oklch(0.26 0.028 255)',
      mutedForeground: 'oklch(0.68 0.03 210)',
      accent: 'oklch(0.78 0.12 168)',
      accentForeground: 'oklch(0.17 0.032 255)',
      destructive: 'oklch(0.55 0.18 25)',
      destructiveForeground: 'oklch(0.95 0.01 200)',
      border: 'oklch(0.32 0.03 255)',
      input: 'oklch(0.22 0.03 255)',
      ring: 'oklch(0.84 0.14 168)',
      primaryText: 'oklch(0.86 0.02 200)',
      secondaryText: 'oklch(0.68 0.03 210)',
      accentText: 'oklch(0.84 0.14 168)',
      neonOrange: 'oklch(0.84 0.14 168)',
      neonRed: 'oklch(0.55 0.18 30)',
      neonYellow: 'oklch(0.86 0.11 155)',
      neonAmber: 'oklch(0.74 0.08 200)',
      gridColor: 'oklch(0.28 0.03 255)',
      themeColor: '#0e1c33',
      cyberVignette: 'radial-gradient(ellipse at center, transparent 0%, transparent 100%)',
      cyberGridOpacity: 0,
      cyberScanlineOpacity: 0,
    },
  },
```

`lib/settings.ts` (lines 1-62)

```ts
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
```
