import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { getWorkoutLogLabel, getSelectableWorkoutKeys, getWorkoutLabel, type WorkoutKey } from '@/lib/program'
import { useLoggedProgram } from '@/hooks/use-logged-program'
import { getDayStatus, type GymStore } from '@/components/gym/gym-tracker'

function StatusBadge({ status }: { status: ReturnType<typeof getDayStatus> }) {
  const styles = {
    complete: 'bg-neon-orange/20 text-neon-orange',
    partial: 'bg-neon-yellow/10 text-neon-yellow',
    rest: 'bg-muted text-muted-foreground',
    empty: 'bg-muted/50 text-muted-foreground',
  }
  const labels = {
    complete: 'Done',
    partial: 'Partial',
    rest: 'Rest',
    empty: 'Empty',
  }
  return (
    <span className={cn('font-mono text-[10px] uppercase px-2 py-0.5 rounded', styles[status])}>
      {labels[status]}
    </span>
  )
}

function WorkoutHistoryEntry({
  date,
  log,
  isExpanded,
  onToggleExpand,
  onDelete,
  onChangeWorkout,
}: {
  date: string
  log: GymStore[string]
  isExpanded: boolean
  onToggleExpand: (date: string) => void
  onDelete: (date: string) => void
  onChangeWorkout: (date: string, key: WorkoutKey) => void
}) {
  const { program: resolvedProgram } = useLoggedProgram(log)
  const status = getDayStatus(log)
  const completed = Object.values(log.exercises).filter((e) => e.completed).length
  const total = Object.keys(log.exercises).length

  return (
    <div
      className={cn(
        'border rounded-lg transition-colors',
        isExpanded ? 'border-neon-orange/40 bg-neon-orange/5' : 'border-border bg-card/30',
      )}
    >
      <button
        type="button"
        onClick={() => onToggleExpand(date)}
        data-haptic="selection"
        className="w-full flex items-center justify-between gap-3 p-3 min-h-11 text-left"
      >
        <div className="min-w-0">
          <div className="font-sans text-sm font-bold text-foreground">
            {format(parseISO(date + 'T12:00:00'), 'EEE, MMM d yyyy')}
          </div>
          <div className="font-mono text-xs text-muted-foreground mt-0.5 truncate">
            {getWorkoutLogLabel(log, resolvedProgram)}
            {status === 'complete' && total > 0 && ` · ${completed}/${total} done`}
            {status === 'partial' && total > 0 && ` · ${completed}/${total} in progress`}
            {status === 'rest' && ' · logged'}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <StatusBadge status={status} />
          {isExpanded ? (
            <ChevronUp className="w-4 h-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="w-4 h-4 text-muted-foreground" />
          )}
        </div>
      </button>

      {isExpanded && (
        <div className="px-3 pb-3 space-y-3 border-t border-border/50 pt-3">
          <div>
            <p className="font-mono text-[10px] text-muted-foreground uppercase tracking-wider mb-2">
              Change workout
            </p>
            <div className="grid grid-cols-2 gap-2">
              {getSelectableWorkoutKeys().map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onChangeWorkout(date, key)}
                  data-haptic="selection"
                  className={cn(
                    'min-h-11 rounded-md border font-mono text-xs transition-colors',
                    log.workoutKey === key
                      ? 'bg-neon-orange/20 border-neon-orange/50 text-neon-orange'
                      : 'border-border text-muted-foreground hover:border-muted-foreground',
                  )}
                >
                  {getWorkoutLabel(key)}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onDelete(date)}
            data-haptic="warning"
            className="w-full min-h-11 rounded-lg border border-neon-red/30 font-mono text-xs tracking-wider uppercase text-neon-red hover:bg-neon-red/10 transition-colors flex items-center justify-center gap-2"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remove this entry
          </button>
        </div>
      )}
    </div>
  )
}

export function WorkoutHistoryList({
  entries,
  onDelete,
  onChangeWorkout,
}: {
  entries: { date: string; log: GymStore[string] }[]
  onDelete: (date: string) => void
  onChangeWorkout: (date: string, key: WorkoutKey) => void
}) {
  const [expandedDate, setExpandedDate] = useState<string | null>(null)

  if (entries.length === 0) {
    return <p className="font-mono text-xs text-muted-foreground py-4">No workouts logged yet.</p>
  }

  return (
    <div className="space-y-2">
      {entries.map(({ date, log }) => (
        <WorkoutHistoryEntry
          key={date}
          date={date}
          log={log}
          isExpanded={expandedDate === date}
          onToggleExpand={(next) => setExpandedDate((prev) => (prev === next ? null : next))}
          onDelete={(next) => {
            onDelete(next)
            if (expandedDate === next) setExpandedDate(null)
          }}
          onChangeWorkout={onChangeWorkout}
        />
      ))}
    </div>
  )
}
