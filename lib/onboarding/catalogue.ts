import catalogueJson from '../../public/exercise-catalogue.json'
import type { CatalogueExercise, EquipmentTag, MovementPattern } from './types'

export const EXERCISE_CATALOGUE: CatalogueExercise[] = catalogueJson.exercises as CatalogueExercise[]

export function getCatalogueExercise(id: string): CatalogueExercise | undefined {
  return EXERCISE_CATALOGUE.find((e) => e.id === id)
}

export function exercisesForPattern(pattern: MovementPattern): CatalogueExercise[] {
  return EXERCISE_CATALOGUE.filter((e) => e.pattern === pattern)
}

export function equipmentMatches(
  exercise: CatalogueExercise,
  preference: 'machines' | 'free_weights' | 'both',
): boolean {
  if (preference === 'both') return true
  const hasMachine = exercise.equipment.includes('machine') || exercise.equipment.includes('cable')
  const hasFree =
    exercise.equipment.some((t) =>
      (['dumbbell', 'barbell', 'bodyweight', 'kettlebell'] as EquipmentTag[]).includes(t),
    )
  if (preference === 'machines') return hasMachine || (!hasFree && exercise.equipment.length > 0)
  return hasFree
}

export function exerciseImageUrl(exercise: CatalogueExercise, frame: 0 | 1 = 0): string {
  if (exercise.imageSlug) {
    return `/exercises/${exercise.imageSlug}/${frame}.jpg`
  }
  return '/exercises/placeholder.svg'
}