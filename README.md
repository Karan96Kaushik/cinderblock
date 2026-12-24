# CINDERBLOCK | AI Training System

A gym training app with an AI coach. It builds a training program during onboarding, lets you adjust it through a review step and an AI chat, and tracks workouts, runs, food and body metrics. It ships as a PWA.

## Features

- **Onboarding:** answer a set of questions and, optionally, upload a body-composition scan. The AI builds a program from your answers, and you can swap or remove exercises before a final review.
- **Home:** today's session from your active plan, plus this week's totals.
- **Train:** a training log by date, the program guide and the weekly split. Log sets and reps, or start a session.
- **Running:** warm-up, run and cooldown tracking.
- **Progress (Metrics):** weight and measurements over time, and body-composition report upload with AI parsing.
- **Food:** calorie and macro targets, with meals logged by slot (breakfast, lunch, dinner, snack).
- **Coach:** an AI chat for questions and plan edits. Edits appear as cards you can undo.
- **History:** past workouts and runs.
- **Settings:** account and sync, training profile (what the coach knows about you), rest timer, sounds, notifications, theme (six presets) and text size, backup and restore.

## Tech stack

- **Frontend:** Vite, React and TypeScript, Tailwind CSS, shadcn/ui and Radix primitives, PWA manifest and service worker.
- **Backend:** AWS Amplify Gen 2 (Lambda functions behind Function URLs) and Supabase (Postgres, with row-level security).
- **AI:** Google Vertex AI and Cerebras, for plan generation, coaching and body-scan parsing.
- **Hosting:** AWS Amplify.

## Project layout

```
src/          Vite entry point, App and global styles
components/   Feature UI (gym, metrics, running, settings, auth, program editor) and shadcn/ui primitives
hooks/        React hooks
lib/          Domain logic, Supabase and Amplify clients, AI chat, sync
utils/        Shared Supabase client
amplify/      Amplify Gen 2 backend (functions only)
supabase/     Schema and migrations
docs/         Coach skills and v2 Supabase notes
scripts/      Deploy script and test scripts
```

More detail is in [TECHNICAL_SPEC.md](TECHNICAL_SPEC.md) and [docs/v2-supabase.md](docs/v2-supabase.md).

## Getting started

Requirements: Node.js and npm.

```bash
npm install
npm run dev
```

The dev server runs on port 5173 by default.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check and build for production |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run ESLint |
| `npm test` | Run the Vitest suite |
| `npm run test:bca` | Validate body-composition parsing |
| `npm run test:vertex` | Check the program-generation client |
| `npm run amplify:sandbox` | Start an Amplify sandbox |
| `npm run deploy` | Run the deploy script |

## Configuration

Local configuration lives in environment variables and Amplify secrets. Do not commit them. Secrets are set through the `amplify:secret*` scripts for:

- `VITE_SUPABASE_SECRET_KEY`
- `GOOGLE_VERTEX_ACCESS_TOKEN`
- `GOOGLE_VERTEX_SERVICE_ACCOUNT`
- `GOOGLE_VERTEX_PROJECT_ID`

## Database

The Supabase schema is in [supabase/schema.sql](supabase/schema.sql), with migrations in [supabase/migrations](supabase/migrations). Tables use row-level security, so each user sees only their own rows. Exposed schemas and table grants must be set in the Supabase dashboard. See [docs/v2-supabase.md](docs/v2-supabase.md) for setup.

## Deployment

Deploys go through [scripts/deploy.sh](scripts/deploy.sh). Pass `--install` to install dependencies first. The beta environment is hosted on Amplify.
