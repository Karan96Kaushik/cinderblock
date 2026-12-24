import {
  addWeeks,
  differenceInCalendarDays,
  endOfWeek,
  format,
  parseISO,
  startOfWeek,
} from 'date-fns'
import { REST_DAY_KEY } from '@/lib/program'
import type { RunSessionLog } from '@/lib/running'
import { isExerciseAddressed, type DayLog, type GymStore } from '@/components/gym/gym-tracker'
import type { MetricEntry, MetricsStore } from '@/components/metrics/metrics-tracker'

function isGymSessionComplete(log: DayLog | undefined): boolean {
  if (!log) return false
  if (log.workoutKey === REST_DAY_KEY) return false
  const exercises = Object.values(log.exercises)
  return exercises.length > 0 && exercises.every((e) => isExerciseAddressed(e))
}

function dateInRange(date: string, start: Date, end: Date): boolean {
  const day = parseISO(`${date}T12:00:00`)
  return day >= start && day <= end
}

export function getWeekRange(weekOffset: number) {
  const anchor = addWeeks(new Date(), weekOffset)
  return {
    start: startOfWeek(anchor, { weekStartsOn: 1 }),
    end: endOfWeek(anchor, { weekStartsOn: 1 }),
  }
}

type CountStat = { total: number; thisWeek: number; lastWeek: number }

function countStat(dates: string[]): CountStat {
  const thisWeek = getWeekRange(0)
  const lastWeek = getWeekRange(-1)
  return {
    total: dates.length,
    thisWeek: dates.filter((d) => dateInRange(d, thisWeek.start, thisWeek.end)).length,
    lastWeek: dates.filter((d) => dateInRange(d, lastWeek.start, lastWeek.end)).length,
  }
}

export function getTrainingStats(store: GymStore, runs: RunSessionLog[]) {
  const dates = Object.keys(store)
  return {
    sessions: countStat(dates),
    completed: countStat(dates.filter((date) => isGymSessionComplete(store[date]))),
    runs: countStat(runs.map((run) => run.date)),
  }
}

export type TrainingStats = ReturnType<typeof getTrainingStats>

export type BodyMetricTrend = {
  value: number
  delta: number | null
  referenceLabel: string | null
}

/**
 * Compares the latest reading against the most recent one at least ~a month older,
 * falling back to the oldest earlier reading when history is shorter than that.
 */
export function getBodyMetricTrend(store: MetricsStore, key: 'weight' | 'waist'): BodyMetricTrend | null {
  const readings = store
    .map((entry: MetricEntry) => ({ date: entry.date, value: parseFloat(entry[key] ?? '') }))
    .filter((r) => Number.isFinite(r.value))
    .sort((a, b) => b.date.localeCompare(a.date))

  const latest = readings[0]
  if (!latest) return null

  const latestDay = parseISO(`${latest.date}T12:00:00`)
  const earlier = readings.slice(1)
  const reference =
    earlier.find((r) => differenceInCalendarDays(latestDay, parseISO(`${r.date}T12:00:00`)) >= 28) ??
    earlier[earlier.length - 1]

  if (!reference) return { value: latest.value, delta: null, referenceLabel: null }

  return {
    value: latest.value,
    delta: latest.value - reference.value,
    referenceLabel: `vs ${format(parseISO(`${reference.date}T12:00:00`), 'MMM d')}`,
  }
}
