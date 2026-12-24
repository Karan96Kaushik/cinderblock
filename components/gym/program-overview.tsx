import { useEffect, useMemo } from 'react'
import { parseISO, startOfDay, subDays } from 'date-fns'
import { ArrowDown, ArrowUp, Minus } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { getScheduleSectionLabel, program } from '@/lib/program'
import type { RunSessionLog } from '@/lib/running'
import { getLatestMetrics } from '@/components/metrics/metrics-tracker'
import {
  getBodyMetricTrend,
  getTrainingStats,
  type BodyMetricTrend,
  type TrainingStats,
} from '@/components/training-stats'
import { getCurrentWeekEntries, getDayStatus, type GymStore } from './gym-tracker'

type TrendDirection = 'up' | 'down' | 'flat'

type GoalProgress = {
  metricLabel: string
  valueLabel: string
  ratio?: number
  trend?: { direction: TrendDirection; text: string }
}

function getPlannedPerWeek(schedule: Record<string, string>, matcher: (label: string) => boolean) {
  return Object.values(schedule).filter((label) => matcher(String(label))).length
}

function getGoalProgress(
  goal: string,
  context: {
    schedule: Record<string, string>
    stats: TrainingStats
    workoutsThisWeek: number
    completedLast4Weeks: number
    weight: BodyMetricTrend | null
    waist: BodyMetricTrend | null
  },
): GoalProgress {
  const text = goal.toLowerCase()
  const plannedGym = Math.max(
    1,
    getPlannedPerWeek(context.schedule, (label) => !/^\s*rest\b/i.test(label)),
  )

  if (/\b(run|running|cardio|endurance|aerobic)\b/.test(text)) {
    const explicit = text.match(/(\d+)\s*x/)
    const plannedRuns =
      (explicit ? parseInt(explicit[1]!, 10) : 0) ||
      getPlannedPerWeek(context.schedule, (label) => /\brun\b/i.test(label)) ||
      3
    const done = context.stats.runs.thisWeek
    return {
      metricLabel: 'Runs this week',
      valueLabel: `${done}/${plannedRuns}`,
      ratio: done / plannedRuns,
    }
  }

  if (/\b(fat|weight|lean|cut|waist)\b/.test(text)) {
    const body = context.waist?.delta != null ? { trend: context.waist, unit: 'cm', name: 'Waist' } :
      context.weight?.delta != null ? { trend: context.weight, unit: 'kg', name: 'Weight' } : null
    if (!body) {
      return { metricLabel: 'Waist / weight trend', valueLabel: 'Log metrics to track' }
    }
    const delta = body.trend.delta!
    return {
      metricLabel: `${body.name} trend`,
      valueLabel: `${Math.abs(delta).toFixed(1)} ${body.unit}`,
      trend: {
        direction: delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat',
        text: body.trend.referenceLabel ?? '',
      },
    }
  }

  if (/\b(strength|strong|stronger|power)\b/.test(text)) {
    const target = plannedGym * 4
    return {
      metricLabel: 'Completed sessions · last 4 wks',
      valueLabel: `${context.completedLast4Weeks}/${target}`,
      ratio: context.completedLast4Weeks / target,
    }
  }

  const done = context.workoutsThisWeek
  return {
    metricLabel: 'Workouts completed this week',
    valueLabel: `${done}/${plannedGym}`,
    ratio: done / plannedGym,
  }
}

function GoalCard({ index, goal, progress }: { index: number; goal: string; progress: GoalProgress }) {
  const percent = progress.ratio !== undefined ? Math.round(Math.min(progress.ratio, 1) * 100) : null

  return (
    <div className="bg-card/30 border border-border/50 rounded-lg p-4">
      <div className="flex items-start gap-3">
        <span className="font-mono text-xs text-neon-orange shrink-0 pt-0.5">
          {String(index + 1).padStart(2, '0')}
        </span>
        <span className="font-sans text-sm text-foreground flex-1 min-w-0">{goal}</span>
      </div>
      <div className="mt-3 pl-7">
        <div className="flex items-baseline justify-between gap-2 font-mono text-[11px]">
          <span className="text-muted-foreground">{progress.metricLabel}</span>
          <span className="text-foreground shrink-0 flex items-center gap-1">
            {progress.trend && (
              progress.trend.direction === 'up' ? (
                <ArrowUp className="w-3 h-3" aria-hidden />
              ) : progress.trend.direction === 'down' ? (
                <ArrowDown className="w-3 h-3" aria-hidden />
              ) : (
                <Minus className="w-3 h-3" aria-hidden />
              )
            )}
            {progress.valueLabel}
            {progress.trend?.text && (
              <span className="text-muted-foreground">{progress.trend.text}</span>
            )}
          </span>
        </div>
        {percent !== null && (
          <div
            className="mt-2 h-1.5 rounded-full bg-muted overflow-hidden"
            role="progressbar"
            aria-label={`${goal}: ${progress.metricLabel}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <div
              className={cn(
                'h-full rounded-full transition-[width] duration-500',
                percent >= 100 ? 'bg-[oklch(0.72_0.18_150)]' : 'bg-neon-orange',
              )}
              style={{ width: `${percent}%` }}
            />
          </div>
        )}
      </div>
    </div>
  )
}

const HEADING = 'font-mono text-xs text-neon-orange uppercase tracking-wider mb-3'

/** The plan itself: goals with progress, the weekly split and how to add load. */
export function ProgramOverview({ store, runs }: { store: GymStore; runs: RunSessionLog[] }) {
  const { hash } = useLocation()
  const schedule = program.schedule as Record<string, string>
  const weekday = ((new Date().getDay() + 6) % 7) + 1

  const goalContext = useMemo(() => {
    const metrics = getLatestMetrics()
    const fourWeekStart = startOfDay(subDays(new Date(), 27))
    return {
      stats: getTrainingStats(store, runs),
      workoutsThisWeek: getCurrentWeekEntries(store).filter(
        ({ log }) => getDayStatus(log) === 'complete',
      ).length,
      completedLast4Weeks: Object.keys(store).filter(
        (date) =>
          getDayStatus(store[date]) === 'complete' &&
          parseISO(`${date}T12:00:00`) >= fourWeekStart,
      ).length,
      weight: getBodyMetricTrend(metrics, 'weight'),
      waist: getBodyMetricTrend(metrics, 'waist'),
    }
  }, [store, runs])

  // The Home menu links straight to one of these sections. Wait a frame so this runs after the
  // app's scroll-to-top on route change.
  useEffect(() => {
    if (!hash) return
    const frame = requestAnimationFrame(() => {
      document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
    })
    return () => cancelAnimationFrame(frame)
  }, [hash])

  return (
    <>
      <section id="program" className="scroll-mt-16 px-4 mb-6">
        <h2 className={HEADING}>Goals</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          {program.goal.map((goal, index) => (
            <GoalCard
              key={goal}
              index={index}
              goal={goal}
              progress={getGoalProgress(goal, { ...goalContext, schedule })}
            />
          ))}
        </div>
      </section>

      <section id="schedule" className="scroll-mt-16 px-4 mb-6">
        <div className="bg-card/30 border border-border/50 rounded-lg p-4">
          <h2 className={HEADING}>Weekly schedule</h2>
          <p className="text-xs text-muted-foreground mb-2">{getScheduleSectionLabel()}</p>
          <ul className="space-y-1">
            {Object.entries(schedule).map(([day, label]) => {
              const isToday = day === `day${weekday}`
              return (
                <li
                  key={day}
                  aria-current={isToday ? 'date' : undefined}
                  className={cn('flex gap-3 rounded-lg px-2 py-2 text-sm', isToday && 'bg-primary/10')}
                >
                  <span className="text-muted-foreground w-14 shrink-0">{day.replace('day', 'Day ')}</span>
                  <span>{label}</span>
                </li>
              )
            })}
          </ul>
        </div>
      </section>

      <section id="progression" className="scroll-mt-16 px-4 mb-6">
        <div className="bg-card/30 border border-border/50 rounded-lg p-4">
          <h2 className={HEADING}>Progression</h2>
          <p className="font-semibold">{program.progression.method}</p>
          <p className="text-sm text-muted-foreground mt-2">
            Hit the top of the rep range on every set, then add the smallest weight you can.
          </p>
          <p className="text-sm text-primary mt-2">
            {program.progression.example.exercise} — {program.progression.example.nextStep}
          </p>
        </div>
      </section>
    </>
  )
}
