import { AnimatePresence, LayoutGroup } from 'framer-motion'
import type { ResolveResult } from '@/lib/onboarding/types'
import { ExerciseSwapCard } from './exercise-swap-card'
import { cn } from '@/lib/utils'

type OnboardingPreviewProps = {
  resolved: ResolveResult
  changedSlotIds: Set<string>
}

const WEEKDAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function OnboardingPreview({ resolved, changedSlotIds }: OnboardingPreviewProps) {
  return (
    <section className="space-y-4" aria-live="polite">
      <header className="space-y-2">
        <p className="text-xs font-mono uppercase text-muted-foreground tracking-wider">Live preview</p>
        <h2 className="text-lg font-semibold">{resolved.preview.splitLabel}</h2>
        <p className="text-sm text-muted-foreground font-mono">
          {resolved.days.length} training day{resolved.days.length === 1 ? '' : 's'} this week
        </p>
        {resolved.week.length > 0 && (
          <ol className="flex flex-wrap gap-1.5">
            {resolved.week.map((label, index) => {
              const rest = /^rest$/i.test(label.trim())
              return (
                <li
                  key={`${WEEKDAY[index] ?? index}-${label}`}
                  className={cn(
                    'rounded-md border px-2 py-1 text-[11px] font-mono',
                    rest ? 'border-border text-muted-foreground' : 'border-neon-orange/40 text-foreground',
                  )}
                >
                  <span className="text-muted-foreground">{WEEKDAY[index] ?? `D${index + 1}`}</span> {label}
                </li>
              )
            })}
          </ol>
        )}
      </header>
      {resolved.days.map((day) => (
        <section key={day.dayKey} className="space-y-2" aria-label={day.dayLabel}>
          <h3 className="text-base font-semibold">{day.dayLabel}</h3>
          <LayoutGroup id={day.dayKey}>
            <div className="grid gap-2 sm:grid-cols-2">
              <AnimatePresence initial={false}>
                {day.slots.map((slot) => (
                  <ExerciseSwapCard
                    key={`${day.dayKey}-${slot.slotId}`}
                    layoutKey={`${day.dayKey}:${slot.slotId}`}
                    slot={slot}
                    highlight={changedSlotIds.has(`${day.dayKey}:${slot.slotId}`)}
                  />
                ))}
              </AnimatePresence>
            </div>
          </LayoutGroup>
        </section>
      ))}
    </section>
  )
}
