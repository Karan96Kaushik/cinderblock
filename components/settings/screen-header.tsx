import { format } from 'date-fns'
import { ChevronLeft } from 'lucide-react'

export function ScreenHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="sticky top-0 z-50 bg-background/95 border-b border-border backdrop-blur-sm">
      <div className="max-w-2xl mx-auto grid grid-cols-[1fr_auto_1fr] items-center px-4 py-2.5">
        <button
          type="button"
          onClick={onBack}
          data-haptic="light"
          aria-label="Back"
          className="justify-self-start flex items-center text-muted-foreground hover:text-neon-orange transition-colors min-h-11 px-1"
        >
          <ChevronLeft className="w-5 h-5" aria-hidden="true" />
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
