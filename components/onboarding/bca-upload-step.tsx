import { useSyncExternalStore } from 'react'
import { Upload, SkipForward } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
  const state = useSyncExternalStore(
    subscribeBcaStore,
    getBcaParseState,
    () => BCA_PARSE_SERVER_SNAPSHOT,
  )

  const parsing = state.status === 'parsing'
  const ready = state.status === 'ready'

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Body scan (optional)</h2>
        <p className="text-sm text-muted-foreground font-mono mt-1">
          Upload an InBody/Tanita printout. We parse in the background while you answer questions.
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
            if (file) startBcaBackgroundParse(file)
          }}
        />
      </label>

      {parsing && (
        <p className="text-sm font-mono text-neon-orange animate-pulse">Parsing scan in background…</p>
      )}
      {ready && state.hints && (
        <div className="rounded-lg border border-border bg-card/50 p-3 text-sm font-mono space-y-1">
          <p className="text-neon-orange">Scan ready — age/sex questions may be skipped.</p>
          {state.hints.pbfPct != null && <p>PBF: {state.hints.pbfPct}%</p>}
          {state.hints.weakSegments?.length ? (
            <p>Focus limbs: {state.hints.weakSegments.join(', ')}</p>
          ) : null}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button onClick={onContinue} disabled={parsing}>
          {ready ? 'Continue with scan' : 'Continue without waiting'}
        </Button>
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