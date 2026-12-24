import { useEffect, useState, type ReactNode } from 'react'
import { format, parseISO } from 'date-fns'
import { ChevronRight, Dumbbell, Play, Ruler } from 'lucide-react'
import {
  getProgramWorkoutKeys,
  getScheduleHint,
  getWorkoutLogLabel,
  type ProgramWorkoutKey,
} from '@/lib/program'
import { useActiveProgram } from '@/hooks/use-active-program'
import { useLoggedProgram } from '@/hooks/use-logged-program'
import { CyberHeader } from '@/components/cyber-header'
import { WorkoutCover } from '@/components/workout-cover'
import { getLatestMetrics } from '@/components/metrics/metrics-tracker'
import { readGymLog } from '@/lib/sync/storage'
import { TRAINING_LOG_EVENT } from '@/lib/sync/events'
import {
  formatRunSummary,
  formatTimer,
  getCurrentWeekRuns,
  hasResumableRunSession,
  PHASE_LABELS,
  PHASE_ORDER,
  readActiveRunSession,
  readRunLog,
  type RunSessionLog,
} from '@/lib/running'
import type { DayLog, GymStore } from '@/components/gym/gym-tracker'
import {
  getCurrentWeekEntries,
  getDayStatus,
  getIncompleteWorkoutEntry,
  isExerciseAddressed,
} from '@/components/gym/gym-tracker'
import { formatDayLogSummary } from '@/components/gym/workout-session-details'
import {
  getBodyMetricTrend,
  getTrainingStats,
  getWeekRange,
  type BodyMetricTrend,
  type TrainingStats,
} from '@/components/training-stats'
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

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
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


  const incompleteWorkout = getIncompleteWorkoutEntry(store)
  const { program: incompleteWorkoutProgram } = useLoggedProgram(incompleteWorkout?.log)
  const weekActivities = getCurrentWeekActivities(store, runs)
  const { start: weekStart, end: weekEnd } = getWeekRange(0)
  const weekLabel = `${format(weekStart, 'MMM d')} – ${format(weekEnd, 'MMM d')}`
  const weekGymCompleted = weekActivities.filter(
    (a) => a.kind === 'gym' && getDayStatus(a.log) === 'complete',
  ).length
  const weekRuns = weekActivities.filter((a) => a.kind === 'run').length
  const weekday = ((new Date().getDay() + 6) % 7) + 1
  const todayPlan = String((program.schedule as Record<string, string>)[`day${weekday}`] ?? '')
  const plannedDays = Object.values(program.schedule as Record<string, string>).filter(
    (label) => label && !/^\s*rest\b/i.test(label),
  ).length
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  const today = format(new Date(), 'yyyy-MM-dd')
  const todayStatus = getDayStatus(store[today])
  const todayLabel = todayPlan.toLowerCase()
  // Longest name first, so "Push B" is not taken for "Push".
  const todayKey = getProgramWorkoutKeys()
    .filter((key: ProgramWorkoutKey) => todayLabel.includes(program.workouts[key].name.toLowerCase()))
    .sort((a, b) => program.workouts[b].name.length - program.workouts[a].name.length)[0]
  const todayIsRest = todayStatus === 'rest' || !todayPlan || /^\s*rest\b/i.test(todayPlan)
  const todayIsRunOnly = !incompleteWorkout && !todayIsRest && !todayKey && /\brun/i.test(todayPlan)

  const todayCard: TodayCardProps = (() => {
    if (incompleteWorkout) {
      const { date, log } = incompleteWorkout
      const title = getWorkoutLogLabel(log, incompleteWorkoutProgram)
      const exercises = Object.values(log.exercises)
      const older = date !== today
      return {
        eyebrow: older ? `Unfinished · ${format(parseISO(`${date}T12:00:00`), 'EEE, MMM d')}` : 'In progress',
        title,
        detail: `${exercises.filter(isExerciseAddressed).length} of ${exercises.length} exercises done`,
        cover: { name: title, workoutKey: log.workoutKey in program.workouts ? log.workoutKey : undefined },
        action: 'Continue workout',
        starts: true,
        onAction: () => onContinueWorkout(date),
        // An old unfinished session should not stand in the way of today's.
        secondary: older
          ? { label: todayIsRest ? 'Choose another workout' : "Start today's workout", onClick: () => onContinueWorkout(today) } : undefined,
      }
    }
    if (todayStatus === 'complete') {
      const title = getWorkoutLogLabel(store[today]!, program)
      const { workoutKey } = store[today]!
      return {
        eyebrow: 'Done for today',
        title,
        detail: 'Nice work. Rest up for the next one.',
        cover: { name: title, workoutKey: workoutKey in program.workouts ? workoutKey : undefined },
        action: 'View session',
        onAction: () => onContinueWorkout(today),
      }
    }
    if (todayIsRest) {
      return {
        eyebrow: "Today's plan",
        title: todayStatus === 'rest' || !todayPlan ? 'Rest day' : todayPlan,
        detail: 'Recover today, or train if you feel fresh.',
        action: 'Choose a workout',
        onAction: () => onContinueWorkout(today),
      }
    }
    if (todayIsRunOnly) {
      return { eyebrow: "Today's plan", title: todayPlan, action: 'Start run', starts: true, onAction: onStartRunning }
    }
    const count = todayKey ? program.workouts[todayKey].exercises.length : 0
    return {
      eyebrow: "Today's plan",
      title: todayPlan,
      detail: count ? `${count} exercises` : undefined,
      cover: { name: todayPlan, workoutKey: todayKey },
      action: 'Start workout',
      starts: true,
      // With nothing logged for today, this opens the workout picker.
      onAction: () => onContinueWorkout(today),
    }
  })()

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

          <TodayCard {...todayCard} />

          {activeRun && (
            <button type="button" onClick={onContinueRun} className="w-full text-left rounded-2xl bg-neon-yellow/15 px-4 py-3">
              <p className="font-semibold">Run · {PHASE_LABELS[PHASE_ORDER[activeRun.phaseIndex] ?? 'warmup']}</p>
              <p className="text-sm text-neon-yellow">
                {activeRun.running ? 'In progress' : `Paused · ${formatTimer(activeRun.remainingSeconds)} left`}
              </p>
            </button>
          )}
          {!activeRun && !todayIsRunOnly && (
            <button type="button" onClick={onStartRunning} className="w-full min-h-12 rounded-full border border-primary/40 text-primary font-semibold">
              Start a run
            </button>
          )}

          <div className="rounded-[1.4rem] border border-border/60 bg-card p-4 flex items-center gap-4">
            <WeekRing done={weekGymCompleted} planned={Math.max(plannedDays, weekGymCompleted, 1)} />
            <div>
              <p className="text-lg font-bold">This week</p>
              <p className="text-sm text-muted-foreground">{weekLabel}</p>
              <p className="text-sm">{weekGymCompleted} workouts · {weekRuns} runs</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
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
                  <WorkoutCover name={workout.name} workoutKey={key} />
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
        </section>
      </main>
    </div>
  )
}

type TodayCardProps = {
  eyebrow: string
  title: string
  detail?: string
  /** Workout artwork. Left out for rest and run days, which use the mountain photo. */
  cover?: { name: string; workoutKey?: string }
  action: string
  /** Shows the play icon, for actions that begin or resume training. */
  starts?: boolean
  onAction: () => void
  secondary?: { label: string; onClick: () => void }
}

/** What to do today, with the one button that starts it. Text sits on a dark photo in every theme. */
function TodayCard({ eyebrow, title, detail, cover, action, starts, onAction, secondary }: TodayCardProps) {
  return (
    <section aria-label="Today" className="relative overflow-hidden rounded-[1.75rem] bg-black">
      <div aria-hidden className="absolute inset-0 [&>img]:h-full [&>img]:w-full [&>img]:aspect-auto [&>img]:rounded-none [&>img]:object-cover [&>img]:object-[50%_25%]">
        {cover ? (
          <WorkoutCover name={cover.name} workoutKey={cover.workoutKey} alt="" />
        ) : (
          <img src="/images/home_hero.jpg" alt="" />
        )}
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/10" />
      <div className="relative flex min-h-80 flex-col justify-end p-5">
        <p className="text-sm text-white/90">{eyebrow}</p>
        <h2 className="text-3xl font-bold leading-tight text-white">{title}</h2>
        {detail && <p className="mt-1 text-sm text-white/90">{detail}</p>}
        <button
          type="button"
          onClick={onAction}
          className="mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-primary text-lg font-bold text-primary-foreground"
        >
          {starts && <Play className="h-5 w-5" aria-hidden />}
          {action}
        </button>
        {secondary && (
          <button
            type="button"
            onClick={secondary.onClick}
            className="mt-2 min-h-11 w-full rounded-full border border-white/40 font-semibold text-white"
          >
            {secondary.label}
          </button>
        )}
      </div>
    </section>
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
