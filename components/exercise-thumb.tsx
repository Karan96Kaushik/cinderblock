import { useState } from 'react'
import { exerciseIllustration } from '@/lib/exercise-images'
import { cn } from '@/lib/utils'

type ExerciseThumbProps = {
  name: string
  /** `thumb` is a small square; `hero` is a wide banner for the logging screen. */
  variant?: 'thumb' | 'hero'
  className?: string
}

/** Illustration for an exercise. Renders nothing when there is no image, so layouts stay tidy. */
export function ExerciseThumb({ name, variant = 'thumb', className }: ExerciseThumbProps) {
  const src = exerciseIllustration(name)
  const [failed, setFailed] = useState(false)
  if (!src || failed) return null

  return (
    <img
      src={src}
      alt={`${name} illustration`}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cn(
        'shrink-0 rounded-md border border-border/60 bg-card object-cover',
        variant === 'thumb' ? 'h-14 w-14' : 'h-44 w-full object-[50%_30%]',
        className,
      )}
    />
  )
}
