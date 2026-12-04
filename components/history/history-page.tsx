import { useLocation, useNavigate } from 'react-router-dom'
import { ScreenHeader } from '@/components/settings/screen-header'
import { useTrainingHistory } from '@/components/history/use-training-history'
import { WorkoutHistoryList } from '@/components/history/workout-history-list'
import { RunHistoryList } from '@/components/history/run-history-list'

export function HistoryPage({ onBack }: { onBack: () => void }) {
  const history = useTrainingHistory()
  const location = useLocation()
  const navigate = useNavigate()
  const back = () => {
    if (location.key === 'default') onBack()
    else navigate(-1)
  }

  return (
    <div className="min-h-screen bg-background">
      <ScreenHeader title="HISTORY" onBack={back} />
      <div className="max-w-2xl mx-auto px-4 pt-4 pb-28 space-y-6">
        {history.actionError && (
          <p className="font-mono text-xs text-neon-red">{history.actionError}</p>
        )}
        <section>
          <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-neon-orange mb-2">Workouts</h2>
          <WorkoutHistoryList
            entries={history.entries}
            onDelete={history.deleteWorkout}
            onChangeWorkout={history.changeWorkout}
          />
        </section>
        <section>
          <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-neon-yellow mb-2">Runs</h2>
          <RunHistoryList runs={history.runs} onDelete={history.deleteRun} />
        </section>
      </div>
    </div>
  )
}
