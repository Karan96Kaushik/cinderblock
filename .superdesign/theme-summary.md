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

