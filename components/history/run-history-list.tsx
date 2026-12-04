import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { ChevronDown, ChevronUp, Footprints, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatPlanSummary, getRunTotalMinutes, type RunSessionLog } from '@/lib/running'

export function RunHistoryList({
  runs,
  onDelete,
}: {
  runs: RunSessionLog[]
  onDelete: (id: string) => void
}) {
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null)

  if (runs.length === 0) {
    return <p className="font-mono text-xs text-muted-foreground py-4">No runs logged yet.</p>
  }

  return (
    <div className="space-y-2">
      {runs.map((run) => {
        const isExpanded = expandedRunId === run.id
        const total = getRunTotalMinutes(run.plan)
        return (
          <div
            key={run.id}
            className={cn(
              'border rounded-lg transition-colors',
              isExpanded ? 'border-neon-yellow/40 bg-neon-yellow/5' : 'border-border bg-card/30',
            )}
          >
            <button
              type="button"
              onClick={() => setExpandedRunId((prev) => (prev === run.id ? null : run.id))}
              data-haptic="selection"
              className="w-full flex items-center justify-between gap-3 p-3 min-h-11 text-left"
            >
              <div className="flex items-start gap-2 min-w-0">
                <Footprints className="w-4 h-4 text-neon-yellow shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-sans text-sm font-bold text-foreground">
                    {format(parseISO(run.date + 'T12:00:00'), 'EEE, MMM d yyyy')}
                  </div>
                  <div className="font-mono text-xs text-muted-foreground mt-0.5 truncate">
                    {formatPlanSummary(run.plan)} · {total} min · {format(new Date(run.completedAt), 'h:mm a')}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded bg-neon-yellow/10 text-neon-yellow">
                  Run
                </span>
                {isExpanded ? (
                  <ChevronUp className="w-4 h-4 text-muted-foreground" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-muted-foreground" />
                )}
              </div>
            </button>
            {isExpanded && (
              <div className="px-3 pb-3 space-y-3 border-t border-border/50 pt-3">
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-lg border border-border/60 bg-background/40 px-2 py-2 text-center">
                    <div className="font-sans text-sm font-bold text-foreground">{run.plan.warmupMinutes}m</div>
                    <div className="font-mono text-[10px] text-muted-foreground uppercase">Warmup</div>
                  </div>
                  <div className="rounded-lg border border-neon-yellow/30 bg-neon-yellow/5 px-2 py-2 text-center">
                    <div className="font-sans text-sm font-bold text-neon-yellow">{run.plan.runMinutes}m</div>
                    <div className="font-mono text-[10px] text-muted-foreground uppercase">Run</div>
                  </div>
                  <div className="rounded-lg border border-border/60 bg-background/40 px-2 py-2 text-center">
                    <div className="font-sans text-sm font-bold text-foreground">{run.plan.cooldownMinutes}m</div>
                    <div className="font-mono text-[10px] text-muted-foreground uppercase">Cooldown</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDelete(run.id)}
                  data-haptic="warning"
                  className="w-full min-h-11 rounded-lg border border-neon-red/30 font-mono text-xs tracking-wider uppercase text-neon-red hover:bg-neon-red/10 transition-colors flex items-center justify-center gap-2"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove this run
                </button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
