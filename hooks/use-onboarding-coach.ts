import { useCallback, useEffect, useRef, useState } from 'react'
import type { ProgramDocument } from '@/lib/program-json'
import {
  isOnboardingCoachConfigured,
  requestOnboardingCoach,
} from '@/lib/amplify/ai-functions'
import {
  applyExerciseEdits,
  summariseEdits,
  type ExerciseEdit,
  buildRulesPlan,
  buildStarterPlan,
  changedExerciseKeys,
  rulesHeadline,
  scheduleChanged,
  type BcaHints,
  type OnboardingAnswerKey,
  type OnboardingAnswers,
} from '@/lib/onboarding'

export type CoachTrigger = OnboardingAnswerKey | 'bca'

export type CoachUpdate = {
  id: number
  source: 'starter' | 'flash' | 'rules' | 'review' | 'edit'
  headline: string
  changes: string[]
  trigger?: CoachTrigger | null
}

export type CoachActivity =
  | { kind: 'idle' }
  | { kind: 'revising'; trigger: CoachTrigger | null; startedAt: number }
  | { kind: 'reviewing'; startedAt: number }

export type ReviewOutcome = {
  plan: ProgramDocument
  headline: string
  changes: string[]
  reviewed: boolean
}

type ReviseArgs = {
  answers: Partial<OnboardingAnswers>
  trigger: CoachTrigger | null
  bca: BcaHints | null
}

/**
 * Owns the live onboarding draft.
 * - Starts from a random, sensible starter plan.
 * - Each committed answer asks the Flash coach to revise the draft. Answers that
 *   arrive mid-request are coalesced into one follow-up, so the athlete never waits.
 * - On finish, the Pro coach reviews the settled draft.
 * Falls back to the deterministic rules engine when the AI endpoint is missing or fails,
 * so every answer still changes the plan.
 */
export function useOnboardingCoach() {
  const [starter] = useState(() => buildStarterPlan())
  const [plan, setPlanState] = useState<ProgramDocument>(starter.program)
  const [changedKeys, setChangedKeys] = useState<Set<string>>(() => new Set())
  const [weekChanged, setWeekChanged] = useState(false)
  const [activity, setActivity] = useState<CoachActivity>({ kind: 'idle' })
  const [updates, setUpdates] = useState<CoachUpdate[]>(() => [
    {
      id: 0,
      source: 'starter',
      headline: 'Here is a starter plan. It will reshape as you answer.',
      changes: [],
    },
  ])

  const planRef = useRef(plan)
  /** Latest plan from the coach, before the athlete's hand edits are laid over it. */
  const baseRef = useRef(plan)
  const editsRef = useRef<ExerciseEdit[]>([])
  const [edits, setEditsState] = useState<ExerciseEdit[]>([])
  const inFlight = useRef(false)
  const pending = useRef<ReviseArgs | null>(null)
  const waiters = useRef<Array<() => void>>([])
  const nextId = useRef(1)
  const mounted = useRef(true)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      abortRef.current?.abort()
    }
  }, [])

  const applyPlan = useCallback(
    (incoming: ProgramDocument, update: Omit<CoachUpdate, 'id'>, opts?: { keepBase?: boolean }) => {
      if (!opts?.keepBase) baseRef.current = incoming
      // Hand edits always win over what the coach returns.
      const next = applyExerciseEdits(incoming, editsRef.current)
      const prev = planRef.current
      planRef.current = next
      if (!mounted.current) return
      setChangedKeys(changedExerciseKeys(prev, next))
      setWeekChanged(scheduleChanged(prev, next))
      setPlanState(next)
      setUpdates((list) => [{ ...update, id: nextId.current++ }, ...list].slice(0, 8))
    },
    [],
  )

  const flushWaiters = useCallback(() => {
    const list = waiters.current
    waiters.current = []
    list.forEach((resolve) => resolve())
  }, [])

  const run = useCallback(
    async (args: ReviseArgs): Promise<void> => {
      inFlight.current = true
      if (mounted.current) {
        setActivity({ kind: 'revising', trigger: args.trigger, startedAt: Date.now() })
      }

      const fallback = () =>
        applyPlan(buildRulesPlan(starter.baseline, args.answers, args.bca), {
          source: 'rules',
          headline: rulesHeadline(args.trigger, args.answers),
          changes: [],
          trigger: args.trigger,
        })

      try {
        if (!isOnboardingCoachConfigured()) {
          fallback()
        } else {
          const controller = new AbortController()
          abortRef.current = controller
          const result = await requestOnboardingCoach(
            {
              stage: 'revise',
              answers: args.answers,
              lastAnswered: args.trigger,
              bca: args.bca,
              exerciseEdits: summariseEdits(editsRef.current),
              plan: planRef.current,
            },
            { signal: controller.signal },
          )
          if (result.ok) {
            applyPlan(result.plan, {
              source: 'flash',
              headline: result.headline || rulesHeadline(args.trigger, args.answers),
              changes: result.changes,
              trigger: args.trigger,
            })
          } else {
            console.warn('Onboarding revise failed; using rules engine', result.error)
            fallback()
          }
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return
        console.warn('Onboarding revise errored; using rules engine', err)
        fallback()
      } finally {
        inFlight.current = false
        const next = pending.current
        pending.current = null
        if (next && mounted.current) {
          void run(next)
        } else {
          if (mounted.current) setActivity({ kind: 'idle' })
          flushWaiters()
        }
      }
    },
    [applyPlan, flushWaiters, starter.baseline],
  )

  /** Ask the Flash coach to fold the latest answers into the draft. Never blocks the caller. */
  const revise = useCallback(
    (answers: Partial<OnboardingAnswers>, trigger: CoachTrigger | null, bca: BcaHints | null) => {
      const args = { answers, trigger, bca }
      if (inFlight.current) {
        // Latest answers supersede any queued ones: one follow-up call covers them all.
        pending.current = args
        return
      }
      void run(args)
    },
    [run],
  )

  /** Replace the athlete's hand edits (remove / replace) and re-lay them over the coach's plan. */
  const setEdits = useCallback(
    (next: ExerciseEdit[], headline: string) => {
      editsRef.current = next
      setEditsState(next)
      applyPlan(baseRef.current, { source: 'edit', headline, changes: [] }, { keepBase: true })
    },
    [applyPlan],
  )

  /** Resolves once no revision is running or queued. */
  const settle = useCallback((): Promise<void> => {
    if (!inFlight.current && !pending.current) return Promise.resolve()
    return new Promise((resolve) => waiters.current.push(resolve))
  }, [])

  /** Pro review of the settled draft. Always resolves with a plan to save. */
  const review = useCallback(
    async (answers: Partial<OnboardingAnswers>, bca: BcaHints | null): Promise<ReviewOutcome> => {
      await settle()
      if (mounted.current) setActivity({ kind: 'reviewing', startedAt: Date.now() })
      try {
        if (!isOnboardingCoachConfigured()) {
          return {
            plan: planRef.current,
            headline: 'Your plan is set. The head coach review is not available yet.',
            changes: [],
            reviewed: false,
          }
        }
        const controller = new AbortController()
        abortRef.current = controller
        const result = await requestOnboardingCoach(
          {
            stage: 'review',
            answers,
            bca,
            exerciseEdits: summariseEdits(editsRef.current),
            plan: planRef.current,
          },
          { signal: controller.signal },
        )
        if (!result.ok) {
          console.warn('Onboarding review failed; keeping draft', result.error)
          return {
            plan: planRef.current,
            headline: 'The head coach could not review it just now, so we kept your draft.',
            changes: [],
            reviewed: false,
          }
        }
        const headline = result.headline || 'Head coach review complete.'
        applyPlan(result.plan, { source: 'review', headline, changes: result.changes })
        return { plan: result.plan, headline, changes: result.changes, reviewed: true }
      } catch (err) {
        console.warn('Onboarding review errored; keeping draft', err)
        return {
          plan: planRef.current,
          headline: 'The head coach could not review it just now, so we kept your draft.',
          changes: [],
          reviewed: false,
        }
      } finally {
        if (mounted.current) setActivity({ kind: 'idle' })
      }
    },
    [applyPlan, settle],
  )

  return {
    plan,
    changedKeys,
    weekChanged,
    activity,
    updates,
    edits,
    setEdits,
    revise,
    settle,
    review,
  }
}
