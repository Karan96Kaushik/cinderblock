# Cinderblock design system (public site)

## Product

Cinderblock is a gym training app with an AI coach, delivered as a PWA (it runs in the browser and can be added to the home screen). The public site is a separate project from the app. Its job is to explain the app and get people to a new account.

Facts that may be used in copy:

- Onboarding: an optional body-composition scan upload (photo or PDF), then six questions: days per week (2 to 6), age, sex assigned at birth, experience, equipment, and notes on injuries, preferences or goals.
- The AI builds a programme from the answers. The user can swap or remove exercises before a final review.
- Training split follows the days chosen: 2 = full body A/B, 3 = full body or push-pull-legs, 4 = upper/lower, 5 = upper-lower + PPL, 6 = PPL twice.
- Train: log sets and reps, rest timer, workout guide. Running: warm-up, run, cooldown.
- Progress: weight, measurements, scan parsing. Food: calorie and macro targets, meals by slot, barcode scanning.
- Coach: AI chat for questions and plan edits. Edits appear as cards that can be undone.
- Six themes, text sizes, backup and restore.

Never invent user counts, ratings, testimonials, press logos, prices, "free" claims, app-store badges or medical claims.

## Journey

Landing, then Get started, then the app's existing Register screen, email confirmation, and in-app onboarding.

## Voice

Plain, direct, British English ("programme", "personalise"). Short sentences. Existing brand lines: "Small steps. Big results." and "Build strength. Track progress. Stay consistent." No hype, no exclamation marks.

## Colour (night theme, dark only)

| Role | Value |
| --- | --- |
| Background | `oklch(0.17 0.032 255)` deep navy |
| Card | `oklch(0.215 0.028 255)` |
| Muted surface | `oklch(0.26 0.028 255)` |
| Border | `oklch(0.32 0.03 255)`, usually at 60% opacity |
| Text | `oklch(0.86 0.02 200)`; white only over imagery |
| Secondary text | `oklch(0.68 0.03 210)` |
| Primary (mint) | `oklch(0.84 0.14 168)` |
| Text on primary | `oklch(0.17 0.032 255)` |
| Error | `oklch(0.55 0.18 25)` |

Mint is for actions, selected states and one highlighted phrase per section. No orange, purple, neon glow or gradient text.

## Type

- Headings and body: `system-ui, -apple-system, 'Segoe UI', sans-serif`. Headings are bold with tight tracking.
- Small numeric labels only: `ui-monospace, 'SF Mono', Menlo, monospace`.
- Hero 40px on mobile to 72px on desktop; section headings 28 to 44px; body 16 to 18px. Sentence case throughout.

## Shape and layout

- Cards 1.4rem radius, large image panels 1.75rem, buttons full pills at least 48px high.
- Flat surfaces with 1px borders. Little or no shadow.
- Page width up to 1200px with 16px (mobile) or 32px (desktop) gutters. Vary section layouts; avoid a wall of identical cards.

## Imagery

Low-poly faceted illustration in navy and mint: `home_hero.jpg` (climber planting a flag), `coach.jpg` (coach portrait), and `push`, `pull`, `legs`, `shoulders`, `abs` covers. The logo is `logo.jpg`, a mint cinder block in a ring, shown cropped to a circle beside the "Cinderblock" wordmark. Never redraw or replace it. Lucide icons elsewhere.

## Motion

Short fades and small upward movement (200 to 400ms). Respect `prefers-reduced-motion`.

## Accessibility

WCAG AA contrast, visible mint focus rings, 44px touch targets, real form labels and semantic landmarks.

## Mobile (required on every page)

Most visitors will arrive on a phone, and the product is a phone app. Design at 375px first, then widen.

- Works from 320px to 1440px and above with no horizontal scrolling, clipped text or overlapping elements. Also usable in phone landscape.
- Header collapses to logo, "Get started" and a menu button. The menu opens as a full-width panel, closes with Escape or a tap on a link, and exposes `aria-expanded`.
- Primary buttons are full width on phones. Touch targets are at least 44px with 8px between them.
- Multi-column sections stack in reading order. The seven-day strip becomes a vertical list or a compact grid; it never shrinks to unreadable text.
- Form fields use at least 16px text so iOS does not zoom, with the right `inputmode` and `autocomplete`.
- Respect `env(safe-area-inset-*)`; use `svh`/`dvh`, not `100vh`. Fixed bars never cover content.
- No hover-only information or actions.
- Hero image is cropped so the climber and flag stay visible in portrait.
- Images are responsive (`srcset`), sized to avoid layout shift, and lazy-loaded below the fold.
