import { Redo2, Undo2 } from 'lucide-react'
import type { PlanChangeCard } from '@/lib/ai-chat'
import { cn } from '@/lib/utils'

type CoachChangeCardsProps = {
  cards: PlanChangeCard[]
  /** The plan still has edits the user has not saved. */
  unsaved?: boolean
  /** Set once these edits are saved; undoing then means going back to an earlier version. */
  savedVersion?: string
  /** Some of the request was left out. */
  partial?: boolean
  locked?: boolean
  onToggle?: (cardIds: string[], accepted: boolean) => void
}

/** The edits a reply made, in schedule order. This is the only place to undo them. */
export function CoachChangeCards({
  cards,
  unsaved,
  savedVersion,
  partial,
  locked,
  onToggle,
}: CoachChangeCardsProps) {
  const active = cards.filter((card) => card.accepted)
  // Edits undone before saving are not part of the saved version.
  const inWeekOrder = [...(savedVersion ? active : cards)].sort((a, b) => a.order - b.order)
  if (inWeekOrder.length === 0) return null

  const allUndone = active.length === 0
  const status = savedVersion
    ? `Saved in v${savedVersion}`
    : allUndone
      ? 'Undone'
      : unsaved
        ? `${partial ? 'Partly applied to draft' : 'Applied to draft'} · tap Save to keep`
        : null

  return (
    <div className="mt-3 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-[10px] uppercase tracking-wider text-neon-orange">{status}</p>
        {!savedVersion && cards.length > 1 && active.length !== 1 ? (
          <ToggleButton
            undo={!allUndone}
            label={allUndone ? `Redo all ${cards.length}` : `Undo all ${active.length}`}
            disabled={locked}
            onClick={() => onToggle?.((allUndone ? cards : active).map((card) => card.id), allUndone)}
          />
        ) : null}
      </div>
      <ul className="space-y-2">
        {inWeekOrder.map((card) => (
          <li
            key={card.id}
            className={cn(
              'rounded-md border px-3 py-2 text-xs leading-snug',
              card.accepted
                ? 'border-neon-orange/40 bg-neon-orange/5 text-foreground'
                : 'border-border bg-muted/40 text-muted-foreground',
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className={cn('flex-1 py-1', !card.accepted && 'line-through')}>{card.label}</span>
              {savedVersion ? null : (
                <ToggleButton
                  undo={card.accepted}
                  label={card.accepted ? 'Undo' : 'Redo'}
                  describes={card.label}
                  disabled={locked}
                  onClick={() => onToggle?.([card.id], !card.accepted)}
                />
              )}
            </div>
            {card.op.reason ? (
              <p className="text-[11px] text-muted-foreground">{card.op.reason}</p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

function ToggleButton({
  undo,
  label,
  describes,
  disabled,
  onClick,
}: {
  undo: boolean
  label: string
  /** The edit this button acts on, for screen readers. */
  describes?: string
  disabled?: boolean
  onClick: () => void
}) {
  const Icon = undo ? Undo2 : Redo2
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-haptic="selection"
      aria-label={describes ? `${label}: ${describes}` : label}
      className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-muted-foreground hover:text-neon-orange disabled:opacity-40"
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </button>
  )
}
