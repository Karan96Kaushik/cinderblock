import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Loader2, ShieldCheck, Sparkles, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ProgramDocument } from '@/lib/program-json'
import { cn } from '@/lib/utils'

/** Step 0 is real (pending revisions settling); the rest are paced from when the review request starts. */
const REVIEW_STEPS = [
  'Waiting for your last answers to land',
  'Checking weekly volume for each muscle group',
  'Balancing push, pull, knee and hip work',
  'Making sure muscles get time to recover',
  'Screening for injury and equipment conflicts',
  'Setting up how you progress week to week',
  'Final checks',
]

/** Rotates under "Final checks" so the screen keeps changing however long the review runs. */
const FINAL_CHECK_LINES = [
  'Re-counting sets for every muscle',
  'Comparing the plan with your answers',
  'Checking rest days between hard sessions',
  'Double-checking exercise order',
  'Writing up what changed',
]

const TIPS = [
  'Leaving 1–2 reps in the tank on big lifts keeps form clean and progress steady.',
  'Logging every set lets the app tell you exactly when to add weight.',
  'Consistency beats intensity: hitting your planned days matters most in the first month.',
  'Sleep is when muscle is built. Aim for 7–9 hours on training days.',
  'A 5–10 minute warm-up cuts injury risk and makes your first working set feel lighter.',
  'Protein at roughly 1.6–2.2 g per kg of body weight supports muscle gain.',
]

/** Each analysis step after the first lasts this long; the last step then rotates lines. */
const STEP_INTERVAL_MS = 10_000
const FINAL_LINE_MS = 4_000
/** Offer a way out once the wait is clearly long. */
const SKIP_AFTER_S = 30

/** Asymptotic, time-based progress: always moving, never claims to be finished. */
function progressFor(requestElapsedMs: number | null): number {
  if (requestElapsedMs === null) return 0.05
  return Math.min(0.95, 0.08 + 0.87 * (1 - Math.exp(-requestElapsedMs / 40_000)))
}

/** Honest elapsed-time copy: with the full coaching skill the Pro review usually takes about a minute. */
function elapsedLabel(elapsed: number): string {
  if (elapsed < 60) return 'A thorough review usually takes about a minute.'
  if (elapsed < 100) return 'Still working. Bigger plans can take up to 2 minutes.'
  return 'Nearly at the time limit. If it does not finish, we keep your draft.'
}

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export type ReviewPhase =
  | { kind: 'reviewing' }
  | { kind: 'saving' }
  | { kind: 'reviewed'; headline: string; changes: string[]; reviewed: boolean }
  | { kind: 'error'; message: string }

type CoachReviewPanelProps = {
  phase: ReviewPhase
  plan: ProgramDocument
  /** Save the plan as it is and go. */
  onStart: () => void
  /** Open the replace / remove step. */
  onCustomise: () => void
  onRetrySave: () => void
  /** When the Pro request actually started (after pending revisions settled); null while settling. */
  requestStartedAt?: number | null
  /** Stop waiting and keep the draft. */
  onSkip?: () => void
}

function trainingDayCount(plan: ProgramDocument): number {
  return Object.values(plan.schedule).filter((value) => !/^rest$/i.test(value.trim())).length
}

/** Keeps the athlete engaged while the Pro model reviews, then shows what it changed. */
export function CoachReviewPanel({
  phase,
  plan,
  onStart,
  onCustomise,
  onRetrySave,
  requestStartedAt = null,
  onSkip,
}: CoachReviewPanelProps) {
  const working = phase.kind === 'reviewing' || phase.kind === 'saving'
  const reviewing = phase.kind === 'reviewing'
  const [tipIndex, setTipIndex] = useState(() => Math.floor(Math.random() * TIPS.length))
  const [startedAt, setStartedAt] = useState(() => Date.now())
  const [now, setNow] = useState(() => Date.now())
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))

  useEffect(() => {
    if (!working) return
    setStartedAt(Date.now())
    setNow(Date.now())
    // One fast tick drives the clock, progress bar, step pacing and rotating lines.
    const tick = window.setInterval(() => setNow(Date.now()), 500)
    const tips = window.setInterval(() => setTipIndex((i) => (i + 1) % TIPS.length), 6000)
    return () => {
      window.clearInterval(tick)
      window.clearInterval(tips)
    }
  }, [working])

  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])

  const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000))
  const requestElapsedMs = requestStartedAt ? Math.max(0, now - requestStartedAt) : null
  const lastStep = REVIEW_STEPS.length - 1
  const stepIndex =
    phase.kind === 'saving'
      ? REVIEW_STEPS.length
      : requestElapsedMs === null
        ? 0
        : Math.min(1 + Math.floor(requestElapsedMs / STEP_INTERVAL_MS), lastStep)
  const finalLine =
    stepIndex === lastStep && requestElapsedMs !== null
      ? FINAL_CHECK_LINES[
          Math.floor((requestElapsedMs - (lastStep - 1) * STEP_INTERVAL_MS) / FINAL_LINE_MS) %
            FINAL_CHECK_LINES.length
        ]
      : null
  const progress = phase.kind === 'saving' ? 1 : progressFor(requestElapsedMs)

  const exerciseCount = Object.values(plan.workouts).reduce((sum, w) => sum + w.exercises.length, 0)

  return (
    <div className="rounded-lg border border-border p-4 space-y-4 bg-card/40" aria-live="polite">
      <div className="flex items-center gap-2">
        {phase.kind === 'reviewed' ? (
          <ShieldCheck className="h-5 w-5 text-neon-orange" />
        ) : (
          <Sparkles className="h-5 w-5 text-neon-orange" />
        )}
        <h3 className="font-semibold">
          {phase.kind === 'reviewed'
            ? phase.reviewed
              ? 'Head coach approved your plan'
              : 'Your plan is ready'
            : phase.kind === 'saving'
              ? 'Saving your plan…'
              : phase.kind === 'error'
                ? 'Could not save your plan'
                : 'Head coach is reviewing your plan'}
        </h3>
      </div>

      <div className="flex flex-wrap gap-2 text-[11px] font-mono">
        <span className="rounded-md border border-border px-2 py-1">{trainingDayCount(plan)} days / week</span>
        <span className="rounded-md border border-border px-2 py-1">
          {Object.keys(plan.workouts).length} workouts
        </span>
        <span className="rounded-md border border-border px-2 py-1">{exerciseCount} exercises</span>
      </div>

      {working ? (
        <>
          <div className="space-y-1.5">
            <div
              className="relative h-1.5 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label="Review progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
            >
              <div
                className="h-full rounded-full bg-neon-orange transition-[width] duration-500 ease-out"
                style={{ width: `${progress * 100}%` }}
              />
              {/* A moving sheen: visible motion even when the bar itself is barely growing. */}
              <motion.div
                className="absolute inset-y-0 left-0 w-1/4 bg-gradient-to-r from-transparent via-white/50 to-transparent"
                animate={{ x: ['-100%', '400%'] }}
                transition={{ duration: 1.6, repeat: Infinity, ease: 'linear' }}
              />
            </div>
            <div className="flex items-center justify-between text-xs font-mono text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-neon-orange opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-neon-orange" />
                </span>
                {phase.kind === 'saving'
                  ? 'Saving'
                  : requestStartedAt
                    ? 'Head coach working'
                    : 'Finishing your last answers'}
              </span>
              <span aria-label={`${elapsed} seconds elapsed`}>{clock(elapsed)}</span>
            </div>
          </div>

          <ol className="space-y-2">
            {REVIEW_STEPS.map((step, index) => {
              const done = index < stepIndex
              const active = index === stepIndex && reviewing
              return (
                <li
                  key={step}
                  className={cn(
                    'text-sm transition-opacity',
                    index > stepIndex && reviewing ? 'opacity-40' : 'opacity-100',
                  )}
                >
                  <div className="flex items-center gap-2">
                    {done ? (
                      <Check className="h-4 w-4 text-neon-orange" />
                    ) : active ? (
                      <Loader2 className="h-4 w-4 animate-spin text-neon-orange" />
                    ) : (
                      <span className="h-4 w-4 rounded-full border border-border" />
                    )}
                    <span className={cn(active && 'font-medium')}>{step}</span>
                  </div>
                  {active && finalLine ? (
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.p
                        key={finalLine}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2 }}
                        className="ml-6 mt-0.5 text-xs font-mono text-muted-foreground"
                      >
                        {finalLine}…
                      </motion.p>
                    </AnimatePresence>
                  ) : null}
                </li>
              )
            })}
          </ol>

          {!online && reviewing ? (
            <p className="flex items-center gap-2 text-xs text-destructive" role="status">
              <WifiOff className="h-3.5 w-3.5 shrink-0" />
              You appear to be offline. If the review cannot finish, we keep your draft.
            </p>
          ) : null}

          {reviewing ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-mono text-muted-foreground">{elapsedLabel(elapsed)}</p>
              {onSkip && elapsed >= SKIP_AFTER_S ? (
                <Button size="sm" variant="ghost" onClick={onSkip}>
                  Skip review, use my plan
                </Button>
              ) : null}
            </div>
          ) : null}
          <div className="rounded-md bg-muted/40 p-3">
            <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
              While you wait
            </p>
            <AnimatePresence mode="wait">
              <motion.p
                key={tipIndex}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="text-sm mt-1"
              >
                {TIPS[tipIndex]}
              </motion.p>
            </AnimatePresence>
          </div>

        </>
      ) : null}

      {phase.kind === 'reviewed' ? (
        <div className="space-y-3">
          <p className="text-sm">{phase.headline}</p>
          {phase.changes.length > 0 ? (
            <ul className="space-y-1.5">
              {phase.changes.map((change) => (
                <li key={change} className="flex gap-2 text-sm font-mono text-muted-foreground">
                  <Check className="h-4 w-4 shrink-0 text-neon-orange mt-0.5" />
                  <span>{change}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="text-xs text-muted-foreground">
            Not keen on an exercise, or missing the kit for one? You can replace or remove it next.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className="flex-1" onClick={onStart}>
              Start training
            </Button>
            <Button className="flex-1" variant="outline" onClick={onCustomise}>
              Replace or remove exercises
            </Button>
          </div>
        </div>
      ) : null}

      {phase.kind === 'error' ? (
        <div className="space-y-3">
          <p className="text-sm text-destructive" role="alert">
            {phase.message}
          </p>
          <Button className="w-full" onClick={onRetrySave}>
            Try again
          </Button>
        </div>
      ) : null}
    </div>
  )
}
