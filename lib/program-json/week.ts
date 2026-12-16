import type { ProgramDocument, ProgramSchedule, ProgramWorkout } from './types'

/**
 * The plan in the order people train it. Saved plans come back from the database with their
 * workout keys reordered, so never rely on the order of `workouts` itself.
 * Relative imports only: this file is bundled into Lambdas.
 */

/** schedule.day1..day7 is Monday..Sunday. */
export const DAY_KEYS = ['day1', 'day2', 'day3', 'day4', 'day5', 'day6', 'day7'] as const
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export function dayName(day: string): string {
  return DAY_NAMES[DAY_KEYS.indexOf(day as keyof ProgramSchedule)] ?? day
}

type Week = Pick<ProgramDocument, 'schedule' | 'workouts'>

const norm = (value: string | undefined) => (value ?? '').trim().toLowerCase()

/** Days a workout is on. Also matches labels such as "Upper A + Run". */
export function workoutDays(program: Week, key: string): Array<keyof ProgramSchedule> {
  const name = norm(program.workouts[key]?.name)
  if (!name) return []
  const names = Object.values(program.workouts).map((workout) => norm(workout.name))
  return DAY_KEYS.filter((day) => {
    const label = norm(program.schedule[day])
    // "Push B" is not the "Push" workout when the plan has both.
    return (
      label.includes(name) &&
      !names.some((other) => other.length > name.length && other.includes(name) && label.includes(other))
    )
  })
}

/** Workouts by first day in the week; ones that are not scheduled come last. */
export function workoutsInOrder(program: Week): Array<[key: string, workout: ProgramWorkout]> {
  const position = (key: string) => {
    const first = workoutDays(program, key)[0]
    return first ? DAY_KEYS.indexOf(first) : DAY_KEYS.length
  }
  return Object.entries(program.workouts)
    .map((entry) => ({ entry, at: position(entry[0]) }))
    .sort((a, b) => a.at - b.at)
    .map(({ entry }) => entry)
}

/** "Monday & Thursday – Push A", or just the name when it is not scheduled. */
export function workoutTitle(program: Week, key: string): string {
  const name = program.workouts[key]?.name ?? key
  const days = workoutDays(program, key).map(dayName)
  return days.length > 0 ? `${days.join(' & ')} – ${name}` : name
}

/** "week1-2" gives "Weeks 1–2" and "week9+" gives "Week 9 onwards". */
export function phaseLabel(phase: string): string {
  const match = phase.match(/^weeks?\s*(\d+)(?:\s*[-–]\s*(\d+)|(\+))?$/i)
  if (!match) return phase
  if (match[2]) return `Weeks ${match[1]}–${match[2]}`
  return `Week ${match[1]}${match[3] ? ' onwards' : ''}`
}
