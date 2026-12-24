import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ScreenHeader } from '@/components/settings/screen-header'
import { SettingsHome } from '@/components/settings/settings-home'
import { ProfileScreen } from '@/components/settings/sub-screens/profile-screen'
import { RestTimerScreen } from '@/components/settings/sub-screens/rest-timer-screen'
import { SoundsScreen } from '@/components/settings/sub-screens/sounds-screen'
import { NotificationsScreen } from '@/components/settings/sub-screens/notifications-screen'
import { ThemeScreen } from '@/components/settings/sub-screens/theme-screen'
import { TextSizeScreen } from '@/components/settings/sub-screens/text-size-screen'
import { BackupScreen } from '@/components/settings/sub-screens/backup-screen'
import { HistoryCleanupScreen } from '@/components/settings/sub-screens/history-cleanup-screen'
import { paths } from '@/lib/routes'

const TITLES: Record<string, string> = {
  '/settings': 'SETTINGS',
  '/settings/profile': 'TRAINING PROFILE',
  '/settings/rest-timer': 'REST TIMER',
  '/settings/sounds': 'SOUNDS',
  '/settings/notifications': 'NOTIFICATIONS',
  '/settings/theme': 'THEME',
  '/settings/text': 'TEXT SIZE',
  '/settings/backup': 'BACKUP',
  '/settings/history-cleanup': 'CLEAR HISTORY',
}

interface SettingsPageProps {
  onBack: () => void
}

export function SettingsPage({ onBack }: SettingsPageProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const path = location.pathname.replace(/\/+$/, '') || '/settings'
  const known = path in TITLES

  const back = () => {
    if (path !== '/settings') {
      navigate(paths.settings())
      return
    }
    if (location.key === 'default') onBack()
    else navigate(-1)
  }

  let screen = <SettingsHome />
  if (path === '/settings/profile') screen = <ProfileScreen />
  else if (path === '/settings/rest-timer') screen = <RestTimerScreen />
  else if (path === '/settings/sounds') screen = <SoundsScreen />
  else if (path === '/settings/notifications') screen = <NotificationsScreen />
  else if (path === '/settings/theme') screen = <ThemeScreen />
  else if (path === '/settings/text') screen = <TextSizeScreen />
  else if (path === '/settings/backup') screen = <BackupScreen />
  else if (path === '/settings/history-cleanup') screen = <HistoryCleanupScreen />
  else if (!known) screen = <Navigate to={paths.settings()} replace />

  return (
    <div className="min-h-screen bg-background">
      <ScreenHeader title={TITLES[path] ?? 'SETTINGS'} onBack={back} />
      {screen}
    </div>
  )
}
