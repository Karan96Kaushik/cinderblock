import { useSettingsDebug } from '@/components/settings/debug'
import { AccountSection } from '@/components/settings/sections/account-section'
import { AppearanceSection } from '@/components/settings/sections/appearance-section'
import { DataSection } from '@/components/settings/sections/data-section'
import { DeveloperSection } from '@/components/settings/sections/developer-section'
import { WorkoutSection } from '@/components/settings/sections/workout-section'

export function SettingsHome() {
  const debug = useSettingsDebug()

  return (
    <div className="max-w-2xl mx-auto px-4 pt-2 pb-20 space-y-2">
      <AccountSection />
      <WorkoutSection />
      <AppearanceSection />
      <DataSection />
      {debug && <DeveloperSection />}
    </div>
  )
}
