import { useState, type ReactNode } from 'react'
import { Camera, Loader2, MessageSquareText, PenLine } from 'lucide-react'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { FoodLogEntry, FoodLogItem, MealType } from '@/lib/nutrition/types'
import { mealLabel, newItemId } from '@/lib/nutrition/types'
import { draftToGroundedItem, entryFromItems } from '@/lib/nutrition/grounding'
import { AuthRequiredError, identifyFoodWithAi, isFoodLogAiConfigured } from '@/lib/amplify/ai-functions'
import { useAuth } from '@/hooks/use-auth'
import { nutrientsForQty } from '@/lib/nutrition/grounding'
import staples from '@/public/data/ifct-staples.json'
import type { Per100gNutrients } from '@/lib/nutrition/types'

const STAPLES = staples as Per100gNutrients[]

type AddFoodSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  meal: MealType
  onSave: (entry: FoodLogEntry) => void
  createEmpty: (meal: MealType, source: FoodLogEntry['source']) => FoodLogEntry
  uploadPhoto?: (file: File, logId: string) => Promise<string | null>
}

async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  let binary = ''
  const bytes = new Uint8Array(buffer)
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export function AddFoodSheet({ open, onOpenChange, meal, onSave, createEmpty, uploadPhoto }: AddFoodSheetProps) {
  const { isAuthenticated } = useAuth()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const runTextAi = async () => {
    if (!text.trim()) return
    if (!isFoodLogAiConfigured()) {
      setError('AI food log is not configured in this environment.')
      return
    }
    if (!isAuthenticated) {
      setError('Sign in to use AI food logging.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const response = await identifyFoodWithAi({ mode: 'text', text })
      const items = response.result.items.map((d) => draftToGroundedItem(d))
      const base = createEmpty(meal, 'text')
      onSave(entryFromItems({ ...base, items, notes: response.result.notes }))
      setText('')
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof AuthRequiredError ? e.message : e instanceof Error ? e.message : 'Failed')
    } finally {
      setBusy(false)
    }
  }

  const runPhoto = async (file: File) => {
    if (!isFoodLogAiConfigured() || !isAuthenticated) {
      setError('Sign in and deploy ai-food-log to use photo logging.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const imageBase64 = await fileToBase64(file)
      const response = await identifyFoodWithAi({
        mode: 'photo',
        imageBase64,
        imageMime: file.type || 'image/jpeg',
      })
      const items = response.result.items.map((d) => draftToGroundedItem(d))
      const base = createEmpty(meal, 'photo')
      const photoPath = uploadPhoto ? await uploadPhoto(file, base.id) : null
      onSave(entryFromItems({ ...base, items, photo_path: photoPath, notes: response.result.notes }))
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Photo log failed')
    } finally {
      setBusy(false)
    }
  }

  const addManualStaple = (stapleId: string) => {
    const staple = STAPLES.find((s) => s.id === stapleId)
    if (!staple) return
    const item: FoodLogItem = {
      id: newItemId(),
      name: staple.name,
      ...nutrientsForQty(staple, 100),
    }
    const base = createEmpty(meal, 'manual')
    onSave(entryFromItems({ ...base, items: [item] }))
    onOpenChange(false)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-3xl max-h-[90vh] overflow-y-auto pb-8">
        <SheetHeader>
          <SheetTitle>Log {mealLabel(meal)}</SheetTitle>
        </SheetHeader>
        <div className="mt-4 space-y-4">
          <Segment
            icon={MessageSquareText}
            title="Describe your meal"
            body={
              <>
                <Textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="2 roti, dal, 150g paneer…"
                  rows={3}
                />
                <Button type="button" className="w-full mt-2" disabled={busy || !text.trim()} onClick={() => void runTextAi()}>
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Parse with AI'}
                </Button>
              </>
            }
          />
          <Segment
            icon={Camera}
            title="Photo"
            body={
              <label className="flex flex-col gap-2">
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="text-sm"
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) void runPhoto(file)
                  }}
                />
                <span className="text-xs text-muted-foreground">Macros grounded on IFCT/USDA staples after Gemini identifies items.</span>
              </label>
            }
          />
          <Segment
            icon={PenLine}
            title="Quick staples"
            body={
              <div className="flex flex-wrap gap-2">
                {STAPLES.slice(0, 6).map((s) => (
                  <Button key={s.id} type="button" size="sm" variant="secondary" onClick={() => addManualStaple(s.id)}>
                    {s.name}
                  </Button>
                ))}
              </div>
            }
          />
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}

function Segment({
  icon: Icon,
  title,
  body,
}: {
  icon: typeof Camera
  title: string
  body: ReactNode
}) {
  return (
    <section className="rounded-2xl border border-border/60 p-3 space-y-2">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Icon className="w-4 h-4 text-neon-orange" />
        {title}
      </div>
      {body}
    </section>
  )
}