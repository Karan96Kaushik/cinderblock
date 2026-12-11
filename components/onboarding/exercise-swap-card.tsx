import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { ResolvedSlot } from '@/lib/onboarding/types'
import { exerciseArt } from '@/lib/exercise-images'
import { cn } from '@/lib/utils'
import { Haptic } from '@/lib/haptics'
import { Dumbbell } from 'lucide-react'

type ExerciseSwapCardProps = {
  slot: ResolvedSlot
  highlight?: boolean
  layoutKey?: string
}

export function ExerciseSwapCard({ slot, highlight, layoutKey }: ExerciseSwapCardProps) {
  const [frame, setFrame] = useState(0)
  /** Source that failed to load, so the tile falls back without retrying on every render. */
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const art = exerciseArt(slot.exercise.name, slot.exercise.imageSlug)
  const flips = art?.kind === 'frames'

  useEffect(() => {
    if (!flips) return
    const id = window.setInterval(() => setFrame((f) => (f === 0 ? 1 : 0)), 1400)
    return () => window.clearInterval(id)
  }, [slot.exercise.id, flips])

  useEffect(() => {
    if (highlight) Haptic.selection()
  }, [highlight, slot.exercise.id])

  const img = art === null ? null : art.kind === 'still' ? art.src : art.srcs[frame]
  const showImage = img !== null && img !== failedSrc

  return (
    <motion.article
      layout
      layoutId={layoutKey ?? slot.slotId}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 380, damping: 28 }}
      className={cn(
        'rounded-lg border bg-card/60 overflow-hidden',
        highlight ? 'border-neon-orange shadow-[0_0_24px_rgba(255,107,44,0.35)]' : 'border-border',
      )}
    >
      <div className="flex gap-3 p-3">
        <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-md bg-muted">
          {showImage ? (
            <AnimatePresence mode="wait">
              <motion.img
                key={`${slot.exercise.id}-${frame}`}
                src={img}
                alt=""
                className="h-full w-full object-cover"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.35 }}
                onError={() => setFailedSrc(img)}
              />
            </AnimatePresence>
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <Dumbbell className="h-7 w-7 text-muted-foreground/50" aria-hidden="true" />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono">
            {slot.pattern.replace('-', ' ')} · {slot.sets} sets
          </p>
          <h3 className="text-sm font-semibold text-foreground truncate">{slot.exercise.name}</h3>
          <p className="text-xs text-muted-foreground font-mono">
            {slot.exercise.reps ?? slot.exercise.duration ?? '—'}
          </p>
          <AnimatePresence>
            {slot.reason ? (
              <motion.p
                key={slot.reason}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-1 text-[11px] text-neon-orange font-mono"
              >
                {slot.reason}
              </motion.p>
            ) : null}
          </AnimatePresence>
        </div>
      </div>
    </motion.article>
  )
}