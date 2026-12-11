import { useCallback, useEffect, useRef, useState } from 'react'
import type { ProgramDocument } from '@/lib/program-json'
import {
  isOnboardingCoachConfigured,
  requestOnboardingCoach,
} from '@/lib/amplify/ai-functions'
import {
  applyExerciseEdits,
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

/** The Lambda times out at 120 s; give up just after so the athlete is never left waiting on nothing. */
const REVIEW_TIMEOUT_MS = 125_000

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
  const [edits, setEditsState] = useState<ExerciseEdit[]>([])
  const inFlight = useRef(false)
  const pending = useRef<ReviseArgs | null>(null)
  const waiters = useRef<Array<() => void>>([])
  const nextId = useRef(1)
  const mounted = useRef(true)
  const abortRef = useRef<AbortController | null>(null)
  /** Why the review was cut short, if it was. */
  const reviewStopRef = useRef<'skipped' | 'timeout' | null>(null)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      abortRef.current?.abort()
    }
  }, [])

  const applyPlan = useCallback(
    (next: ProgramDocument, update: Omit<CoachUpdate, 'id'>, opts?: { keepBase?: boolean }) => {
      if (!opts?.keepBase) baseRef.current = next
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

  /** Replace the athlete's hand edits (remove / replace), laid over the reviewed plan. Undo works from the base. */
  const setEdits = useCallback(
    (next: ExerciseEdit[], headline: string) => {
      setEditsState(next)
      applyPlan(
        applyExerciseEdits(baseRef.current, next),
        { source: 'edit', headline, changes: [] },
        { keepBase: true },
      )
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
      reviewStopRef.current = null
      const keepDraft = (headline: string): ReviewOutcome => ({
        plan: planRef.current,
        headline,
        changes: [],
        reviewed: false,
      })
      const stoppedOutcome = () =>
        reviewStopRef.current === 'skipped'
          ? keepDraft('You skipped the head coach review, so your plan is as drafted.')
          : keepDraft('The review took too long, so we kept your draft. It is ready to use.')

      await settle()
      if (reviewStopRef.current) return stoppedOutcome()
      if (mounted.current) setActivity({ kind: 'reviewing', startedAt: Date.now() })
      let timer: number | undefined
      try {
        if (!isOnboardingCoachConfigured()) {
          return keepDraft('Your plan is set. The head coach review is not available yet.')
        }
        const controller = new AbortController()
        abortRef.current = controller
        timer = window.setTimeout(() => {
          reviewStopRef.current = 'timeout'
          controller.abort()
        }, REVIEW_TIMEOUT_MS)
        const result = await requestOnboardingCoach(
          { stage: 'review', answers, bca, plan: planRef.current },
          { signal: controller.signal },
        )
        if (reviewStopRef.current) return stoppedOutcome()
        if (!result.ok) {
          console.warn('Onboarding review failed; keeping draft', result.error)
          return keepDraft('The head coach could not review it just now, so we kept your draft.')
        }
        const headline = result.headline || 'Head coach review complete.'
        applyPlan(result.plan, { source: 'review', headline, changes: result.changes })
        return { plan: result.plan, headline, changes: result.changes, reviewed: true }
      } catch (err) {
        if (reviewStopRef.current) return stoppedOutcome()
        console.warn('Onboarding review errored; keeping draft', err)
        return keepDraft('The head coach could not review it just now, so we kept your draft.')
      } finally {
        window.clearTimeout(timer)
        if (mounted.current) setActivity({ kind: 'idle' })
      }
    },
    [applyPlan, settle],
  )

  /** Stop waiting for the Pro review and keep the current draft. */
  const skipReview = useCallback(() => {
    reviewStopRef.current = 'skipped'
    abortRef.current?.abort()
  }, [])

  return {
    /** Answers the starter plan was built from, so the first question starts on a matching choice. */
    baseline: starter.baseline,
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
    skipReview,
  }
}
