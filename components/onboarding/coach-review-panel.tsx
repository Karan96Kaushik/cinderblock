import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Loader2, ShieldCheck, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ProgramDocument } from '@/lib/program-json'
import { cn } from '@/lib/utils'

const REVIEW_STEPS = [
  'Waiting for your last answers to land',
  'Checking weekly volume for each muscle group',
  'Balancing push, pull, knee and hip work',
  'Making sure muscles get time to recover',
  'Screening for injury and equipment conflicts',
  'Setting up how you progress week to week',
]

const TIPS = [
  'Leaving 1–2 reps in the tank on big lifts keeps form clean and progress steady.',
  'Logging every set lets the app tell you exactly when to add weight.',
  'Consistency beats intensity: hitting your planned days matters most in the first month.',
  'Sleep is when muscle is built. Aim for 7–9 hours on training days.',
  'A 5–10 minute warm-up cuts injury risk and makes your first working set feel lighter.',
  'Protein at roughly 1.6–2.2 g per kg of body weight supports muscle gain.',
]

/** Steps are paced to span a typical review rather than finishing in the first few seconds. */
const STEP_INTERVAL_MS = 8000

/** Honest elapsed-time copy: the Pro review can take over a minute. */
function elapsedLabel(elapsed: number): string {
  if (elapsed < 45) return `${elapsed}s · a thorough review can take up to a minute`
  if (elapsed < 90) return `${elapsed}s · still checking, this one is taking a little longer`
  return `${elapsed}s · taking longer than usual. If it does not finish, we keep your draft.`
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
}

function trainingDayCount(plan: ProgramDocument): number {
  return Object.values(plan.schedule).filter((value) => !/^rest$/i.test(value.trim())).length
}

/** Keeps the athlete engaged while the Pro model reviews, then shows what it changed. */
export function CoachReviewPanel({ phase, plan, onStart, onCustomise, onRetrySave }: CoachReviewPanelProps) {
  const working = phase.kind === 'reviewing' || phase.kind === 'saving'
  const [stepIndex, setStepIndex] = useState(0)
  const [tipIndex, setTipIndex] = useState(() => Math.floor(Math.random() * TIPS.length))
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    if (!working) return
    const started = Date.now()
    const steps = window.setInterval(
      () => setStepIndex((i) => Math.min(i + 1, REVIEW_STEPS.length - 1)),
      STEP_INTERVAL_MS,
    )
    const tips = window.setInterval(() => setTipIndex((i) => (i + 1) % TIPS.length), 5000)
    const clock = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000)
    return () => {
      window.clearInterval(steps)
      window.clearInterval(tips)
      window.clearInterval(clock)
    }
  }, [working])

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
          <ol className="space-y-2">
            {REVIEW_STEPS.map((step, index) => {
              const done = index < stepIndex || phase.kind === 'saving'
              const active = index === stepIndex && phase.kind === 'reviewing'
              return (
                <li
                  key={step}
                  className={cn(
                    'flex items-center gap-2 text-sm transition-opacity',
                    index > stepIndex && phase.kind === 'reviewing' ? 'opacity-40' : 'opacity-100',
                  )}
                >
                  {done ? (
                    <Check className="h-4 w-4 text-neon-orange" />
                  ) : active ? (
                    <Loader2 className="h-4 w-4 animate-spin text-neon-orange" />
                  ) : (
                    <span className="h-4 w-4 rounded-full border border-border" />
                  )}
                  <span className={cn(active && 'font-medium')}>{step}</span>
                </li>
              )
            })}
          </ol>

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
          <p className="text-xs font-mono text-muted-foreground">
            {phase.kind === 'saving' ? 'Saving…' : elapsedLabel(elapsed)}
          </p>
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
