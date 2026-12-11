import { useMemo, useState, type ReactNode } from 'react'
import { format, parseISO } from 'date-fns'
import { ChevronLeft, Plus, RefreshCw, ScanBarcode, Target } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useNutrition } from '@/hooks/use-nutrition'
import type { MealType } from '@/lib/nutrition/types'
import { mealLabel } from '@/lib/nutrition/types'
import { entryFromItems } from '@/lib/nutrition/grounding'
import { DailyRings } from '@/components/nutrition/daily-rings'
import { FoodLogCard } from '@/components/nutrition/food-log-card'
import { AddFoodSheet } from '@/components/nutrition/add-food-sheet'
import { BarcodeScannerSheet } from '@/components/nutrition/barcode-scanner-sheet'

interface NutritionTrackerProps {
  onBack: () => void
}

const MEALS: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack']

export function NutritionTracker({ onBack }: NutritionTrackerProps) {
  const {
    selectedDay,
    logsByMeal,
    targets,
    totals,
    loading,
    saveLog,
    patchLog,
    removeLog,
    refreshTargets,
    uploadMealPhoto,
    createEmptyLog,
  } = useNutrition()

  const [addMeal, setAddMeal] = useState<MealType | null>(null)
  const [barcodeMeal, setBarcodeMeal] = useState<MealType | null>(null)

  const dayLabel = useMemo(() => {
    try {
      return format(parseISO(`${selectedDay}T12:00:00`), 'EEE, d MMM')
    } catch {
      return selectedDay
    }
  }, [selectedDay])

  return (
    <div className="min-h-dvh bg-background pb-28">
      <div className="sticky top-0 z-50 bg-background/95 border-b border-border backdrop-blur-sm">
        <div className="max-w-2xl mx-auto grid grid-cols-[1fr_auto_1fr] items-center px-4 py-3">
          <button
            type="button"
            onClick={onBack}
            data-haptic="light"
            aria-label="Back"
            className="justify-self-start flex items-center text-text-secondary hover:text-neon-orange transition-colors min-h-[44px] px-1"
          >
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
          </button>
          <span className="font-sans text-xs font-bold tracking-widest text-neon-orange neon-text-orange">NUTRITION</span>
          <span className="font-mono text-xs text-text-secondary w-[100px] text-right">{dayLabel}</span>
        </div>
      </div>
      <main className="max-w-lg mx-auto px-4 pt-4 space-y-6">
        <TargetsMeta dayLabel={dayLabel} loading={loading} targets={targets} onRefreshTargets={() => void refreshTargets()} />

        <DailyRings totals={totals} targets={targets} />

        {MEALS.map((meal) => (
          <section key={meal} className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-neon-orange">{mealLabel(meal)}</h2>
              <div className="flex gap-1">
                <Button type="button" size="sm" variant="ghost" onClick={() => setBarcodeMeal(meal)}>
                  <ScanBarcode className="w-4 h-4" />
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => setAddMeal(meal)}>
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
            </div>
            {logsByMeal[meal].length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing logged yet.</p>
            ) : (
              <LogList>
                {logsByMeal[meal].map((entry) => (
                  <FoodLogCard
                    key={entry.id}
                    entry={entry}
                    onChange={(next) => void patchLog(next)}
                    onDelete={() => void removeLog(entry.id)}
                  />
                ))}
              </LogList>
            )}
          </section>
        ))}
      </main>

      {addMeal ? (
        <AddFoodSheet
          open={Boolean(addMeal)}
          onOpenChange={(open) => !open && setAddMeal(null)}
          meal={addMeal}
          onSave={(entry) => void saveLog(entry)}
          createEmpty={createEmptyLog}
          uploadPhoto={uploadMealPhoto}
        />
      ) : null}

      {barcodeMeal ? (
        <BarcodeScannerSheet
          open={Boolean(barcodeMeal)}
          onOpenChange={(open) => !open && setBarcodeMeal(null)}
          onFound={(item) => {
            const base = createEmptyLog(barcodeMeal, 'barcode')
            void saveLog(entryFromItems({ ...base, items: [item] }))
            setBarcodeMeal(null)
          }}
        />
      ) : null}
    </div>
  )
}

function TargetsMeta({
  dayLabel,
  loading,
  targets,
  onRefreshTargets,
}: {
  dayLabel: string
  loading: boolean
  targets: import('@/lib/nutrition/types').NutritionTargets | null
  onRefreshTargets: () => void
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <p className="text-sm text-muted-foreground">{dayLabel}</p>
      <div className="flex items-center gap-2 flex-wrap justify-end">
        {targets?.notes ? (
          <span className="text-xs text-muted-foreground flex items-center gap-1 max-w-[55%]">
            <Target className="w-3 h-3 shrink-0" />
            {targets.notes}
          </span>
        ) : null}
        <Button type="button" size="sm" variant="outline" disabled={loading} onClick={onRefreshTargets}>
          <RefreshCw className="w-3 h-3 mr-1" /> Targets from scan
        </Button>
      </div>
    </div>
  )
}

function LogList({ children }: { children: ReactNode }) {
  return <div className="space-y-2">{children}</div>
}