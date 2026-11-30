import { Check, Undo2 } from 'lucide-react'
import type { PlanChangeCard } from '@/lib/ai-chat'
import { cn } from '@/lib/utils'

type CoachChangeCardsProps = {
  cards: PlanChangeCard[]
  onAccept?: (cardId: string) => void
  onUndo?: (cardId: string) => void
}

export function CoachChangeCards({ cards, onAccept, onUndo }: CoachChangeCardsProps) {
  if (cards.length === 0) return null

  return (
    <ul className="mt-3 space-y-2">
      {cards.map((card) => (
        <li
          key={card.id}
          className={cn(
            'rounded-md border px-3 py-2 text-xs font-mono leading-snug',
            card.accepted
              ? 'border-neon-orange/40 bg-neon-orange/5 text-foreground'
              : 'border-border bg-muted/40 text-muted-foreground line-through',
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <span className="flex-1">{card.label}</span>
            <div className="flex shrink-0 gap-1">
              {card.accepted ? (
                <button
                  type="button"
                  onClick={() => onUndo?.(card.id)}
                  className="p-1 rounded text-muted-foreground hover:text-neon-orange"
                  aria-label="Undo change"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onAccept?.(card.id)}
                  className="p-1 rounded text-muted-foreground hover:text-neon-orange"
                  aria-label="Accept change"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
          {card.op.reason ? (
            <p className="mt-1 text-[10px] text-muted-foreground normal-case">{card.op.reason}</p>
          ) : null}
        </li>
      ))}
    </ul>
  )
}