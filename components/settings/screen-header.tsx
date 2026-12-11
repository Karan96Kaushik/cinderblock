import { format } from 'date-fns'

export function ScreenHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="sticky top-0 z-50 bg-background/95 border-b border-border backdrop-blur-sm">
      <div className="max-w-2xl mx-auto flex items-center justify-between px-4 py-2.5">
        <button
          type="button"
          onClick={onBack}
          data-haptic="light"
          aria-label="Back"
          className="flex items-center text-muted-foreground hover:text-neon-orange transition-colors min-h-11 px-1"
        >
          <svg viewBox="0 0 10 10" className="w-3 h-3 fill-current" aria-hidden="true">
            <polygon points="9,0 9,10 0,5" />
          </svg>
        </button>
        <span className="font-sans text-xs font-bold tracking-widest text-neon-orange neon-text-orange">
          {title}
        </span>
        <span className="font-mono text-xs text-muted-foreground w-[100px] text-right">
          {format(new Date(), 'MMM d')}
        </span>
      </div>
    </div>
  )
}
