import { useEffect, useState, type ReactNode } from 'react'
import {
  addWeeks,
  differenceInCalendarDays,
  endOfWeek,
  format,
  parseISO,
  startOfDay,
  startOfWeek,
  subDays,
} from 'date-fns'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Calendar,
  ChevronRight,
  ClipboardList,
  Dumbbell,
  Flame,
  Footprints,
  Play,
  Minus,
  Ruler,
  TrendingUp,
} from 'lucide-react'
import {
  getProgramWorkoutKeys,
  getScheduleHint,
  getScheduleSectionLabel,
  getWorkoutLogLabel,
  getWorkoutTextColorClass,
  REST_DAY_KEY,
  type ProgramWorkoutKey,
} from '@/lib/program'
import { useActiveProgram } from '@/hooks/use-active-program'
import { useLoggedProgram } from '@/hooks/use-logged-program'
import { formatProgramVersionLabel } from '@/lib/program-version'
import { CyberHeader } from '@/components/cyber-header'
import { WorkoutCover } from '@/components/workout-cover'
import {
  getLatestMetrics,
  type MetricEntry,
  type MetricsStore,
} from '@/components/metrics/metrics-tracker'
import { readGymLog } from '@/lib/sync/storage'
import { TRAINING_LOG_EVENT } from '@/lib/sync/events'
import {
  formatPlanSummary,
  formatRunSummary,
  formatTimer,
  getCurrentWeekRuns,
  getLastRun,
  hasResumableRunSession,
  PHASE_LABELS,
  PHASE_ORDER,
  readActiveRunSession,
  readRunLog,
  type RunSessionLog,
} from '@/lib/running'
import { RunSessionDetails } from '@/components/running/run-session-details'
import type { DayLog, GymStore } from '@/components/gym/gym-tracker'
import {
  getCurrentWeekEntries,
  getDayStatus,
  getIncompleteWorkoutEntry,
  isExerciseAddressed,
} from '@/components/gym/gym-tracker'
import { formatDayLogSummary } from '@/components/gym/workout-session-details'
import { cn } from '@/lib/utils'

interface HomePageProps {
  onStartTraining: () => void
  onExploreWorkout: (workoutKey?: string) => void
  onContinueWorkout: (date: string) => void
  onStartRunning: () => void
  onContinueRun: () => void
  onOpenMetrics: () => void
  onOpenSettings: () => void
  onOpenAiChat?: () => void
}

function isGymSessionComplete(log: DayLog | undefined): boolean {
  if (!log) return false
  if (log.workoutKey === REST_DAY_KEY) return true
  const exercises = Object.values(log.exercises)
  return exercises.length > 0 && exercises.every((e) => isExerciseAddressed(e))
}

function dateInRange(date: string, start: Date, end: Date): boolean {
  const day = parseISO(`${date}T12:00:00`)
  return day >= start && day <= end
}

function getWeekRange(weekOffset: number) {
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

function getTrainingStats(store: GymStore, runs: RunSessionLog[]) {
  const dates = Object.keys(store)
  return {
    sessions: countStat(dates),
    completed: countStat(dates.filter((date) => isGymSessionComplete(store[date]))),
    runs: countStat(runs.map((run) => run.date)),
  }
}

type TrainingStats = ReturnType<typeof getTrainingStats>

type BodyMetricTrend = {
  value: number
  delta: number | null
  referenceLabel: string | null
}

/**
 * Compares the latest reading against the most recent one at least ~a month older,
 * falling back to the oldest earlier reading when history is shorter than that.
 */
function getBodyMetricTrend(store: MetricsStore, key: 'weight' | 'waist'): BodyMetricTrend | null {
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

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`
}

type TrendDirection = 'up' | 'down' | 'flat'

function TrendIndicator({
  direction,
  text,
  tone = 'semantic',
  title,
}: {
  direction: TrendDirection
  text: string
  /** Body metrics use neutral tone because "up" isn't inherently good or bad. */
  tone?: 'semantic' | 'neutral'
  title?: string
}) {
  const Icon = direction === 'up' ? ArrowUp : direction === 'down' ? ArrowDown : Minus
  const colorClass =
    tone === 'neutral' || direction === 'flat'
      ? 'text-muted-foreground'
      : direction === 'up'
        ? 'trend-up'
        : 'trend-down'

  return (
    <div
      className={cn('flex items-center justify-center gap-1 font-mono text-[10px] mt-2', colorClass)}
      title={title}
    >
      <Icon className="w-3 h-3 shrink-0" aria-hidden />
      <span>{text}</span>
    </div>
  )
}

function compareDirection(current: number, previous: number): TrendDirection {
  if (current > previous) return 'up'
  if (current < previous) return 'down'
  return 'flat'
}

function CountStatCard({
  label,
  stat,
  valueClassName,
}: {
  label: string
  stat: CountStat
  valueClassName: string
}) {
  return (
    <div className="home-surface border border-border rounded-lg p-4 text-center">
      <div className={cn('font-sans text-2xl font-bold', valueClassName)}>{stat.total}</div>
      <div className="font-mono text-xs text-muted-foreground mt-1">{label}</div>
      <TrendIndicator
        direction={compareDirection(stat.thisWeek, stat.lastWeek)}
        text={`${stat.thisWeek} this wk · ${stat.lastWeek} last`}
        title={`${stat.thisWeek} this week vs ${stat.lastWeek} last week`}
      />
    </div>
  )
}

function BodyStatCard({ label, unit, trend }: { label: string; unit: string; trend: BodyMetricTrend }) {
  return (
    <div className="home-surface border border-border rounded-lg p-4 text-center">
      <div className="font-sans text-2xl font-bold text-foreground">
        {formatNumber(trend.value)}
        <span className="text-sm font-normal text-muted-foreground ml-1">{unit}</span>
      </div>
      <div className="font-mono text-xs text-muted-foreground mt-1">{label}</div>
      {trend.delta !== null && trend.referenceLabel ? (
        <TrendIndicator
          tone="neutral"
          direction={trend.delta > 0 ? 'up' : trend.delta < 0 ? 'down' : 'flat'}
          text={`${Math.abs(trend.delta).toFixed(1)} ${unit} ${trend.referenceLabel}`}
        />
      ) : (
        <div className="font-mono text-[10px] text-muted-foreground/70 mt-2">First entry</div>
      )}
    </div>
  )
}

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
    <div className="home-surface border border-border rounded-lg p-4">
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

const WEEK_STATUS_STYLES = {
  complete: 'status-pill-complete',
  partial: 'status-pill-progress',
  rest: 'status-pill-neutral',
  empty: 'status-pill-neutral',
} as const

const WEEK_STATUS_LABELS = {
  complete: 'Complete',
  partial: 'In progress',
  rest: 'Rest',
  empty: 'Empty',
} as const

const PILL_BASE = 'font-mono text-[10px] uppercase px-2 py-0.5 rounded border shrink-0'

function WeekRunRow({ run }: { run: RunSessionLog }) {
  const displayDate = format(parseISO(`${run.date}T12:00:00`), 'EEE, MMM d')

  return (
    <div className="flex items-center gap-3 py-2.5 border-b border-border/50 last:border-0">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className="font-mono text-xs text-muted-foreground">{displayDate}</span>
          <span className={cn(PILL_BASE, 'status-pill-run')}>Run</span>
        </div>
        <p className="font-sans text-sm text-foreground break-words">{formatRunSummary(run)}</p>
      </div>
      <span className="w-4 shrink-0" aria-hidden />
    </div>
  )
}

type WeekActivity =
  | { kind: 'gym'; date: string; log: DayLog; sortKey: number }
  | { kind: 'run'; run: RunSessionLog; sortKey: number }

function getCurrentWeekActivities(store: GymStore, runs: RunSessionLog[]): WeekActivity[] {
  const gym = getCurrentWeekEntries(store).map(({ date, log }) => ({
    kind: 'gym' as const,
    date,
    log,
    sortKey: parseISO(`${date}T12:00:00`).getTime(),
  }))
  const runActivities = getCurrentWeekRuns(runs).map((run) => ({
    kind: 'run' as const,
    run,
    sortKey: run.completedAt,
  }))

  return [...gym, ...runActivities].sort((a, b) => {
    const dateA = a.kind === 'gym' ? a.date : a.run.date
    const dateB = b.kind === 'gym' ? b.date : b.run.date
    const dateCmp = dateA.localeCompare(dateB)
    if (dateCmp !== 0) return dateCmp
    return a.sortKey - b.sortKey
  })
}

function WeekWorkoutRow({
  date,
  log,
  onOpen,
}: {
  date: string
  log: DayLog
  onOpen: (date: string) => void
}) {
  const status = getDayStatus(log)
  const displayDate = format(parseISO(`${date}T12:00:00`), 'EEE, MMM d')
  const { program: resolvedProgram } = useLoggedProgram(log)

  return (
    <button
      type="button"
      onClick={() => onOpen(date)}
      data-haptic="selection"
      aria-label={`Open ${displayDate} session details`}
      className="group text-left flex items-center gap-3 py-2.5 border-b border-border/50 last:border-0 hover:bg-neon-orange/5 -mx-2 px-2 w-[calc(100%+1rem)] rounded-md transition-colors"
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className="font-mono text-xs text-muted-foreground">{displayDate}</span>
          <span className={cn(PILL_BASE, WEEK_STATUS_STYLES[status])}>{WEEK_STATUS_LABELS[status]}</span>
        </div>
        <p className="font-sans text-sm text-foreground break-words">
          {formatDayLogSummary(log, resolvedProgram)}
        </p>
      </div>
      <ChevronRight
        className="w-4 h-4 shrink-0 text-muted-foreground/60 group-hover:text-neon-orange group-hover:translate-x-0.5 transition-all"
        aria-hidden
      />
    </button>
  )
}

export function HomePage({
  onStartTraining,
  onExploreWorkout,
  onContinueWorkout,
  onStartRunning,
  onContinueRun,
  onOpenMetrics,
  onOpenSettings,
  onOpenAiChat,
}: HomePageProps) {
  const { program } = useActiveProgram()
  const [store, setStore] = useState<GymStore>({})
  const [runs, setRuns] = useState<RunSessionLog[]>([])
  const [activeRun, setActiveRun] = useState<ReturnType<typeof readActiveRunSession>>(null)
  const [stats, setStats] = useState<TrainingStats>(() => getTrainingStats({}, []))
  const [weightTrend, setWeightTrend] = useState<BodyMetricTrend | null>(null)
  const [waistTrend, setWaistTrend] = useState<BodyMetricTrend | null>(null)

  useEffect(() => {
    const refresh = () => {
      const gymLog = readGymLog()
      const runLog = readRunLog()
      setStore(gymLog)
      setRuns(runLog)
      setActiveRun(hasResumableRunSession() ? readActiveRunSession() : null)
      setStats(getTrainingStats(gymLog, runLog))

      const metrics = getLatestMetrics()
      setWeightTrend(getBodyMetricTrend(metrics, 'weight'))
      setWaistTrend(getBodyMetricTrend(metrics, 'waist'))
    }

    refresh()
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener(TRAINING_LOG_EVENT, refresh)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener(TRAINING_LOG_EVENT, refresh)
    }
  }, [])

  const todayLabel = format(new Date(), 'EEEE, MMMM d')
  const scheduleEntries = Object.entries(program.schedule)

  const incompleteWorkout = getIncompleteWorkoutEntry(store)
  const { program: incompleteWorkoutProgram } = useLoggedProgram(incompleteWorkout?.log)
  const lastRun = getLastRun(runs)
  const weekActivities = getCurrentWeekActivities(store, runs)
  const { start: weekStart, end: weekEnd } = getWeekRange(0)
  const weekLabel = `${format(weekStart, 'MMM d')} – ${format(weekEnd, 'MMM d')}`
  const weekGymCompleted = weekActivities.filter(
    (a) => a.kind === 'gym' && getDayStatus(a.log) === 'complete',
  ).length
  const weekRest = weekActivities.filter(
    (a) => a.kind === 'gym' && getDayStatus(a.log) === 'rest',
  ).length
  const weekRuns = weekActivities.filter((a) => a.kind === 'run').length
  const hasStats =
    stats.sessions.total > 0 ||
    stats.completed.total > 0 ||
    stats.runs.total > 0 ||
    weightTrend ||
    waistTrend

  const fourWeekStart = startOfDay(subDays(new Date(), 27))
  const completedLast4Weeks = Object.keys(store).filter(
    (date) =>
      getDayStatus(store[date]) === 'complete' &&
      parseISO(`${date}T12:00:00`) >= fourWeekStart,
  ).length
  const goalContext = {
    schedule: program.schedule as Record<string, string>,
    stats,
    workoutsThisWeek: weekGymCompleted,
    completedLast4Weeks,
    weight: weightTrend,
    waist: waistTrend,
  }

  const weekday = ((new Date().getDay() + 6) % 7) + 1
  const todayPlan = String((program.schedule as Record<string, string>)[`day${weekday}`] ?? '')
  const plannedDays = Object.values(program.schedule as Record<string, string>).filter(
    (label) => label && !/^\s*rest\b/i.test(label),
  ).length
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  return (
    <div className="min-h-screen bg-background relative">
      <CyberHeader
        onTrainingClick={onStartTraining}
        onRunningClick={onStartRunning}
        onMetricsClick={onOpenMetrics}
        onSettingsClick={onOpenSettings}
        onAiChatClick={onOpenAiChat}
      />

      <main className="relative z-10 pt-20 pb-28 home-page-content">
        <section className="max-w-3xl mx-auto px-4 py-4 space-y-4">
          <div>
            <p className="text-sm text-muted-foreground">{greeting}</p>
            <h1 className="text-xl font-bold text-foreground">{program.name}</h1>
          </div>

          <div className="relative overflow-hidden rounded-[1.75rem] min-h-56">
            <img src="/images/home_hero.jpg" alt="" className="absolute inset-0 w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
            <div className="relative flex flex-col justify-end min-h-56 p-5">
              <p className="text-sm text-white/80">{program.name}</p>
              <p className="text-3xl font-bold text-white leading-tight">Small steps.</p>
              <p className="text-3xl font-bold text-primary leading-tight">Big results.</p>
              <p className="text-sm text-white/90 mt-2">{todayPlan || 'Show up. Log the work.'}</p>
            </div>
          </div>

          {incompleteWorkout && (
            <button
              type="button"
              onClick={() => onContinueWorkout(incompleteWorkout.date)}
              className="w-full text-left rounded-2xl bg-primary/15 px-4 py-3"
            >
              <p className="font-semibold">Continue {getWorkoutLogLabel(incompleteWorkout.log, incompleteWorkoutProgram)}</p>
              <p className="text-sm text-primary">Unfinished · {format(parseISO(`${incompleteWorkout.date}T12:00:00`), 'EEE, MMM d')}</p>
            </button>
          )}
          {activeRun && (
            <button type="button" onClick={onContinueRun} className="w-full text-left rounded-2xl bg-neon-yellow/15 px-4 py-3">
              <p className="font-semibold">Run · {PHASE_LABELS[PHASE_ORDER[activeRun.phaseIndex] ?? 'warmup']}</p>
              <p className="text-sm text-neon-yellow">
                {activeRun.running ? 'In progress' : `Paused · ${formatTimer(activeRun.remainingSeconds)} left`}
              </p>
            </button>
          )}

          {!/rest/i.test(todayPlan) && todayPlan && (
            <div className="rounded-[1.4rem] border border-border/60 bg-card p-3">
              <WorkoutCover name={todayPlan} alt={todayPlan} />
            </div>
          )}

          <div className="rounded-[1.4rem] border border-border/60 bg-card p-4 flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-xs text-muted-foreground">Today's plan</p>
              <p className="text-xl font-bold">{incompleteWorkout ? getWorkoutLogLabel(incompleteWorkout.log, incompleteWorkoutProgram) : todayPlan || 'Open training'}</p>
            </div>
            <button
              type="button"
              aria-label="Start"
              onClick={() => {
                if (incompleteWorkout) onContinueWorkout(incompleteWorkout.date)
                else if (activeRun) onContinueRun()
                else onStartTraining()
              }}
              className="w-14 h-14 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0"
            >
              <Play className="w-7 h-7" />
            </button>
          </div>

          <div className="rounded-[1.4rem] border border-border/60 bg-card p-4 flex items-center gap-4">
            <WeekRing done={weekGymCompleted} planned={Math.max(plannedDays, weekGymCompleted, 1)} />
            <div>
              <p className="text-lg font-bold">This week</p>
              <p className="text-sm text-muted-foreground">{weekLabel}</p>
              <p className="text-sm">{weekGymCompleted} workouts · {weekRuns} runs</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <MetricTile icon={<Flame className="w-4 h-4 text-primary" />} value={String(stats.sessions.thisWeek)} label="Sessions this week" />
            <MetricTile icon={<Footprints className="w-4 h-4 text-primary" />} value={String(stats.runs.thisWeek)} label="Runs this week" />
            <MetricTile icon={<Dumbbell className="w-4 h-4 text-primary" />} value={String(stats.completed.total)} label="Workouts finished" />
            <MetricTile icon={<Ruler className="w-4 h-4 text-primary" />} value={weightTrend ? `${formatNumber(weightTrend.value)} kg` : '—'} label={waistTrend ? `Waist ${formatNumber(waistTrend.value)} cm` : 'Latest weight'} />
          </div>

          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Your activity</h2>
            <button type="button" onClick={onStartTraining} className="text-sm font-semibold text-primary">View all</button>
          </div>
          <div className="rounded-[1.4rem] border border-border/60 bg-card p-4">
            {weekActivities.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing logged yet this week.</p>
            ) : (
              weekActivities.map((activity) =>
                activity.kind === 'gym' ? (
                  <WeekWorkoutRow key={`gym-${activity.date}`} date={activity.date} log={activity.log} onOpen={onContinueWorkout} />
                ) : (
                  <WeekRunRow key={activity.run.id} run={activity.run} />
                ),
              )
            )}
          </div>

          <h2 className="text-lg font-bold">Workouts</h2>
          <div className="grid grid-cols-2 gap-3">
            {getProgramWorkoutKeys().map((key: ProgramWorkoutKey) => {
              const workout = program.workouts[key]
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onExploreWorkout(key)}
                  className="rounded-[1.4rem] border border-border/60 bg-card p-3 text-left space-y-2"
                >
                  <WorkoutCover name={workout.name} />
                  <div className="font-semibold">{workout.name}</div>
                  <div className="text-xs text-muted-foreground line-clamp-2">{getScheduleHint(key)}</div>
                  <div className="text-xs">{workout.exercises.length} exercises</div>
                </button>
              )
            })}
          </div>
          <button type="button" onClick={() => onExploreWorkout()} className="w-full min-h-12 rounded-full border border-primary/40 text-primary font-semibold">
            Browse all workouts
          </button>
          {!activeRun && !incompleteWorkout && (
            <button type="button" onClick={onStartRunning} className="w-full min-h-12 rounded-full border border-primary/40 text-primary font-semibold">
              Start a run
            </button>
          )}

          <h2 className="text-lg font-bold">Goals</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {program.goal.map((goal, index) => (
              <GoalCard key={goal} index={index} goal={goal} progress={getGoalProgress(goal, goalContext)} />
            ))}
          </div>

          <h2 className="text-lg font-bold">Weekly schedule</h2>
          <div className="rounded-[1.4rem] border border-border/60 bg-card p-4 space-y-2">
            <p className="text-sm text-primary">{getScheduleSectionLabel()}</p>
            {scheduleEntries.map(([day, label]) => (
              <div key={day} className={cn('flex gap-3 rounded-xl px-2 py-2', day === `day${weekday}` && 'bg-primary/10')}>
                <span className="text-sm text-muted-foreground w-14">{day.replace('day', 'Day ')}</span>
                <span className="text-sm">{label as string}</span>
              </div>
            ))}
          </div>

          <h2 className="text-lg font-bold">Progression</h2>
          <div className="rounded-[1.4rem] border border-border/60 bg-card p-4">
            <p className="font-semibold">{program.progression.method}</p>
            <p className="text-sm text-muted-foreground mt-2">Hit the top of the rep range on every set, then add the smallest weight you can.</p>
            <p className="text-sm text-primary mt-2">{program.progression.example.exercise} — {program.progression.example.nextStep}</p>
          </div>
        </section>
      </main>
    </div>
  )
}

function WeekRing({ done, planned }: { done: number; planned: number }) {
  const ratio = Math.max(0, Math.min(1, done / planned))
  const radius = 32
  const circ = 2 * Math.PI * radius
  return (
    <div className="relative w-20 h-20 shrink-0">
      <svg viewBox="0 0 80 80" className="w-full h-full -rotate-90">
        <circle cx="40" cy="40" r={radius} fill="none" stroke="currentColor" className="text-muted" strokeWidth="8" />
        <circle
          cx="40"
          cy="40"
          r={radius}
          fill="none"
          stroke="currentColor"
          className="text-primary"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${circ * ratio} ${circ}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-xs font-bold">
        {done}/{planned}
        <span className="font-normal text-muted-foreground">done</span>
      </div>
    </div>
  )
}

function MetricTile({ icon, value, label }: { icon: ReactNode; value: string; label: string }) {
  return (
    <div className="h-28 rounded-[1.25rem] border border-border/60 bg-card p-3 flex flex-col justify-between">
      {icon}
      <div>
        <div className="text-xl font-bold">{value}</div>
        <div className="text-xs text-muted-foreground line-clamp-2">{label}</div>
      </div>
    </div>
  )
}
