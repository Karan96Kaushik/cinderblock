import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { buildActivePlanPayload, writeActiveProgram } from '@/lib/active-plan'
import { readDefaultRunningPlan } from '@/lib/running'
import { pushCloudActiveProgramPlan } from '@/lib/supabase/cloud-sync'
import { reportSyncFailure } from '@/lib/sync-status'
import { useAuth } from '@/hooks/use-auth'
import {
  defaultAnswers,
  finalizeOnboardingPlan,
  getBcaParseState,
  markOnboardingComplete,
  mergeBcaIntoAnswers,
  questionsForFlow,
  resolveOnboardingPlan,
  subscribeBcaParse,
  type OnboardingAnswers,
  type OnboardingQuestion,
} from '@/lib/onboarding'
import { BcaUploadStep } from './bca-upload-step'
import { OnboardingPreview } from './onboarding-preview'
import { Haptic } from '@/lib/haptics'

type OnboardingPageProps = {
  onDone: () => void
  onBack?: () => void
}

type Phase = 'bca' | 'questions' | 'review'

export function OnboardingPage({ onDone, onBack }: OnboardingPageProps) {
  const { user } = useAuth()
  const [phase, setPhase] = useState<Phase>('bca')
  const [stepIndex, setStepIndex] = useState(0)
  const [answers, setAnswers] = useState<OnboardingAnswers>(() => defaultAnswers())
  const [bcaHints, setBcaHints] = useState(() => getBcaParseState().hints)
  const [finishing, setFinishing] = useState(false)
  const prevResolved = useRef<ReturnType<typeof resolveOnboardingPlan> | null>(null)

  useEffect(() => {
    const unsub = subscribeBcaParse((hints) => setBcaHints(hints ?? null))
    return () => {
      unsub()
    }
  }, [])

  const questions = useMemo(() => questionsForFlow(bcaHints), [bcaHints])

  const resolved = useMemo(
    () => resolveOnboardingPlan(mergeBcaIntoAnswers(answers, bcaHints ?? undefined), bcaHints ?? undefined),
    [answers, bcaHints],
  )

  const changedSlotIds = useMemo(() => {
    const prev = prevResolved.current
    const changed = new Set<string>()
    if (prev) {
      for (const day of resolved.days) {
        const oldDay = prev.days.find((entry) => entry.dayKey === day.dayKey)
        for (const slot of day.slots) {
          const old = oldDay?.slots.find((entry) => entry.slotId === slot.slotId)
          if (!old || old.exercise.id !== slot.exercise.id) {
            changed.add(`${day.dayKey}:${slot.slotId}`)
          }
        }
      }
    }
    prevResolved.current = resolved
    return changed
  }, [resolved])

  const currentQuestion: OnboardingQuestion | undefined = questions[stepIndex]

  const setAnswer = useCallback(<K extends keyof OnboardingAnswers>(key: K, value: OnboardingAnswers[K]) => {
    setAnswers((a) => ({ ...a, [key]: value }))
    Haptic.selection()
  }, [])

  const canAdvance = useCallback((): boolean => {
    if (!currentQuestion) return true
    if (currentQuestion.id === 'age') return typeof answers.age === 'number' && answers.age >= 14
    return true
  }, [answers.age, currentQuestion])

  const goNext = () => {
    if (!canAdvance()) return
    if (stepIndex < questions.length - 1) {
      setStepIndex((i) => i + 1)
      return
    }
    setPhase('review')
  }

  const goPrev = () => {
    if (phase === 'review') {
      setPhase('questions')
      setStepIndex(questions.length - 1)
      return
    }
    if (stepIndex > 0) setStepIndex((i) => i - 1)
    else setPhase('bca')
  }

  const finish = async () => {
    setFinishing(true)
    try {
      const merged = mergeBcaIntoAnswers(answers, bcaHints ?? undefined)
      const result = await finalizeOnboardingPlan(merged, bcaHints ?? undefined)
      writeActiveProgram(result.programId, result.program)
      if (user?.id) {
        markOnboardingComplete(user.id, {
          completedAt: new Date().toISOString(),
          daysPerWeek: merged.daysPerWeek,
          programId: result.programId,
          notes: merged.notes.trim(),
        })
        try {
          await pushCloudActiveProgramPlan(user.id, buildActivePlanPayload(readDefaultRunningPlan()))
        } catch (err) {
          console.error('Plan sync failed; local plan kept', err)
          reportSyncFailure(err)
        }
      }
      Haptic.success()
      onDone()
    } finally {
      setFinishing(false)
    }
  }

  return (
    <div className="min-h-dvh pb-28">
      <header className="sticky top-0 z-10 border-b border-border bg-background/90 backdrop-blur px-4 py-3 flex items-center gap-3">
        {onBack ? (
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
        ) : null}
        <div>
          <p className="text-xs font-mono uppercase text-muted-foreground tracking-wider">Interactive onboarding</p>
          <h1 className="text-lg font-semibold">Setup</h1>
        </div>
      </header>
      <div className="mx-auto max-w-2xl px-4 py-6 space-y-6">
        {phase === 'bca' && (
          <BcaUploadStep
            onContinue={() => setPhase('questions')}
            onSkipAll={() => setPhase('questions')}
          />
        )}

        {phase === 'questions' && currentQuestion && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs font-mono text-muted-foreground">
              <span>
                Question {stepIndex + 1} / {questions.length}
              </span>
              <span>{Math.round(((stepIndex + 1) / questions.length) * 100)}%</span>
            </div>
            <QuestionStep question={currentQuestion} answers={answers} onChange={setAnswer} />
            <div className="flex gap-2">
              <Button variant="outline" onClick={goPrev}>
                <ArrowLeft className="h-4 w-4 mr-1" /> Back
              </Button>
              <Button onClick={goNext} disabled={!canAdvance()}>
                Next <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        )}

        {phase !== 'bca' && (
          <OnboardingPreview resolved={resolved} changedSlotIds={changedSlotIds} />
        )}

        {phase === 'review' && (
          <div className="rounded-lg border border-border p-4 space-y-3 bg-card/40">
            <h3 className="font-semibold flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-neon-orange" />
              Your plan is ready
            </h3>
            <p className="text-sm text-muted-foreground font-mono">
              Deterministic rules picked your exercises. Optional LLM polish stays at one call max when enabled.
            </p>
            <Button className="w-full" onClick={() => void finish()} disabled={finishing}>
              {finishing ? 'Saving…' : 'Save plan & start training'}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

type QuestionStepProps = {
  question: OnboardingQuestion
  answers: OnboardingAnswers
  onChange: <K extends keyof OnboardingAnswers>(key: K, value: OnboardingAnswers[K]) => void
}

function QuestionStep({ question, answers, onChange }: QuestionStepProps) {
  return (
    <fieldset className="space-y-4 border-none p-0 m-0">
      <legend className="text-xl font-semibold">{question.prompt}</legend>
      {'subtitle' in question && question.subtitle ? (
        <p className="text-sm text-muted-foreground font-mono">{question.subtitle}</p>
      ) : null}

      {question.id === 'daysPerWeek' && (
        <div className="grid gap-2">
          {question.options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={cn(
                'rounded-lg border p-3 text-left transition-colors',
                answers.daysPerWeek === opt.value
                  ? 'border-neon-orange bg-neon-orange/10'
                  : 'border-border hover:border-neon-orange/40',
              )}
              onClick={() => onChange('daysPerWeek', opt.value)}
            >
              <span className="font-medium">{opt.label}</span>
              {opt.description && (
                <span className="block text-xs text-muted-foreground font-mono">{opt.description}</span>
              )}
            </button>
          ))}
        </div>
      )}

      {question.id === 'age' && question.kind === 'number' && (
        <input
          type="number"
          min={question.min}
          max={question.max}
          className="w-full rounded-md border border-border bg-background px-3 py-2 font-mono"
          value={answers.age ?? ''}
          onChange={(e) => onChange('age', Number(e.target.value))}
        />
      )}

      {question.id === 'sex' && (
        <div className="flex flex-wrap gap-2">
          {question.options.map((opt) => (
            <Button
              key={opt.value}
              type="button"
              variant={answers.sex === opt.value ? 'default' : 'outline'}
              onClick={() => onChange('sex', opt.value)}
            >
              {opt.label}
            </Button>
          ))}
        </div>
      )}

      {question.id === 'experience' && (
        <div className="grid gap-2">
          {question.options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={cn(
                'rounded-lg border p-3 text-left',
                answers.experience === opt.value ? 'border-neon-orange bg-neon-orange/10' : 'border-border',
              )}
              onClick={() => onChange('experience', opt.value)}
            >
              <span className="font-medium">{opt.label}</span>
              {opt.description && (
                <span className="block text-xs text-muted-foreground font-mono">{opt.description}</span>
              )}
            </button>
          ))}
        </div>
      )}

      {question.id === 'equipment' && (
        <div className="grid gap-2">
          {question.options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={cn(
                'rounded-lg border p-3 text-left',
                answers.equipment === opt.value ? 'border-neon-orange bg-neon-orange/10' : 'border-border',
              )}
              onClick={() => onChange('equipment', opt.value)}
            >
              <span className="font-medium">{opt.label}</span>
              {opt.description && (
                <span className="block text-xs text-muted-foreground font-mono">{opt.description}</span>
              )}
            </button>
          ))}
        </div>
      )}

      {question.id === 'notes' && question.kind === 'textarea' && (
        <Textarea
          placeholder={question.placeholder}
          value={answers.notes}
          onChange={(e) => onChange('notes', e.target.value)}
          className="min-h-[120px] font-mono"
        />
      )}
    </fieldset>
  )
}