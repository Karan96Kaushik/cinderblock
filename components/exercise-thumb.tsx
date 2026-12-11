import { useState } from 'react'
import { Dumbbell } from 'lucide-react'
import { exerciseArt } from '@/lib/exercise-images'
import { cn } from '@/lib/utils'

type ExerciseThumbProps = {
  name: string
  /** Catalogue imageSlug, when the caller has the catalogue entry. Otherwise matched by name. */
  imageSlug?: string
  /** `thumb` is a small square for lists; `hero` is a wide banner for the logging screen. */
  variant?: 'thumb' | 'hero'
  className?: string
}

/**
 * Artwork for an exercise. When there is none, or it fails to load, a neutral tile of the same size
 * stands in, so rows and banners keep their shape.
 */
export function ExerciseThumb({ name, imageSlug, variant = 'thumb', className }: ExerciseThumbProps) {
  const art = exerciseArt(name, imageSlug)
  const src = art?.kind === 'still' ? art.src : art?.kind === 'frames' ? art.srcs[0] : null
  const [failed, setFailed] = useState(false)

  const frameClass = cn(
    'shrink-0 rounded-md border border-border/60',
    variant === 'thumb' ? 'h-14 w-14' : 'h-44 w-full',
    className,
  )

  if (!src || failed) {
    return (
      <div
        aria-hidden="true"
        className={cn(frameClass, 'flex items-center justify-center bg-muted/40')}
      >
        <Dumbbell className={cn('text-muted-foreground/50', variant === 'thumb' ? 'h-5 w-5' : 'h-10 w-10')} />
      </div>
    )
  }

  return (
    <img
      src={src}
      alt={`${name} illustration`}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cn(frameClass, 'bg-card object-cover', variant === 'hero' && 'object-[50%_30%]')}
    />
  )
}
