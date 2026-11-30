import { Minus, Plus, Trash2 } from 'lucide-react'
import type { FoodLogEntry, FoodLogItem } from '@/lib/nutrition/types'
import { entryFromItems, recomputeItemMacros } from '@/lib/nutrition/grounding'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

type FoodLogCardProps = {
  entry: FoodLogEntry
  onChange: (entry: FoodLogEntry) => void
  onDelete?: () => void
}

function confidenceDot(confidence?: number) {
  if (confidence == null) return 'bg-muted-foreground/40'
  if (confidence >= 0.8) return 'bg-emerald-500'
  if (confidence >= 0.5) return 'bg-amber-500'
  return 'bg-rose-500'
}

export function FoodLogCard({ entry, onChange, onDelete }: FoodLogCardProps) {
  const updateItem = (itemId: string, patch: Partial<FoodLogItem>) => {
    const items = entry.items.map((item) => (item.id === itemId ? { ...item, ...patch } : item))
    onChange(entryFromItems({ ...entry, items }))
  }

  const adjustQty = (item: FoodLogItem, delta: number) => {
    const nextG = Math.max(5, Math.round(item.qty_g + delta))
    updateItem(item.id, recomputeItemMacros(item, nextG))
  }

  const removeItem = (itemId: string) => {
    const items = entry.items.filter((i) => i.id !== itemId)
    onChange(entryFromItems({ ...entry, items }))
  }

  return (
    <div className="rounded-2xl border border-border/70 bg-card/90 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-mono uppercase tracking-widest text-muted-foreground">{entry.source}</p>
        {onDelete ? (
          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={onDelete}>
            <Trash2 className="w-4 h-4" />
          </Button>
        ) : null}
      </div>
      {entry.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No items</p>
      ) : (
        <ul className="space-y-2">
          {entry.items.map((item) => (
            <li key={item.id} className="flex gap-2 items-start">
              <span className={cn('mt-2 h-2 w-2 rounded-full shrink-0', confidenceDot(item.confidence))} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{item.name}</p>
                <p className="text-xs text-muted-foreground">
                  {Math.round(item.kcal)} kcal · P {item.protein_g}g
                </p>
                <div className="flex items-center gap-2 mt-1">
                  <Button type="button" size="icon" variant="outline" className="h-7 w-7" onClick={() => adjustQty(item, -10)}>
                    <Minus className="w-3 h-3" />
                  </Button>
                  <span className="text-xs font-mono w-12 text-center">{item.qty_g}g</span>
                  <Button type="button" size="icon" variant="outline" className="h-7 w-7" onClick={() => adjustQty(item, 10)}>
                    <Plus className="w-3 h-3" />
                  </Button>
                  <Button type="button" size="icon" variant="ghost" className="h-7 w-7 ml-auto" onClick={() => removeItem(item.id)}>
                    <Trash2 className="w-3 h-3" />
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-right text-muted-foreground pt-1 border-t border-border/50">
        {Math.round(entry.total_kcal)} kcal · P {Math.round(entry.total_protein_g)}g · C {Math.round(entry.total_carbs_g)}g · F{' '}
        {Math.round(entry.total_fat_g)}g
      </p>
    </div>
  )
}