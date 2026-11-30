import type { NutritionTargets } from '@/lib/nutrition/types'
import { cn } from '@/lib/utils'

type DailyRingsProps = {
  totals: { kcal: number; protein: number; carbs: number; fat: number }
  targets: NutritionTargets | null
}

function Ring({ pct, label, value, sub, accent }: { pct: number; label: string; value: string; sub: string; accent: string }) {
  const clamped = Math.min(100, Math.max(0, pct))
  const stroke = 2 * Math.PI * 36
  const offset = stroke * (1 - clamped / 100)
  return (
    <div className="flex flex-col items-center gap-1">
      <svg width="88" height="88" viewBox="0 0 88 88" className="-rotate-90">
        <circle cx="44" cy="44" r="36" fill="none" stroke="currentColor" className="text-border/60" strokeWidth="8" />
        <circle
          cx="44"
          cy="44"
          r="36"
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          className={accent}
          stroke="currentColor"
          strokeDasharray={stroke}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="-mt-[72px] mb-6 text-center">
        <p className="text-lg font-bold leading-none">{value}</p>
        <p className="text-[10px] text-muted-foreground">{sub}</p>
      </div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
    </div>
  )
}

export function DailyRings({ totals, targets }: DailyRingsProps) {
  const kcalTarget = targets?.kcal_target ?? 2200
  const proteinTarget = targets?.protein_g_target ?? 130
  const carbsTarget = targets?.carbs_g_target ?? 200
  const fatTarget = targets?.fat_g_target ?? 70

  return (
    <div className={cn('grid grid-cols-2 gap-4 sm:grid-cols-4 justify-items-center py-2')}>
      <Ring
        pct={(totals.kcal / kcalTarget) * 100}
        label="Calories"
        value={String(Math.round(totals.kcal))}
        sub={`/ ${Math.round(kcalTarget)}`}
        accent="text-neon-orange"
      />
      <Ring
        pct={(totals.protein / proteinTarget) * 100}
        label="Protein"
        value={`${Math.round(totals.protein)}g`}
        sub={`/ ${Math.round(proteinTarget)}g`}
        accent="text-emerald-400"
      />
      <Ring
        pct={(totals.carbs / carbsTarget) * 100}
        label="Carbs"
        value={`${Math.round(totals.carbs)}g`}
        sub={`/ ${Math.round(carbsTarget)}g`}
        accent="text-sky-400"
      />
      <Ring
        pct={(totals.fat / fatTarget) * 100}
        label="Fat"
        value={`${Math.round(totals.fat)}g`}
        sub={`/ ${Math.round(fatTarget)}g`}
        accent="text-violet-400"
      />
    </div>
  )
}