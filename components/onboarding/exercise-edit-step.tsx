import { useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, Repeat, Trash2, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import type { ProgramDocument, ProgramExercise } from '@/lib/program-json'
import {
  catalogueToProgramExercise,
  customExercise,
  occurrences,
  removalEmptiesWorkout,
  replacementOptions,
  type EquipmentFilter,
  type ExerciseEdit,
} from '@/lib/onboarding'
import { cn } from '@/lib/utils'
import { Haptic } from '@/lib/haptics'
import { ExerciseThumb } from '@/components/exercise-thumb'

type ExerciseEditStepProps = {
  /** The plan with the athlete's edits already applied. */
  plan: ProgramDocument
  edits: ExerciseEdit[]
  /** True while the coach is still revising: edits wait so they are not overwritten. */
  busy: boolean
  onEdits: (next: ExerciseEdit[], headline: string) => void
  onBack: () => void
  onContinue: () => void
}

const FILTERS: Array<{ id: EquipmentFilter; label: string }> = [
  { id: 'all', label: 'Any' },
  { id: 'dumbbell', label: 'Dumbbells' },
  { id: 'machine', label: 'Machines & cables' },
  { id: 'barbell', label: 'Barbell' },
  { id: 'bodyweight', label: 'Bodyweight' },
]

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Lets the athlete drop or swap exercises they dislike or cannot do before the head coach review. */
export function ExerciseEditStep({ plan, edits, busy, onEdits, onBack, onContinue }: ExerciseEditStepProps) {
  const [target, setTarget] = useState<ProgramExercise | null>(null)
  const [filter, setFilter] = useState<EquipmentFilter>('all')
  const [custom, setCustom] = useState('')
  // Keep the last target so the sheet's title does not blank out while it closes.
  const lastTarget = useRef<ProgramExercise | null>(null)
  if (target) lastTarget.current = target
  const shown = target ?? lastTarget.current

  const workouts = Object.entries(plan.workouts)
  const removed = edits.filter((e): e is Extract<ExerciseEdit, { kind: 'remove' }> => e.kind === 'remove')
  const replaced = edits.filter((e): e is Extract<ExerciseEdit, { kind: 'replace' }> => e.kind === 'replace')

  const options = useMemo(
    () => (target ? replacementOptions(plan, target, edits, filter) : []),
    [plan, target, edits, filter],
  )

  const remove = (exercise: ProgramExercise) => {
    if (busy || removalEmptiesWorkout(plan, exercise.name)) return
    Haptic.selection()
    // Removing a replacement removes the original too, so it does not reappear.
    const chained = replaced.find((e) => sameName(e.to.name, exercise.name))
    onEdits(
      [...edits.filter((e) => e !== chained), { kind: 'remove', name: chained?.from ?? exercise.name }],
      `Removed ${exercise.name}`,
    )
  }

  const replace = (current: ProgramExercise, next: ProgramExercise) => {
    Haptic.selection()
    // Replacing something that was itself a replacement: point the original at the new choice.
    const chained = replaced.find((e) => sameName(e.to.name, current.name))
    const rest = edits.filter((e) => e !== chained)
    onEdits(
      [...rest, { kind: 'replace', from: chained?.from ?? current.name, to: next }],
      `Swapped ${current.name} for ${next.name}`,
    )
    setTarget(null)
    setCustom('')
    setFilter('all')
  }

  const undo = (edit: ExerciseEdit) => {
    Haptic.selection()
    onEdits(edits.filter((e) => e !== edit), 'Restored an exercise')
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground">Optional</p>
        <h2 className="text-xl font-semibold">Anything you don&apos;t like or can&apos;t do?</h2>
        <p className="text-sm text-muted-foreground">
          Replace or remove exercises you dislike or don&apos;t have the kit for. A change applies to every day the
          exercise appears, and the head coach keeps it in mind when reviewing.
        </p>
      </div>

      {busy ? (
        <p className="rounded-md border border-border bg-card/60 px-3 py-2 text-xs font-mono text-muted-foreground">
          The coach is still finishing your last answer. Editing unlocks in a moment.
        </p>
      ) : null}

      <div className="space-y-5">
        {workouts.map(([workoutKey, workout]) => (
          <section key={workoutKey} className="space-y-2" aria-label={`Edit ${workout.name}`}>
            <h3 className="text-base font-semibold">{workout.name}</h3>
            <ul className="space-y-2">
              {workout.exercises.map((exercise, index) => {
                const isCustom = replaced.some((e) => sameName(e.to.name, exercise.name))
                const blocked = removalEmptiesWorkout(plan, exercise.name)
                const days = occurrences(plan, exercise.name)
                return (
                  <li
                    key={`${workoutKey}-${index}-${exercise.name}`}
                    className={cn(
                      'flex items-center gap-3 rounded-lg border bg-card/60 p-3',
                      isCustom ? 'border-neon-orange/60' : 'border-border',
                    )}
                  >
                    <ExerciseThumb name={exercise.name} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10px] uppercase tracking-wider text-muted-foreground font-mono">
                        {exercise.muscles.slice(0, 2).join(' · ') || 'Exercise'}
                        {days > 1 ? ` · ${days} days` : ''}
                      </p>
                      <p className="truncate text-sm font-semibold">{exercise.name}</p>
                      <p className="text-xs text-muted-foreground font-mono">
                        {exercise.sets} × {exercise.reps ?? exercise.duration ?? '—'}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      aria-label={`Replace ${exercise.name}`}
                      onClick={() => setTarget(exercise)}
                    >
                      <Repeat className="mr-1 h-3.5 w-3.5" /> Replace
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy || blocked}
                      title={blocked ? 'A workout needs at least one exercise' : undefined}
                      aria-label={`Remove ${exercise.name}`}
                      onClick={() => remove(exercise)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>

      {edits.length ? (
        <section className="space-y-2 rounded-lg border border-border p-3" aria-label="Your changes">
          <h3 className="text-sm font-semibold">Your changes</h3>
          <ul className="space-y-1.5">
            {replaced.map((edit) => (
              <li key={`r-${edit.from}`} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">
                  <span className="text-muted-foreground line-through">{edit.from}</span> → {edit.to.name}
                </span>
                <Button type="button" size="sm" variant="ghost" onClick={() => undo(edit)} disabled={busy}>
                  <Undo2 className="mr-1 h-3.5 w-3.5" /> Undo
                </Button>
              </li>
            ))}
            {removed.map((edit) => (
              <li key={`x-${edit.name}`} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">
                  <span className="text-muted-foreground">Removed</span> {edit.name}
                </span>
                <Button type="button" size="sm" variant="ghost" onClick={() => undo(edit)} disabled={busy}>
                  <Undo2 className="mr-1 h-3.5 w-3.5" /> Undo
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex gap-2">
        <Button variant="outline" onClick={onBack}>
          <ArrowLeft className="mr-1 h-4 w-4" /> Back
        </Button>
        <Button onClick={onContinue} disabled={busy}>
          {edits.length ? 'Looks good — review my plan' : 'Skip — review my plan'}
        </Button>
      </div>

      <Sheet open={target !== null} onOpenChange={(open) => !open && setTarget(null)}>
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Replace {shown?.name}</SheetTitle>
            <SheetDescription>Pick something that trains the same muscles, or type your own.</SheetDescription>
          </SheetHeader>
          <div className="space-y-4 px-4 pb-6">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Equipment filter">
              {FILTERS.map((f) => (
                <Button
                  key={f.id}
                  type="button"
                  size="sm"
                  variant={filter === f.id ? 'default' : 'outline'}
                  onClick={() => setFilter(f.id)}
                >
                  {f.label}
                </Button>
              ))}
            </div>

            {options.length ? (
              <ul className="space-y-2">
                {options.map((option) => (
                  <li key={option.id}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-border p-3 text-left hover:border-neon-orange/50"
                      onClick={() => target && replace(target, catalogueToProgramExercise(option, target.sets))}
                    >
                      <ExerciseThumb name={option.name} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{option.name}</span>
                        <span className="block truncate text-xs font-mono text-muted-foreground">
                          {option.muscles.slice(0, 2).join(' · ')} · {option.equipment.join(', ')}
                        </span>
                      </span>
                      <Check className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No ready-made options for that equipment. Try another filter, or type your own below.
              </p>
            )}

            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (target && custom.trim()) replace(target, customExercise(custom, target))
              }}
            >
              <label htmlFor="custom-exercise" className="text-sm font-medium">
                Or use your own exercise
              </label>
              <div className="flex gap-2">
                <input
                  id="custom-exercise"
                  value={custom}
                  maxLength={60}
                  onChange={(e) => setCustom(e.target.value)}
                  placeholder="e.g. Cable Crunch"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
                <Button type="submit" disabled={!custom.trim()}>
                  Use
                </Button>
              </div>
              <p className="text-xs text-muted-foreground font-mono">
                It keeps the same sets and targets the same muscles.
              </p>
            </form>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
