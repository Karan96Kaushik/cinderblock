import { useEffect, useSyncExternalStore } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/hooks/use-auth'
import { SettingsProvider } from '@/hooks/use-settings'
import { HapticInit } from '@/components/haptic-init'
import { SoundInit } from '@/components/sound-init'
import { SupabaseCloudBridge } from '@/components/supabase-cloud-bridge'
import { HomePage } from '@/components/home-page'
import { BottomDock } from '@/components/bottom-dock'
import { GymTracker } from '@/components/gym/gym-tracker'
import { MetricsTracker } from '@/components/metrics/metrics-tracker'
import { NutritionTracker } from '@/components/nutrition/nutrition-tracker'
import { RunningTracker } from '@/components/running/running-tracker'
import { SettingsPage } from '@/components/settings/settings-page'
import { HistoryPage } from '@/components/history/history-page'
import { ProgramEditorPage } from '@/components/program-editor/program-editor-page'
import { AiChatPage } from '@/components/gym/ai-chat/ai-chat-page'
import { LoginScreen, hasSkippedLogin } from '@/components/auth/login-screen'
import { paths, type AiChatModeParam } from '@/lib/routes'
import { OnboardingPage } from '@/components/onboarding/onboarding-page'
import { onboardingRouteState, shouldRedirectToOnboarding } from '@/lib/onboarding/gate'
import { Spinner } from '@/components/ui/spinner'
import {
  getOnboardingServerSignal,
  resolveOnboardingServerSignal,
  subscribeOnboardingServerSignal,
} from '@/lib/onboarding/server-status'
import { isOnboardingComplete } from '@/lib/onboarding/storage'


function useOnboardingServerSignal(userId: string | null) {
  const { isLoading } = useAuth()
  const server = useSyncExternalStore(
    subscribeOnboardingServerSignal,
    () => (userId ? getOnboardingServerSignal(userId) : 'pending'),
    () => 'pending' as const,
  )

  useEffect(() => {
    if (isLoading || !userId) return
    if (getOnboardingServerSignal(userId) !== 'pending') return
    void resolveOnboardingServerSignal(userId)
  }, [isLoading, userId])

  return server
}

function OnboardingRedirect() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, isAuthenticated } = useAuth()
  const userId = user?.id ?? null
  const server = useOnboardingServerSignal(userId)

  // Act as soon as the account and its plan lookup are known. Waiting for the whole
  // first sync left new accounts looking at Home for a few seconds before setup.
  useEffect(() => {
    if (!userId) return
    const localComplete = isOnboardingComplete(userId)
    if (
      !shouldRedirectToOnboarding({
        isAuthenticated,
        pathname: location.pathname,
        localComplete,
        server,
      })
    ) {
      return
    }
    navigate(paths.onboarding(), { replace: true })
  }, [isAuthenticated, location.pathname, navigate, server, userId])

  return null
}

function OnboardingRoute() {
  const navigate = useNavigate()
  const { user, isAuthenticated, isLoading } = useAuth()
  const userId = user?.id ?? null
  const server = useOnboardingServerSignal(userId)
  const state = onboardingRouteState({
    isLoading,
    isAuthenticated,
    localComplete: isOnboardingComplete(userId),
    server,
  })

  if (state === 'leave') return <Navigate to={paths.home()} replace />
  if (state === 'wait') {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Spinner className="size-6 text-muted-foreground" />
      </div>
    )
  }
  return <OnboardingPage onDone={() => navigate(paths.home())} />
}

function OptionalLoginRedirect() {
  const navigate = useNavigate()
  const location = useLocation()
  const { isAuthenticated, isSupabaseEnabled, isLoading } = useAuth()

  useEffect(() => {
    if (isLoading) return
    if (!isSupabaseEnabled || isAuthenticated || hasSkippedLogin()) return
    if (location.pathname === paths.login()) return
    navigate(paths.login(), { replace: true })
  }, [isAuthenticated, isSupabaseEnabled, isLoading, navigate, location.pathname])

  return null
}

function AiChatRoute() {
  const navigate = useNavigate()
  const location = useLocation()
  // Opened from a workout: Back returns there instead of home, so the session continues.
  const openedFromScreen = Boolean((location.state as { coach?: unknown } | null)?.coach)
  // All AI capabilities (create, edit, discuss) now live under one "Discuss with AI" flow,
  // so any legacy /ai-chat/:mode deep link resolves to the same experience.
  const mode: AiChatModeParam = 'discuss'

  return (
    <AiChatPage
      mode={mode}
      onBack={() => (openedFromScreen ? navigate(-1) : navigate(paths.home()))}
      onRequestLogin={() => navigate(paths.login())}
    />
  )
}

function AppRoutes() {
  const navigate = useNavigate()

  return (
    <>
      <OnboardingRedirect />
      <OptionalLoginRedirect />
      <Routes>
        <Route path="/onboarding" element={<OnboardingRoute />} />
        <Route path="/login" element={<LoginScreen />} />
        <Route
          path="/"
          element={
            <HomePage
              onStartTraining={() => navigate(paths.gym())}
              onExploreWorkout={(workoutKey) =>
                navigate(
                  workoutKey
                    ? paths.gym({ view: 'explore', exploreWorkoutKey: workoutKey })
                    : paths.gym({ view: 'explore' }),
                )
              }
              onContinueWorkout={(date) => navigate(paths.gym({ date, view: 'workout' }))}
              onStartRunning={() => navigate(paths.running())}
              onContinueRun={() => navigate(paths.running('session'))}
              onOpenMetrics={() => navigate(paths.metrics())}
              onOpenSettings={() => navigate(paths.settings())}
              onOpenAiChat={() => navigate(paths.aiChat('discuss'))}
            />
          }
        />
        <Route path="/gym/*" element={<GymTracker onBack={() => navigate(paths.home())} />} />
        <Route path="/running/*" element={<RunningTracker onBack={() => navigate(paths.home())} />} />
        <Route path="/metrics" element={<MetricsTracker onBack={() => navigate(paths.home())} />} />
        <Route path="/nutrition" element={<NutritionTracker onBack={() => navigate(paths.home())} />} />
        <Route path="/settings/*" element={<SettingsPage onBack={() => navigate(paths.home())} />} />
        <Route path="/history" element={<HistoryPage onBack={() => navigate(paths.home())} />} />
        <Route path="/program-editor" element={<ProgramEditorPage onBack={() => navigate(paths.home())} />} />
        <Route path="/ai-chat/:mode" element={<AiChatRoute />} />
        <Route path="*" element={<Navigate to={paths.home()} replace />} />
      </Routes>
      <BottomDock />
    </>
  )
}

export default function App() {
  return (
    <HapticInit>
      <SettingsProvider>
        <SoundInit>
          <AuthProvider>
            <SupabaseCloudBridge />
            <AppRoutes />
          </AuthProvider>
        </SoundInit>
      </SettingsProvider>
    </HapticInit>
  )
}
