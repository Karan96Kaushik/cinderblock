import { useSyncExternalStore } from 'react'
import { Upload, SkipForward } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/use-auth'
import { formatOnboardingScanMetric } from '@/lib/bca/onboarding-hints'
import { friendlySyncMessage } from '@/lib/sync-status'
import {
  BCA_PARSE_SERVER_SNAPSHOT,
  getBcaParseState,
  skipBca,
  startBcaBackgroundParse,
  subscribeBcaStore,
} from '@/lib/onboarding/bca'

type BcaUploadStepProps = {
  onContinue: () => void
  onSkipAll: () => void
}

export function BcaUploadStep({ onContinue, onSkipAll }: BcaUploadStepProps) {
  const { user } = useAuth()
  const state = useSyncExternalStore(
    subscribeBcaStore,
    getBcaParseState,
    () => BCA_PARSE_SERVER_SNAPSHOT,
  )

  const parsing = state.status === 'parsing'
  const ready = state.status === 'ready'
  const metrics = state.metrics

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Body scan (optional)</h2>
        <p className="text-sm text-muted-foreground font-mono mt-1">
          Upload an InBody/Tanita printout. We read weight, skeletal muscle, body fat, and BMI.
        </p>
      </div>

      <label className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border p-8 cursor-pointer hover:border-neon-orange/50 transition-colors">
        <Upload className="h-8 w-8 text-neon-orange" />
        <span className="text-sm font-mono">Tap to upload photo or PDF</span>
        <input
          type="file"
          accept="image/*,application/pdf"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) startBcaBackgroundParse(file, user?.id ?? null)
            e.target.value = ''
          }}
        />
      </label>

      {parsing && (
        <p className="text-sm font-mono text-neon-orange animate-pulse">Reading scan…</p>
      )}
      {state.error && (
        <p className="text-sm font-mono text-destructive" role="alert">
          {state.error}
        </p>
      )}
      {ready && metrics && (
        <div className="rounded-lg border border-border bg-card/50 p-3 text-sm font-mono space-y-1">
          <p className="text-neon-orange">Scan ready</p>
          <p>Weight: {formatOnboardingScanMetric(metrics.weightKg, 'kg')}</p>
          <p>Skeletal muscle mass: {formatOnboardingScanMetric(metrics.smmKg, 'kg')}</p>
          <p>Percent body fat: {formatOnboardingScanMetric(metrics.pbfPct, '%')}</p>
          <p>BMI: {formatOnboardingScanMetric(metrics.bmi, 'bmi')}</p>
          {state.warning ? (
            <p className="text-muted-foreground">
              Scan read. {friendlySyncMessage(state.warning, 'Saving the file to your account did not finish.')}
            </p>
          ) : null}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {state.status !== 'idle' && (
          <Button onClick={onContinue}>
            {parsing ? 'Continue without waiting' : ready ? 'Continue with scan' : 'Continue'}
          </Button>
        )}
        <Button
          variant="outline"
          onClick={() => {
            skipBca()
            onSkipAll()
          }}
        >
          <SkipForward className="h-4 w-4 mr-1" />
          No scan? Skip
        </Button>
      </div>
    </div>
  )
}
