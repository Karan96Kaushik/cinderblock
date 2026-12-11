import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Sparkles } from 'lucide-react'
import type { CoachActivity, CoachTrigger, CoachUpdate } from '@/hooks/use-onboarding-coach'
import { cn } from '@/lib/utils'

const THINKING_LINES: Record<CoachTrigger | 'default', string[]> = {
  daysPerWeek: [
    'Fitting sessions into your week…',
    'Choosing a split for that many days…',
    'Spacing sessions so muscles recover…',
  ],
  age: ['Tuning recovery for your age…', 'Adjusting warm-up and volume…'],
  sex: ['Adjusting volume defaults…', 'Rebalancing upper and lower work…'],
  experience: [
    'Matching movements to your experience…',
    'Setting sets and rep ranges…',
    'Picking how hard each lift should be…',
  ],
  equipment: [
    'Checking what kit you have…',
    'Swapping exercises to fit your gym…',
    'Keeping each movement pattern covered…',
  ],
  notes: [
    'Reading your notes…',
    'Screening exercises against injuries…',
    'Lining the plan up with your goal…',
  ],
  goal: ['Lining the plan up with your goal…', 'Balancing strength and conditioning…'],
  bca: [
    'Reading your body scan…',
    'Looking for lagging areas…',
    'Weighting volume towards what needs it…',
  ],
  default: ['Revising your plan…', 'Checking the balance across the week…'],
}

type CoachStatusProps = {
  activity: CoachActivity
  latest: CoachUpdate | undefined
}

/** Compact, non-blocking feedback while the Flash coach revises the draft. */
export function CoachStatus({ activity, latest }: CoachStatusProps) {
  const revising = activity.kind === 'revising'
  const lines = revising ? THINKING_LINES[activity.trigger ?? 'default'] ?? THINKING_LINES.default : []
  const [lineIndex, setLineIndex] = useState(0)
  const startedAt = activity.kind === 'revising' ? activity.startedAt : 0
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    setLineIndex(0)
    setElapsed(0)
    if (!revising) return
    const id = window.setInterval(() => setLineIndex((i) => i + 1), 1400)
    const clock = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000)
    return () => {
      window.clearInterval(id)
      window.clearInterval(clock)
    }
  }, [revising, startedAt])

  return (
    <div
      className={cn(
        'rounded-lg border p-3 transition-colors',
        revising ? 'border-neon-orange/60 bg-neon-orange/5' : 'border-border bg-card/40',
      )}
      aria-live="polite"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 h-5 w-5 shrink-0 flex items-center justify-center">
          {revising ? (
            <span className="relative flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-neon-orange opacity-60" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-neon-orange" />
            </span>
          ) : (
            <Sparkles className="h-4 w-4 text-neon-orange" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
            {revising ? 'Coach is updating your plan' : 'Coach'}
          </p>
          <AnimatePresence mode="wait" initial={false}>
            {revising ? (
              <motion.p
                key={`thinking-${lineIndex % lines.length}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="text-sm font-medium"
              >
                {lines[lineIndex % lines.length]}
              </motion.p>
            ) : (
              <motion.p
                key={`update-${latest?.id ?? 'none'}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="text-sm font-medium"
              >
                {latest?.headline ?? 'Answer a question to shape your plan.'}
              </motion.p>
            )}
          </AnimatePresence>
          {revising ? (
            <p className="mt-1 text-xs font-mono text-muted-foreground">
              {elapsed >= 6
                ? `Still updating · ${elapsed}s. Keep answering, I will catch up.`
                : 'Keep going, I will catch up with your answers.'}
            </p>
          ) : latest && latest.changes.length > 0 ? (
            <ul className="mt-2 space-y-1">
              {latest.changes.map((change) => (
                <li key={change} className="flex gap-2 text-xs font-mono text-muted-foreground">
                  <Check className="h-3.5 w-3.5 shrink-0 text-neon-orange mt-px" />
                  <span>{change}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </div>
  )
}
