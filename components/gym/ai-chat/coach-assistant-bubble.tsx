import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { AiChatUiMessage, CoachChip } from '@/lib/ai-chat'
import { CoachChangeCards } from '@/components/gym/ai-chat/coach-change-cards'
import { ProfileSuggestionCard } from '@/components/gym/ai-chat/profile-suggestion-card'
import { cn } from '@/lib/utils'

type CoachAssistantBubbleProps = {
  message: AiChatUiMessage
  hasUnsavedChanges?: boolean
  onChipSelect?: (chip: CoachChip) => void
  /** Hides action chips whose action cannot run right now (e.g. Save with no changes). */
  isChipAvailable?: (chip: CoachChip) => boolean
  onClarificationSelect?: (option: string) => void
  /** Edits cannot be switched while the coach is replying or the plan is saving. */
  editsLocked?: boolean
  onToggleEdits?: (cardIds: string[], accepted: boolean) => void
  onProfileSuggestion?: (accept: boolean) => Promise<void>
}

export function CoachAssistantBubble({
  message,
  hasUnsavedChanges,
  onChipSelect,
  isChipAvailable,
  onClarificationSelect,
  editsLocked,
  onToggleEdits,
  onProfileSuggestion,
}: CoachAssistantBubbleProps) {
  const [detailOpen, setDetailOpen] = useState(false)
  const chips = (message.chips ?? []).filter((chip) => isChipAvailable?.(chip) ?? true)

  if (message.streaming && !message.content) {
    return <span className="text-muted-foreground">Thinking…</span>
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-foreground whitespace-pre-wrap">{message.content}</p>

      {message.editState === 'blocked' ? (
        <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          Not applied{message.hadDraft ? ' · your earlier draft is unchanged' : ''}
        </p>
      ) : null}

      {message.note ? (
        <p className="border-l-2 border-neon-orange/50 pl-2.5 text-sm text-foreground whitespace-pre-wrap">
          {message.note}
        </p>
      ) : null}

      {message.advice ? (
        <p className="border-l-2 border-neon-yellow/50 pl-2.5 text-sm text-muted-foreground">
          <span className="text-foreground">My advice: </span>
          {message.advice}
        </p>
      ) : null}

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
          unsaved={hasUnsavedChanges}
          savedVersion={message.savedVersion}
          locked={editsLocked}
          partial={message.editState === 'partial'}
          onToggle={onToggleEdits}
        />
      ) : null}

      {message.profileSuggestion ? (
        <ProfileSuggestionCard
          update={message.profileSuggestion.update}
          status={message.profileSuggestion.status}
          onAnswer={onProfileSuggestion}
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

      {chips.length > 0 ? (
        <div className="flex flex-wrap gap-2 pt-1">
          {chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => onChipSelect?.(chip)}
              data-haptic="selection"
              className={cn(
                'min-h-[32px] px-3 rounded-full font-sans text-xs font-medium transition-colors',
                chip.action === 'send'
                  ? 'border border-neon-orange/30 text-neon-orange hover:bg-neon-orange/10'
                  : 'bg-neon-orange/15 border border-neon-orange/50 text-neon-orange hover:bg-neon-orange/25',
              )}
            >
              {chip.label}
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