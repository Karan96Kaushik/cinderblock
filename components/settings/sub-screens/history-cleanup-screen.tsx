import { useState } from 'react'
import { ConfirmRow } from '@/components/settings/confirm-row'
import { useTrainingHistory } from '@/components/history/use-training-history'

function DestructiveButton({
  label,
  onClick,
  strong,
  disabled,
}: {
  label: string
  onClick: () => void
  strong?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-haptic="warning"
      className={
        strong
          ? 'w-full min-h-11 rounded-xl border border-neon-red/50 bg-neon-red/10 font-mono text-xs text-neon-red disabled:opacity-40'
          : 'w-full min-h-11 rounded-xl border border-neon-red/30 font-mono text-xs text-neon-red disabled:opacity-40'
      }
    >
      {label}
    </button>
  )
}

export function HistoryCleanupScreen() {
  const history = useTrainingHistory()
  const [confirmClear, setConfirmClear] = useState<'30d' | 'all' | null>(null)
  const [confirmRunClear, setConfirmRunClear] = useState<'30d' | 'all' | null>(null)
  const hasWorkouts = history.entries.length > 0
  const hasRuns = history.runs.length > 0

  return (
    <div className="max-w-2xl mx-auto px-4 pt-4 pb-28 min-h-[calc(100dvh-7rem)] flex flex-col">
      <p className="font-mono text-[10px] text-muted-foreground">
        Removes workouts and runs on this device. This cannot be undone.
      </p>
      {history.actionError && (
        <p className="mt-3 font-mono text-xs text-neon-red">{history.actionError}</p>
      )}

      <div className="mt-auto pt-8 space-y-5">
        <div className="space-y-2">
          <p className="font-mono text-[10px] uppercase tracking-wider text-neon-red">Workouts</p>
          {confirmClear === '30d' ? (
            <ConfirmRow
              label="Remove workouts older than 30 days?"
              onConfirm={() => {
                history.removeWorkoutsOlderThan(30)
                setConfirmClear(null)
              }}
              onCancel={() => setConfirmClear(null)}
            />
          ) : confirmClear === 'all' ? (
            <ConfirmRow
              label="Delete all workout history?"
              onConfirm={() => {
                history.clearAllWorkouts()
                setConfirmClear(null)
              }}
              onCancel={() => setConfirmClear(null)}
            />
          ) : (
            <>
              <DestructiveButton
                label="Remove workouts older than 30 days"
                disabled={!hasWorkouts}
                onClick={() => setConfirmClear('30d')}
              />
              <DestructiveButton
                label="Delete all workouts"
                strong
                disabled={!hasWorkouts}
                onClick={() => setConfirmClear('all')}
              />
            </>
          )}
        </div>

        <div className="space-y-2">
          <p className="font-mono text-[10px] uppercase tracking-wider text-neon-red">Runs</p>
          {confirmRunClear === '30d' ? (
            <ConfirmRow
              label="Remove runs older than 30 days?"
              onConfirm={() => {
                history.removeRunsOlderThanDays(30)
                setConfirmRunClear(null)
              }}
              onCancel={() => setConfirmRunClear(null)}
            />
          ) : confirmRunClear === 'all' ? (
            <ConfirmRow
              label="Delete all run history?"
              onConfirm={() => {
                history.clearAllRuns()
                setConfirmRunClear(null)
              }}
              onCancel={() => setConfirmRunClear(null)}
            />
          ) : (
            <>
              <DestructiveButton
                label="Remove runs older than 30 days"
                disabled={!hasRuns}
                onClick={() => setConfirmRunClear('30d')}
              />
              <DestructiveButton
                label="Delete all runs"
                strong
                disabled={!hasRuns}
                onClick={() => setConfirmRunClear('all')}
              />
            </>
          )}
        </div>
        {!hasWorkouts && !hasRuns && (
          <p className="font-mono text-[10px] text-muted-foreground">Nothing to clear yet.</p>
        )}
      </div>
    </div>
  )
}
