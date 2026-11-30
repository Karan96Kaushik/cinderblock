import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { AiChatUiMessage } from '@/hooks/useWorkoutAIChat'
import { CoachChangeCards } from '@/components/gym/ai-chat/coach-change-cards'
import { cn } from '@/lib/utils'

type CoachAssistantBubbleProps = {
  message: AiChatUiMessage
  onChipSelect?: (chip: string) => void
  onClarificationSelect?: (option: string) => void
  onAcceptChange?: (cardId: string) => void
  onUndoChange?: (cardId: string) => void
}

export function CoachAssistantBubble({
  message,
  onChipSelect,
  onClarificationSelect,
  onAcceptChange,
  onUndoChange,
}: CoachAssistantBubbleProps) {
  const [detailOpen, setDetailOpen] = useState(false)

  if (message.streaming && !message.content) {
    return <span className="text-muted-foreground">Thinking…</span>
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-foreground">{message.content}</p>

      {message.detail ? (
        <div>
          <button
            type="button"
            onClick={() => setDetailOpen((open) => !open)}
            className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground hover:text-neon-orange"
          >
            Why?
            {detailOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
          {detailOpen ? (
            <p className="mt-1 text-xs text-muted-foreground leading-relaxed whitespace-pre-wrap">
              {message.detail}
            </p>
          ) : null}
        </div>
      ) : null}

      {message.changeCards ? (
        <CoachChangeCards
          cards={message.changeCards}
          onAccept={(cardId) => onAcceptChange?.(cardId)}
          onUndo={(cardId) => onUndoChange?.(cardId)}
        />
      ) : null}

      {message.clarification ? (
        <div className="pt-1 space-y-1.5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            {message.clarification.question}
          </p>
          <div className="flex flex-wrap gap-2">
            {message.clarification.options.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => onClarificationSelect?.(option)}
                className="min-h-[32px] px-3 rounded-full border border-border font-mono text-[11px] text-foreground hover:border-neon-orange/50 hover:text-neon-orange"
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {message.chips && message.chips.length > 0 ? (
        <div className="flex flex-wrap gap-2 pt-1">
          {message.chips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onChipSelect?.(chip)}
              className={cn(
                'min-h-[32px] px-3 rounded-full font-mono text-[11px] font-bold tracking-wider uppercase transition-colors',
                'border border-neon-orange/30 text-neon-orange hover:bg-neon-orange/10',
              )}
            >
              {chip}
            </button>
          ))}
        </div>
      ) : null}

      {message.streaming ? (
        <span className="inline-block w-1.5 h-4 ml-1 align-middle bg-neon-orange/80 animate-pulse" />
      ) : null}
    </div>
  )
}