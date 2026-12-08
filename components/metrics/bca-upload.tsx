import { useCallback, useEffect, useRef, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { FileUp, Loader2, ScanLine } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Haptic } from '@/lib/haptics'
import { useAuth } from '@/hooks/use-auth'
import { isBcaParseConfigured } from '@/lib/amplify/ai-functions'
import { isSupabaseConfigured } from '@/utils/supabase'
import { prepareBcaUpload } from '@/lib/bca/image-prep'
import {
  DuplicateBcaUploadError,
  ingestBcaUpload,
  listBodyScans,
  runBcaUploadPipeline,
  type BodyScanRow,
} from '@/lib/supabase/body-scans'
import type { BcaDocument } from '@/lib/bca/schema'
import type { ParseBcaResponse } from '@/lib/amplify/ai-functions'
import type { SanityIssue } from '@/lib/bca/sanity'
import { BcaReviewSheet } from './bca-review-sheet'

type PipelineState =
  | { step: 'idle' }
  | { step: 'preparing' | 'uploading' | 'parsing' }
  | {
      step: 'review'
      document: BcaDocument
      parseResult: ParseBcaResponse
      fileSha256: string
      storagePath: string | null
      lowConfidenceFields: string[]
      sanityIssues: SanityIssue[]
    }

export function BcaUploadPanel() {
  const inputRef = useRef<HTMLInputElement>(null)
  const { user, isAuthenticated, isSupabaseEnabled } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [pipeline, setPipeline] = useState<PipelineState>({ step: 'idle' })
  const [scans, setScans] = useState<BodyScanRow[]>([])
  const [saving, setSaving] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)

  const canUseBca =
    isSupabaseConfigured() && isSupabaseEnabled && isAuthenticated && isBcaParseConfigured()

  const refreshScans = useCallback(async () => {
    if (!user?.id) return
    try {
      const rows = await listBodyScans(user.id)
      setScans(rows.filter((r) => r.source === 'upload'))
    } catch {
      // Table may not exist until migration runs — ignore for local dev.
    }
  }, [user?.id])

  useEffect(() => {
    void refreshScans()
  }, [refreshScans])

  const handlePick = () => {
    Haptic.light()
    inputRef.current?.click()
  }

  const handleFile = async (file: File | undefined) => {
    if (!file || !user?.id) return
    setError(null)
    setPipeline({ step: 'preparing' })

    try {
      const prepared = await prepareBcaUpload(file)
      setPipeline({ step: 'uploading' })
      const { parseResult, fileSha256, storagePath, storageWarning } = await runBcaUploadPipeline(
        prepared,
        user.id,
      )

      setPipeline({ step: 'parsing' })
      if (!parseResult.ok || !('document' in parseResult) || !parseResult.document) {
        const message =
          'error' in parseResult && parseResult.error
            ? parseResult.error
            : 'Could not parse this report'
        throw new Error(storageWarning ? `${message} — ${storageWarning}` : message)
      }

      if (storageWarning) setError(storageWarning)
      setPipeline({
        step: 'review',
        document: parseResult.document,
        parseResult,
        fileSha256,
        storagePath,
        lowConfidenceFields: parseResult.lowConfidenceFields ?? [],
        sanityIssues: parseResult.sanityIssues ?? [],
      })
      setSheetOpen(true)
      Haptic.success()
    } catch (err) {
      if (err instanceof DuplicateBcaUploadError) {
        setError('This file was already uploaded.')
      } else {
        setError(err instanceof Error ? err.message : 'Upload failed')
      }
      setPipeline({ step: 'idle' })
      Haptic.warning()
    }
  }

  const handleConfirm = async (document: BcaDocument) => {
    if (pipeline.step !== 'review' || !user?.id) return
    setSaving(true)
    try {
      await ingestBcaUpload({
        userId: user.id,
        storagePath: pipeline.storagePath,
        fileSha256: pipeline.fileSha256,
        parseResult: {
          ok: true,
          storagePath: pipeline.storagePath,
          fileSha256: pipeline.fileSha256,
          document,
          needsReview:
            pipeline.parseResult.ok && 'needsReview' in pipeline.parseResult
              ? pipeline.parseResult.needsReview
              : false,
          lowConfidenceFields: pipeline.lowConfidenceFields,
          sanityIssues: pipeline.sanityIssues,
        },
        reviewedDocument: document,
        markReviewed: true,
      })
      setSheetOpen(false)
      setPipeline({ step: 'idle' })
      await refreshScans()
      Haptic.success()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed')
      Haptic.warning()
    } finally {
      setSaving(false)
    }
  }

  const busy =
    pipeline.step === 'preparing' || pipeline.step === 'uploading' || pipeline.step === 'parsing'

  return (
    <section className="py-4">
      <div className="flex items-center gap-3 mb-4">
        <div className="h-px flex-1 bg-border/80" />
        <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-neon-orange shrink-0">
          BCA upload
        </h2>
        <div className="h-px flex-1 bg-border/80" />
      </div>

      <BcaUploadCard
        canUse={canUseBca}
        busy={busy}
        step={pipeline.step}
        error={error}
        onPick={handlePick}
      />

      <input
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />

      {scans.length > 0 && (
        <BcaScanList scans={scans} />
      )}

      <BcaReviewSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        document={pipeline.step === 'review' ? pipeline.document : null}
        lowConfidenceFields={pipeline.step === 'review' ? pipeline.lowConfidenceFields : []}
        sanityIssues={pipeline.step === 'review' ? pipeline.sanityIssues : []}
        saving={saving}
        onConfirm={handleConfirm}
        onCancel={() => {
          setSheetOpen(false)
          setPipeline({ step: 'idle' })
        }}
      />
    </section>
  )
}

function BcaUploadCard({
  canUse,
  busy,
  step,
  error,
  onPick,
}: {
  canUse: boolean
  busy: boolean
  step: PipelineState['step']
  error: string | null
  onPick: () => void
}) {
  return (
    <div className="bg-card border border-border/80 rounded-xl p-5 shadow-sm">
      <p className="font-mono text-sm text-text-secondary leading-relaxed mb-4">
        Upload a photo or PDF from an InBody, Tanita, or similar body-composition analyzer. We
        store the file privately, parse it with Gemini, and let you fix fields before saving.
      </p>

      {!canUse && (
        <p className="font-mono text-xs text-neon-orange mb-3">
          Sign in, apply migration 006, run Amplify sandbox (aiParseBcaUrl), then try again.
        </p>
      )}

      {error && (
        <p className="font-mono text-sm text-neon-red mb-3" role="alert">
          {error}
        </p>
      )}

      <button
        type="button"
        disabled={!canUse || busy}
        onClick={onPick}
        data-haptic="light"
        className={cn(
          'w-full min-h-[52px] rounded-lg font-mono text-sm font-bold tracking-widest uppercase flex items-center justify-center gap-2',
          canUse && !busy
            ? 'bg-neon-orange text-primary-foreground neon-border-orange'
            : 'bg-muted text-muted-foreground cursor-not-allowed',
        )}
      >
        {busy ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            {step === 'preparing' && 'Preparing…'}
            {step === 'uploading' && 'Uploading…'}
            {step === 'parsing' && 'Reading report…'}
          </>
        ) : (
          <>
            <FileUp className="w-4 h-4" />
            Upload BCA report
          </>
        )}
      </button>
    </div>
  )
}

function BcaScanList({ scans }: { scans: BodyScanRow[] }) {
  return (
    <div className="mt-4 space-y-2">
      <p className="font-mono text-xs uppercase tracking-wider text-text-secondary">Recent scans</p>
      {scans.slice(0, 5).map((scan) => (
        <div
          key={scan.id}
          className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-background/60 px-3 py-2"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ScanLine className="w-4 h-4 text-neon-orange shrink-0" />
            <div className="min-w-0">
              <p className="font-sans text-sm font-medium truncate">
                {scan.weight_kg != null ? `${scan.weight_kg} kg` : 'Scan'}
                {scan.pbf_pct != null ? ` · ${scan.pbf_pct}% fat` : ''}
              </p>
              <p className="font-mono text-xs text-text-secondary">
                {format(parseISO(scan.scanned_at.slice(0, 10) + 'T12:00:00'), 'MMM d, yyyy')}
                {scan.device_brand ? ` · ${scan.device_brand}` : ''}
              </p>
            </div>
          </div>
          {scan.needs_review && (
            <span className="font-mono text-[10px] uppercase text-neon-orange">Review</span>
          )}
        </div>
      ))}
    </div>
  )
}