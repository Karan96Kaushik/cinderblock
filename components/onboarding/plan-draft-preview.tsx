import { AnimatePresence, motion } from 'framer-motion'
import type { ProgramDocument } from '@/lib/program-json'
import { workoutsInOrder } from '@/lib/program-json/week'
import { cn } from '@/lib/utils'
import { ExerciseThumb } from '@/components/exercise-thumb'

type PlanDraftPreviewProps = {
  plan: ProgramDocument
  changedKeys: Set<string>
  weekChanged: boolean
  busy?: boolean
}

const WEEKDAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const DAY_KEYS = ['day1', 'day2', 'day3', 'day4', 'day5', 'day6', 'day7'] as const

/** Live view of the onboarding draft. Exercises the coach just changed glow briefly. */
export function PlanDraftPreview({ plan, changedKeys, weekChanged, busy }: PlanDraftPreviewProps) {
  const workouts = workoutsInOrder(plan)
  const trainingDays = DAY_KEYS.filter((key) => !/^rest$/i.test(plan.schedule[key]?.trim() ?? '')).length

  return (
    <section className={cn('space-y-4 transition-opacity', busy && 'opacity-70')} aria-label="Plan preview">
      <header className="space-y-2">
        <p className="text-xs font-mono uppercase text-muted-foreground tracking-wider">Live preview</p>
        <h2 className="text-lg font-semibold">{plan.name}</h2>
        <p className="text-sm text-muted-foreground font-mono">
          {trainingDays} training day{trainingDays === 1 ? '' : 's'} this week
        </p>
        <ol className="flex flex-wrap gap-1.5">
          {DAY_KEYS.map((key, index) => {
            const label = plan.schedule[key] ?? 'Rest'
            const rest = /^rest$/i.test(label.trim())
            return (
              <motion.li
                key={`${key}-${label}`}
                initial={weekChanged ? { opacity: 0, scale: 0.9 } : false}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: index * 0.03 }}
                className={cn(
                  'rounded-md border px-2 py-1 text-[11px] font-mono',
                  rest ? 'border-border text-muted-foreground' : 'border-neon-orange/40 text-foreground',
                )}
              >
                <span className="text-muted-foreground">{WEEKDAY[index]}</span> {label}
              </motion.li>
            )
          })}
        </ol>
      </header>

      {workouts.map(([workoutKey, workout]) => {
        const updated = workout.exercises.some((_, index) => changedKeys.has(`${workoutKey}:${index}`))
        return (
          <section key={workoutKey} className="space-y-2" aria-label={workout.name}>
            <h3 className="text-base font-semibold flex items-center gap-2">
              {workout.name}
              {updated ? (
                <span className="rounded-full bg-neon-orange/15 px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider text-neon-orange">
                  Updated
                </span>
              ) : null}
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <AnimatePresence initial={false} mode="popLayout">
                {workout.exercises.map((exercise, index) => {
                  const changed = changedKeys.has(`${workoutKey}:${index}`)
                  return (
                    <motion.article
                      layout
                      key={`${workoutKey}-${index}-${exercise.name}`}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className={cn(
                        'flex items-center gap-3 rounded-lg border bg-card/60 p-3',
                        changed
                          ? 'border-neon-orange shadow-[0_0_24px_rgba(255,107,44,0.3)]'
                          : 'border-border',
                      )}
                    >
                      <ExerciseThumb name={exercise.name} />
                      <div className="min-w-0">
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono truncate">
                          {exercise.muscles.slice(0, 2).join(' · ') || 'Exercise'}
                        </p>
                        <h4 className="text-sm font-semibold text-foreground">{exercise.name}</h4>
                        <p className="text-xs text-muted-foreground font-mono">
                          {exercise.sets} × {exercise.reps ?? exercise.duration ?? '—'}
                        </p>
                      </div>
                    </motion.article>
                  )
                })}
              </AnimatePresence>
            </div>
          </section>
        )
      })}
    </section>
  )
}
