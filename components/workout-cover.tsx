import { useEffect, useState } from 'react'
import { program } from '@/lib/program'
import { loadWorkoutCatalog, workoutCover, type WorkoutImageCatalog } from '@/lib/workout-images'

const EMPTY: WorkoutImageCatalog = { default: 'push', minScore: 0.45, images: [] }

type WorkoutCoverProps = {
  /** Workout name, or a schedule label that contains it. */
  name: string
  /** Key in the active plan, when the caller has it. Otherwise found from the name. */
  workoutKey?: string
  alt?: string
}

export function WorkoutCover({ name, workoutKey, alt }: WorkoutCoverProps) {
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

  return (
    <img
      src={workoutCover(catalog, program, name, workoutKey)}
      alt={alt ?? name}
      className="w-full aspect-square object-cover rounded-2xl bg-card"
    />
  )
}
