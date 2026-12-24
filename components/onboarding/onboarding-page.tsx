import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { buildActivePlanPayload, writeActiveProgram } from '@/lib/active-plan'
import { validateProgramDocument, type ProgramDocument } from '@/lib/program-json'
import { readDefaultRunningPlan } from '@/lib/running'
import { pushCloudActiveProgramPlan } from '@/lib/supabase/cloud-sync'
import { reportSyncFailure } from '@/lib/sync-status'
import { saveOnboardingProfile } from '@/lib/profile/profile-store'
import { profileFromOnboarding } from '@/lib/profile/training-profile'
import { useAuth } from '@/hooks/use-auth'
import { useOnboardingCoach, type CoachTrigger } from '@/hooks/use-onboarding-coach'
import {
  getBcaParseState,
  markOnboardingComplete,
  mergeBcaIntoAnswers,
  questionsForFlow,
  subscribeBcaParse,
  type OnboardingAnswerKey,
  type OnboardingAnswers,
  type OnboardingQuestion,
} from '@/lib/onboarding'
import { BcaUploadStep } from './bca-upload-step'
import { CoachStatus } from './coach-status'
import { CoachReviewPanel, type ReviewPhase } from './coach-review-panel'
import { PlanDraftPreview } from './plan-draft-preview'
import { ExerciseEditStep } from './exercise-edit-step'
import { Haptic } from '@/lib/haptics'

type OnboardingPageProps = {
  onDone: () => void
  onBack?: () => void
}

type Phase = 'bca' | 'questions' | 'exercises' | 'review'

function answerIsSet(answers: OnboardingAnswers, key: OnboardingAnswerKey): boolean {
  const value = answers[key]
  if (value === undefined || value === null) return false
  if (typeof value === 'string') return value.trim().length > 0
  return true
}

export function OnboardingPage({ onDone, onBack }: OnboardingPageProps) {
  const { user } = useAuth()
  const coach = useOnboardingCoach()
  const [phase, setPhase] = useState<Phase>('bca')
  const [stepIndex, setStepIndex] = useState(0)
  const [answers, setAnswers] = useState<OnboardingAnswers>(() => ({ ...coach.baseline }))
  const [bcaHints, setBcaHints] = useState(() => getBcaParseState().hints)
  const [reviewPhase, setReviewPhase] = useState<ReviewPhase>({ kind: 'reviewing' })

  /** Answers the athlete has committed (pressed Next on), with the value last sent to the coach. */
  const committed = useRef<Partial<OnboardingAnswers>>({})
  const bcaSent = useRef(false)

  useEffect(() => {
    const unsub = subscribeBcaParse((hints) => setBcaHints(hints ?? null))
    return () => {
      unsub()
    }
  }, [])

  const questions = useMemo(() => questionsForFlow(bcaHints), [bcaHints])
  const currentQuestion: OnboardingQuestion | undefined = questions[stepIndex]

  const sendRevision = useCallback(
    (trigger: CoachTrigger) => {
      coach.revise({ ...committed.current }, trigger, bcaHints ?? null)
    },
    [bcaHints, coach],
  )

  // A scan that finishes parsing in the background still reshapes the plan.
  useEffect(() => {
    if (phase === 'bca' || !bcaHints || bcaSent.current) return
    bcaSent.current = true
    sendRevision('bca')
  }, [bcaHints, phase, sendRevision])

  const setAnswer = useCallback(<K extends keyof OnboardingAnswers>(key: K, value: OnboardingAnswers[K]) => {
    setAnswers((a) => ({ ...a, [key]: value }))
    Haptic.selection()
  }, [])

  const canAdvance = useCallback((): boolean => {
    if (!currentQuestion) return true
    if (currentQuestion.id === 'age') return typeof answers.age === 'number' && answers.age >= 14
    return true
  }, [answers.age, currentQuestion])

  /** Commit the current answer; ask the coach to revise only when it actually changed. */
  const commitCurrentAnswer = () => {
    if (!currentQuestion) return
    const key = currentQuestion.id as OnboardingAnswerKey
    if (!answerIsSet(answers, key)) {
      if (key in committed.current) {
        delete committed.current[key]
        sendRevision(key)
      }
      return
    }
    const value = answers[key]
    if (committed.current[key] === value) return
    committed.current = { ...committed.current, [key]: value }
    sendRevision(key)
  }

  const leaveBca = () => {
    setPhase('questions')
    if (bcaHints && !bcaSent.current) {
      bcaSent.current = true
      sendRevision('bca')
    }
  }

  const save = useCallback(
    async (plan: ProgramDocument) => {
      setReviewPhase({ kind: 'saving' })
      const merged = mergeBcaIntoAnswers({ ...answers, ...committed.current }, bcaHints ?? undefined)
      const validated = validateProgramDocument(plan)
      if (!validated.ok) {
        throw new Error('The generated plan did not pass validation.')
      }
      const programId = `onboarding-${merged.daysPerWeek}d-${Date.now()}`
      writeActiveProgram(programId, validated.data)
      if (user?.id) {
        markOnboardingComplete(user.id, {
          completedAt: new Date().toISOString(),
          daysPerWeek: merged.daysPerWeek,
          programId,
          notes: merged.notes.trim(),
        })
        void saveOnboardingProfile(user.id, profileFromOnboarding(merged))
        try {
          await pushCloudActiveProgramPlan(user.id, buildActivePlanPayload(readDefaultRunningPlan()), {
            source: 'import',
            note: 'onboarding',
          })
        } catch (err) {
          console.error('Plan sync failed; local plan kept', err)
          reportSyncFailure(err)
        }
      }
    },
    [answers, bcaHints, user?.id],
  )

  /** Pro review of the finished draft. Nothing is saved until the athlete chooses to start. */
  const finish = useCallback(async () => {
    setPhase('review')
    setReviewPhase({ kind: 'reviewing' })
    const outcome = await coach.review({ ...committed.current }, bcaHints ?? null)
    Haptic.success()
    setReviewPhase({
      kind: 'reviewed',
      headline: outcome.headline,
      changes: outcome.changes,
      reviewed: outcome.reviewed,
    })
  }, [bcaHints, coach])

  /** Save the plan (with any hand edits) and head into the app. */
  const saveAndStart = async () => {
    setPhase('review')
    try {
      await save(coach.plan)
      Haptic.success()
      onDone()
    } catch (err) {
      setReviewPhase({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Something went wrong while saving.',
      })
    }
  }

  const goNext = () => {
    if (!canAdvance()) return
    commitCurrentAnswer()
    if (stepIndex < questions.length - 1) {
      setStepIndex((i) => i + 1)
      return
    }
    void finish()
  }

  const goPrev = () => {
    if (stepIndex > 0) setStepIndex((i) => i - 1)
    else setPhase('bca')
  }

  const latestUpdate = coach.updates[0]
  const reviewing = phase === 'review'

  return (
    <div className="min-h-dvh pb-28">
      <header className="sticky top-0 z-10 border-b border-border bg-background/90 backdrop-blur px-4 py-3 flex items-center gap-3">
        {onBack && !reviewing ? (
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
        {phase === 'bca' && <BcaUploadStep onContinue={leaveBca} onSkipAll={leaveBca} />}

        {phase === 'questions' && currentQuestion && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs font-mono text-muted-foreground">
              <span>
                Question {stepIndex + 1} / {questions.length}
              </span>
              <span>{Math.round(((stepIndex + 1) / questions.length) * 100)}%</span>
            </div>
            <QuestionStep question={currentQuestion} answers={answers} onChange={setAnswer} />
            <div className="flex gap-2 pt-2">
              <Button variant="outline" onClick={goPrev}>
                <ArrowLeft className="h-4 w-4 mr-1" /> Back
              </Button>
              <Button onClick={goNext} disabled={!canAdvance()}>
                {stepIndex < questions.length - 1 ? (
                  <>
                    Next <ArrowRight className="h-4 w-4 ml-1" />
                  </>
                ) : (
                  'Finish & review plan'
                )}
              </Button>
            </div>
          </div>
        )}

        {reviewing && (
          <CoachReviewPanel
            phase={reviewPhase}
            plan={coach.plan}
            onStart={() => void saveAndStart()}
            onCustomise={() => setPhase('exercises')}
            onRetrySave={() => void saveAndStart()}
            requestStartedAt={coach.activity.kind === 'reviewing' ? coach.activity.startedAt : null}
            onSkip={coach.skipReview}
          />
        )}

        {phase === 'exercises' && (
          <ExerciseEditStep
            plan={coach.plan}
            edits={coach.edits}
            onEdits={coach.setEdits}
            onBack={() => setPhase('review')}
            onContinue={() => void saveAndStart()}
          />
        )}

        {phase === 'questions' && <CoachStatus activity={coach.activity} latest={latestUpdate} />}

        {phase !== 'exercises' && (
          <PlanDraftPreview
            plan={coach.plan}
            changedKeys={coach.changedKeys}
            weekChanged={coach.weekChanged}
            busy={coach.activity.kind !== 'idle'}
          />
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