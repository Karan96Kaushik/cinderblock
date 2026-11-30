import { useEffect, useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import type { BcaDocument } from '@/lib/bca/schema'
import type { SanityIssue } from '@/lib/bca/sanity'

type EditableField = {
  path: string
  label: string
  value: string
  highlight: boolean
}

function collectFields(
  doc: BcaDocument,
  lowConfidenceFields: string[],
): EditableField[] {
  const highlight = new Set(lowConfidenceFields)
  return [
    {
      path: 'scannedAt',
      label: 'Scan time',
      value: doc.scannedAt,
      highlight: highlight.has('scannedAt'),
    },
    {
      path: 'composition.weightKg',
      label: 'Weight (kg)',
      value: doc.composition.weightKg.value?.toString() ?? '',
      highlight: highlight.has('composition.weightKg'),
    },
    {
      path: 'composition.skeletalMuscleMassKg',
      label: 'SMM (kg)',
      value: doc.composition.skeletalMuscleMassKg.value?.toString() ?? '',
      highlight: highlight.has('composition.skeletalMuscleMassKg'),
    },
    {
      path: 'composition.bodyFatMassKg',
      label: 'Body fat mass (kg)',
      value: doc.composition.bodyFatMassKg.value?.toString() ?? '',
      highlight: highlight.has('composition.bodyFatMassKg'),
    },
    {
      path: 'obesity.pbfPct',
      label: 'PBF (%)',
      value: doc.obesity.pbfPct?.toString() ?? '',
      highlight: highlight.has('obesity.pbfPct'),
    },
    {
      path: 'obesity.bmi',
      label: 'BMI',
      value: doc.obesity.bmi?.toString() ?? '',
      highlight: highlight.has('obesity.bmi'),
    },
    {
      path: 'obesity.visceralFatLevel',
      label: 'Visceral fat level',
      value: doc.obesity.visceralFatLevel?.toString() ?? '',
      highlight: highlight.has('obesity.visceralFatLevel'),
    },
    {
      path: 'score',
      label: 'InBody score',
      value: doc.score?.toString() ?? '',
      highlight: highlight.has('score'),
    },
  ]
}

function applyField(doc: BcaDocument, path: string, raw: string): BcaDocument {
  const next = structuredClone(doc)
  const trimmed = raw.trim()
  const asNum = trimmed === '' ? null : Number(trimmed)

  switch (path) {
    case 'scannedAt':
      next.scannedAt = trimmed || next.scannedAt
      break
    case 'composition.weightKg':
      next.composition.weightKg.value = Number.isFinite(asNum) ? asNum : null
      break
    case 'composition.skeletalMuscleMassKg':
      next.composition.skeletalMuscleMassKg.value = Number.isFinite(asNum) ? asNum : null
      break
    case 'composition.bodyFatMassKg':
      next.composition.bodyFatMassKg.value = Number.isFinite(asNum) ? asNum : null
      break
    case 'obesity.pbfPct':
      next.obesity.pbfPct = Number.isFinite(asNum) ? asNum : null
      break
    case 'obesity.bmi':
      next.obesity.bmi = Number.isFinite(asNum) ? asNum : null
      break
    case 'obesity.visceralFatLevel':
      next.obesity.visceralFatLevel = Number.isFinite(asNum) ? asNum : null
      break
    case 'score':
      next.score = Number.isFinite(asNum) ? asNum : null
      break
    default:
      break
  }
  return next
}

export type BcaReviewSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  document: BcaDocument | null
  lowConfidenceFields: string[]
  sanityIssues: SanityIssue[]
  saving?: boolean
  onConfirm: (document: BcaDocument) => void
  onCancel: () => void
}

export function BcaReviewSheet({
  open,
  onOpenChange,
  document,
  lowConfidenceFields,
  sanityIssues,
  saving,
  onConfirm,
  onCancel,
}: BcaReviewSheetProps) {
  const [draft, setDraft] = useState<BcaDocument | null>(document)

  const fields = useMemo(
    () => (draft ? collectFields(draft, lowConfidenceFields) : []),
    [draft, lowConfidenceFields],
  )

  useEffect(() => {
    if (open && document) setDraft(document)
  }, [open, document])

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[90vh] overflow-y-auto rounded-t-2xl">
        <SheetHeader>
          <SheetTitle className="font-sans text-lg">Here&apos;s what I read</SheetTitle>
          <p className="font-mono text-xs text-text-secondary">
            Tap a highlighted field to fix extraction errors before saving.
          </p>
        </SheetHeader>

        {draft && (
          <div className="mt-4 space-y-4 pb-24">
            <p className="font-mono text-sm text-foreground">
              {format(parseISO(draft.scannedAt.slice(0, 10) + 'T12:00:00'), 'MMM d, yyyy')}
              {draft.device.brand ? ` · ${draft.device.brand} ${draft.device.model ?? ''}` : ''}
            </p>

            {sanityIssues.length > 0 && (
              <ul className="text-xs font-mono text-neon-orange space-y-1 bg-neon-orange/5 border border-neon-orange/20 rounded-lg p-3">
                {sanityIssues.map((issue) => (
                  <li key={issue.field}>{issue.message}</li>
                ))}
              </ul>
            )}

            <div className="space-y-3">
              {fields.map((field) => (
                <label key={field.path} className="block">
                  <span className="font-mono text-xs uppercase tracking-wider text-text-secondary">
                    {field.label}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={field.value}
                    onChange={(e) => {
                      setDraft((prev) => (prev ? applyField(prev, field.path, e.target.value) : prev))
                    }}
                    className={cn(
                      'mt-1 w-full h-11 rounded-lg border px-3 font-mono text-base',
                      field.highlight
                        ? 'border-neon-orange/60 bg-neon-orange/5 ring-1 ring-neon-orange/30'
                        : 'border-border bg-background',
                    )}
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="fixed bottom-0 left-0 right-0 p-4 bg-background/95 border-t border-border flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 min-h-[48px] rounded-lg border border-border font-mono text-sm"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!draft || saving}
            onClick={() => draft && onConfirm(draft)}
            className="flex-1 min-h-[48px] rounded-lg bg-neon-orange text-primary-foreground font-mono text-sm font-bold disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save scan'}
          </button>
        </div>
      </SheetContent>
    </Sheet>
  )
}