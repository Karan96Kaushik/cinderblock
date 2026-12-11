import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

export function SettingsGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="px-1 mb-1 font-mono text-[10px] uppercase tracking-[0.18em] text-neon-orange">
        {label}
      </h2>
      <div className="rounded-xl border border-border bg-card/40 divide-y divide-border overflow-hidden">
        {children}
      </div>
    </section>
  )
}

export function SettingsRow({
  label,
  value,
  onClick,
  destructive,
  chevron,
  hint,
}: {
  label: string
  value?: string
  onClick?: () => void
  destructive?: boolean
  chevron?: boolean
  hint?: string
}) {
  const className = cn(
    'w-full min-h-11 px-3 py-2 flex items-center gap-3 text-left',
    onClick && 'hover:bg-neon-orange/5 transition-colors',
  )
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            'block font-sans text-sm truncate',
            destructive ? 'text-neon-red' : 'text-foreground',
          )}
        >
          {label}
        </span>
        {hint && (
          <span className="block font-mono text-[10px] text-muted-foreground break-words">{hint}</span>
        )}
      </span>
      {value && (
        <span className="font-mono text-xs text-muted-foreground truncate max-w-[58%] text-right">
          {value}
        </span>
      )}
      {chevron && <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />}
    </>
  )
  if (onClick) {
    return (
      <button type="button" onClick={onClick} data-haptic="selection" className={className}>
        {body}
      </button>
    )
  }
  return <div className={className}>{body}</div>
}

export function SettingsLink({
  label,
  value,
  to,
  destructive,
}: {
  label: string
  value?: string
  to: string
  destructive?: boolean
}) {
  const navigate = useNavigate()
  return (
    <SettingsRow
      label={label}
      value={value}
      chevron
      destructive={destructive}
      onClick={() => navigate(to)}
    />
  )
}

export function SettingsToggle({
  label,
  checked,
  onCheckedChange,
  ariaLabel,
}: {
  label: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  ariaLabel: string
}) {
  return (
    <label className="w-full min-h-11 px-3 flex items-center gap-3 cursor-pointer">
      <span className="flex-1 font-sans text-sm text-foreground">{label}</span>
      <span className="inline-flex items-center justify-center min-h-11 min-w-11">
        <Switch
          checked={checked}
          onCheckedChange={onCheckedChange}
          aria-label={ariaLabel}
          className="scale-125"
        />
      </span>
    </label>
  )
}
