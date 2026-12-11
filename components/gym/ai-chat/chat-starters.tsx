import { useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { STARTER_GROUP_LABELS, type Starter, type StarterGroup } from '@/lib/ai-chat'
import { cn } from '@/lib/utils'

type ChatStartersProps = {
  starters: Starter[]
  /** grid: grouped cards for an empty chat. strip: one compact row above the composer. */
  variant: 'grid' | 'strip'
  title?: string
  disabled?: boolean
  onSend: (message: string) => void
  onDismiss?: () => void
}

const GROUP_ORDER: StarterGroup[] = ['today', 'adjust', 'learn']

/**
 * Tappable conversation starters. A starter with steps asks for its choices inline
 * (e.g. which exercise, then why), then sends one fully specific message.
 */
export function ChatStarters({ starters, variant, title, disabled, onSend, onDismiss }: ChatStartersProps) {
  const [active, setActive] = useState<Starter | null>(null)
  const [choices, setChoices] = useState<string[]>([])

  function start(starter: Starter) {
    if (disabled) return
    if (starter.steps.length === 0) {
      onSend(starter.compose([]))
      return
    }
    setActive(starter)
    setChoices([])
  }

  function choose(option: string) {
    if (!active || disabled) return
    const next = [...choices, option]
    if (next.length >= active.steps.length) {
      setActive(null)
      setChoices([])
      onSend(active.compose(next))
      return
    }
    setChoices(next)
  }

  function back() {
    if (choices.length) setChoices(choices.slice(0, -1))
    else setActive(null)
  }

  if (active) {
    const step = active.steps[choices.length]
    return (
      <div className={cn(variant === 'grid' ? 'home-surface border border-border rounded-lg p-4' : 'pt-3')}>
        <div className="flex items-center gap-2 mb-2">
          <button
            type="button"
            onClick={back}
            aria-label="Back"
            className="p-1 -ml-1 rounded-md text-muted-foreground hover:text-neon-orange"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <p className="font-sans text-sm font-medium text-foreground">{step.title}</p>
          {active.steps.length > 1 && (
            <span className="ml-auto font-mono text-[10px] text-muted-foreground">
              {choices.length + 1} of {active.steps.length}
            </span>
          )}
        </div>
        <div
          className={cn(
            'flex gap-2',
            variant === 'grid' ? 'flex-wrap max-h-64 overflow-y-auto' : 'overflow-x-auto scrollbar-none',
          )}
          style={variant === 'strip' ? { scrollbarWidth: 'none' } : undefined}
        >
          {step.options.map((option) => (
            <button
              key={option}
              type="button"
              disabled={disabled}
              onClick={() => choose(option)}
              data-haptic="selection"
              className="shrink-0 min-h-[36px] px-3 rounded-full border border-border font-sans text-xs text-foreground hover:border-neon-orange/50 hover:text-neon-orange disabled:opacity-40"
            >
              {option}
            </button>
          ))}
        </div>
      </div>
    )
  }

  if (variant === 'strip') {
    return (
      <div className="pt-3">
        {(title || onDismiss) && (
          <div className="flex items-center gap-2 mb-1.5">
            {title && (
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground truncate">
                {title}
              </p>
            )}
            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss suggestions"
                className="ml-auto p-1 rounded-md text-muted-foreground hover:text-neon-orange"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
        <div className="flex gap-2 overflow-x-auto scrollbar-none" style={{ scrollbarWidth: 'none' }}>
          {starters.map((starter) => (
            <button
              key={starter.id}
              type="button"
              disabled={disabled}
              onClick={() => start(starter)}
              data-haptic="selection"
              className="shrink-0 min-h-[36px] px-3 rounded-full border border-neon-orange/30 font-sans text-xs font-medium text-neon-orange hover:bg-neon-orange/10 disabled:opacity-40"
            >
              {starter.label}
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {title && <p className="font-sans text-sm text-foreground">{title}</p>}
      {GROUP_ORDER.map((group) => {
        const items = starters.filter((s) => s.group === group)
        if (!items.length) return null
        return (
          <section key={group}>
            <h2 className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground mb-2">
              {STARTER_GROUP_LABELS[group]}
            </h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {items.map((starter) => (
                <button
                  key={starter.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => start(starter)}
                  data-haptic="selection"
                  className="home-surface border border-border rounded-lg px-3.5 py-3 text-left flex items-center gap-2 hover:border-neon-orange/50 disabled:opacity-40"
                >
                  <span className="flex-1 font-sans text-sm text-foreground">{starter.label}</span>
                  <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                </button>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
