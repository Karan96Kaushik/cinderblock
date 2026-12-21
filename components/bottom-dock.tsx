import { useLocation, useNavigate } from 'react-router-dom'
import { Apple, BarChart3, Dumbbell, Home, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import { paths } from '@/lib/routes'

const TABS = [
  { label: 'Home', icon: Home, to: paths.home(), match: (path: string) => path === '/' },
  { label: 'Train', icon: Dumbbell, to: paths.gym(), match: (path: string) => path.startsWith('/gym') || path.startsWith('/running') },
  {
    label: 'Progress',
    icon: BarChart3,
    to: paths.metrics(),
    match: (path: string) => path.startsWith('/metrics'),
  },
  { label: 'Food', icon: Apple, to: paths.nutrition(), match: (path: string) => path.startsWith('/nutrition') },
  { label: 'Coach', icon: Sparkles, to: paths.aiChat('discuss'), match: (path: string) => path.startsWith('/ai-chat') },
]

export function showsDock(pathname: string): boolean {
  if (pathname.startsWith('/login')) return false
  if (pathname.startsWith('/onboarding')) return false
  if (pathname.startsWith('/program-editor')) return false
  if (pathname.includes('/workout') || pathname.includes('/select')) return false
  if (pathname.startsWith('/running/session')) return false
  if (pathname.startsWith('/ai-chat/') && !pathname.includes('discuss')) return false
  return true
}

export function BottomDock() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  if (!showsDock(pathname)) return null

  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 pointer-events-none">
      <div className="pointer-events-auto max-w-lg mx-auto flex gap-1 rounded-[1.75rem] bg-card/95 border border-border/60 p-1.5 backdrop-blur">
        {TABS.map((tab) => {
          const on = tab.match(pathname) && pathname !== '/settings'
          const Icon = tab.icon
          return (
            <button
              key={tab.label}
              type="button"
              onClick={() => {
                if (!on) navigate(tab.to)
              }}
              className={cn(
                'flex-1 flex flex-col items-center gap-0.5 rounded-[1.25rem] py-2 text-[11px] font-semibold',
                on ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
              )}
            >
              <Icon className="w-5 h-5" aria-hidden />
              {tab.label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
