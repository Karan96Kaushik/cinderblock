import { AnimatePresence, LayoutGroup } from 'framer-motion'
import type { ResolveResult } from '@/lib/onboarding/types'
import { ExerciseSwapCard } from './exercise-swap-card'
import { useMemo, useRef } from 'react'

type OnboardingPreviewProps = {
  resolved: ResolveResult
  changedSlotIds: Set<string>
}

export function OnboardingPreview({ resolved, changedSlotIds }: OnboardingPreviewProps) {
  const prevIds = useRef<string>('')

  const slotKey = useMemo(
    () => resolved.preview.slots.map((s) => s.exercise.id).join('|'),
    [resolved.preview.slots],
  )

  if (prevIds.current !== slotKey) {
    prevIds.current = slotKey
  }

  return (
    <section className="space-y-3" aria-live="polite">
      <header className="space-y-1">
        <p className="text-xs font-mono uppercase text-muted-foreground tracking-wider">Live preview</p>
        <h2 className="text-lg font-semibold">
          {resolved.preview.dayLabel}
          <span className="text-muted-foreground font-normal text-sm"> · {resolved.preview.splitLabel}</span>
        </h2>
      </header>
      <LayoutGroup>
        <div className="grid gap-2 sm:grid-cols-2">
          <AnimatePresence initial={false}>
            {resolved.preview.slots.map((slot) => (
              <ExerciseSwapCard
                key={slot.slotId}
                slot={slot}
                highlight={changedSlotIds.has(slot.slotId)}
              />
            ))}
          </AnimatePresence>
        </div>
      </LayoutGroup>
    </section>
  )
}