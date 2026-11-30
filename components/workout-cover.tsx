import { useEffect, useState } from 'react'
import { drawableFor, loadWorkoutCatalog, type WorkoutImageCatalog } from '@/lib/workout-images'

const EMPTY: WorkoutImageCatalog = { default: 'push', minScore: 0.45, images: [] }

export function WorkoutCover({ name, alt }: { name: string; alt?: string }) {
  const [catalog, setCatalog] = useState<WorkoutImageCatalog>(EMPTY)

  useEffect(() => {
    let active = true
    loadWorkoutCatalog().then((next) => {
      if (active) setCatalog(next)
    })
    return () => {
      active = false
    }
  }, [])

  const file = drawableFor(catalog, name)
  return (
    <img
      src={`/images/${file}.jpg`}
      alt={alt ?? name}
      className="w-full aspect-square object-cover rounded-2xl bg-card"
    />
  )
}
