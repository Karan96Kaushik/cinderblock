/**
 * Prebuilt conversation starters for the coach chat. Built locally from the active
 * plan (and, when opened from a workout, the exercise in hand) so the first message
 * is one tap and specific enough that the coach rarely needs to ask "which one?".
 */
import type { ProgramDocument } from '../program-json/types'
import { workoutsInOrder } from '../program-json/week'

export type StarterGroup = 'today' | 'adjust' | 'learn'

/** One choice the athlete makes before the message is sent. */
export type StarterStep = {
  title: string
  options: string[]
}

export type Starter = {
  id: string
  label: string
  group: StarterGroup
  /** Choices to make first; empty means send straight away. */
  steps: StarterStep[]
  /** Builds the message from the chosen options, in step order. */
  compose: (choices: string[]) => string
}

/** Where the chat was opened from, passed as router state. */
export type CoachEntryContext =
  | {
      kind: 'exercise'
      exercise: string
      workout?: string
      /** e.g. "3 × 10 @ 40 kg", from the last logged session. */
      lastSession?: string | null
    }
  | {
      kind: 'after_workout'
      workout: string
      skipped?: number
    }
  | {
      kind: 'after_scan'
      /** Scans on record including the new one; 1 means there is nothing to compare yet. */
      scanCount: number
      /** Send the progress question as soon as the chat opens. */
      autoAsk?: boolean
    }

export const STARTER_GROUP_LABELS: Record<StarterGroup, string> = {
  today: 'Today',
  adjust: 'Change my plan',
  learn: 'Learn',
}

const BODY_AREAS = ['Shoulder', 'Elbow', 'Wrist', 'Neck', 'Upper back', 'Lower back', 'Hip', 'Knee', 'Ankle']
const SWAP_REASONS = ["I don't have the kit", "I don't enjoy it", 'It causes pain', 'I want some variety']

const fixed = (message: string) => () => message

/** schedule.day1..day7 is Monday..Sunday. */
export function todaysWorkout(program: ProgramDocument, now = new Date()): string | null {
  const dayKey = `day${((now.getDay() + 6) % 7) + 1}` as keyof ProgramDocument['schedule']
  const value = program.schedule?.[dayKey]?.trim() ?? ''
  if (!value || /^rest$/i.test(value)) return null
  return value
}

/** Unique exercise names, labelled with their workout when the same name is not shared. */
export function planExercises(program: ProgramDocument): Array<{ name: string; workout: string }> {
  const seen = new Set<string>()
  const out: Array<{ name: string; workout: string }> = []
  for (const [, workout] of workoutsInOrder(program)) {
    for (const exercise of workout.exercises) {
      const key = exercise.name.trim().toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ name: exercise.name, workout: workout.name })
    }
  }
  return out
}

function trainingDays(program: ProgramDocument): number {
  return Object.values(program.schedule ?? {}).filter((v) => v && !/^rest$/i.test(v.trim())).length
}

export function buildStarters(program: ProgramDocument, now = new Date()): Starter[] {
  const today = todaysWorkout(program, now)
  const exercises = planExercises(program)
  const days = trainingDays(program)
  const starters: Starter[] = []

  if (today) {
    starters.push({
      id: 'walkthrough',
      label: `Walk me through today's ${today}`,
      group: 'today',
      steps: [],
      compose: fixed(`Walk me through today's ${today} session: what should I focus on for each exercise?`),
    })
    starters.push({
      id: 'short-on-time',
      label: 'I only have 30 minutes',
      group: 'today',
      steps: [],
      compose: fixed(`I only have 30 minutes today. How should I cut ${today} down without losing the important work?`),
    })
  } else {
    starters.push({
      id: 'rest-day',
      label: 'What should I do on a rest day?',
      group: 'today',
      steps: [],
      compose: fixed("It's a rest day in my plan. What should I do today to help recovery?"),
    })
  }

  if (exercises.length) {
    starters.push({
      id: 'swap',
      label: 'Swap an exercise…',
      group: 'adjust',
      steps: [
        { title: 'Which exercise?', options: exercises.map((e) => e.name) },
        { title: 'Why swap it?', options: SWAP_REASONS },
      ],
      compose: ([exercise, reason]) => {
        const where = exercises.find((e) => e.name === exercise)?.workout
        return `Swap ${exercise}${where ? ` in ${where}` : ''} for something that trains the same muscles. Reason: ${reason.toLowerCase()}.`
      },
    })
  }

  starters.push({
    id: 'pain',
    label: 'Something hurts…',
    group: 'adjust',
    steps: [{ title: 'Where does it hurt?', options: BODY_AREAS }],
    compose: ([area]) =>
      `My ${area.toLowerCase()} hurts. Which exercises in my plan load it, and what should I change so I can keep training?`,
  })

  starters.push({
    id: 'difficulty',
    label: 'Make it harder or easier…',
    group: 'adjust',
    steps: [{ title: 'Which way?', options: ['Harder', 'Easier'] }],
    compose: ([direction]) =>
      direction === 'Harder'
        ? 'My plan feels too easy. Make it more challenging without adding more training days.'
        : 'My plan feels too hard to recover from. Make it easier while keeping me progressing.',
  })

  starters.push({
    id: 'days',
    label: 'Change my training days…',
    group: 'adjust',
    steps: [
      {
        title: 'How many days a week?',
        options: ['2', '3', '4', '5', '6'].filter((n) => Number(n) !== days),
      },
    ],
    compose: ([n]) => `I want to train ${n} days a week instead of ${days || 'my current number'}. Rework my schedule.`,
  })

  starters.push({
    id: 'progress',
    label: 'How do I progress each week?',
    group: 'learn',
    steps: [],
    compose: fixed('How should I progress my plan week to week? Explain it simply.'),
  })
  starters.push({
    id: 'why',
    label: 'Why is my plan built this way?',
    group: 'learn',
    steps: [],
    compose: fixed('Briefly explain why my plan is structured the way it is.'),
  })

  return starters
}

/** Starters for the screen the chat was opened from. Shown above the composer. */
export function buildContextStarters(context: CoachEntryContext): Starter[] {
  if (context.kind === 'exercise') {
    const { exercise, workout, lastSession } = context
    const where = workout ? ` in ${workout}` : ''
    const list: Starter[] = [
      {
        id: 'ctx-form',
        label: 'Form tips',
        group: 'today',
        steps: [],
        compose: fixed(`Give me the 3 most important form cues for ${exercise}.`),
      },
      {
        id: 'ctx-weight',
        label: 'What should I lift?',
        group: 'today',
        steps: [],
        compose: fixed(
          lastSession
            ? `Last time on ${exercise} I did ${lastSession}. What should I aim for today?`
            : `This is my first time logging ${exercise}. How do I pick a starting weight?`,
        ),
      },
      {
        id: 'ctx-swap',
        label: 'Swap it',
        group: 'adjust',
        steps: [{ title: `Why swap ${exercise}?`, options: SWAP_REASONS }],
        compose: ([reason]) =>
          `Swap ${exercise}${where} for something that trains the same muscles. Reason: ${reason.toLowerCase()}.`,
      },
      {
        id: 'ctx-pain',
        label: 'It hurts',
        group: 'adjust',
        steps: [{ title: 'Where do you feel it?', options: BODY_AREAS }],
        compose: ([area]) =>
          `${exercise} hurts my ${area.toLowerCase()}. What should I change, and should I stop for today?`,
      },
    ]
    return list
  }

  if (context.kind === 'after_scan') {
    return [
      {
        id: 'scan-progress',
        label: context.scanCount > 1 ? 'How am I progressing?' : 'What does my scan say?',
        group: 'learn',
        steps: [],
        compose: fixed(scanProgressMessage(context.scanCount)),
      },
      {
        id: 'scan-plan',
        label: 'Should my plan change?',
        group: 'adjust',
        steps: [],
        compose: fixed(
          'Based on my latest body scan, should anything in my training plan change? Tell me first; don\'t edit it yet.',
        ),
      },
      {
        id: 'scan-explain',
        label: 'Explain my results',
        group: 'learn',
        steps: [],
        compose: fixed('Explain the main numbers on my latest body scan in plain words.'),
      },
    ]
  }

  const { workout, skipped } = context
  const skippedNote = skipped ? ` I skipped ${skipped} exercise${skipped === 1 ? '' : 's'}.` : ''
  return [
    {
      id: 'post-easy',
      label: 'Too easy',
      group: 'adjust',
      steps: [],
      compose: fixed(`I just finished ${workout} and it felt too easy.${skippedNote} What should I change for next time?`),
    },
    {
      id: 'post-hard',
      label: 'Too hard',
      group: 'adjust',
      steps: [],
      compose: fixed(`I just finished ${workout} and it was too hard.${skippedNote} What should I change for next time?`),
    },
    {
      id: 'post-time',
      label: 'Ran out of time',
      group: 'adjust',
      steps: [],
      compose: fixed(`I ran out of time during ${workout}.${skippedNote} How can I make it fit?`),
    },
    {
      id: 'post-pain',
      label: 'Something hurt',
      group: 'adjust',
      steps: [{ title: 'Where?', options: BODY_AREAS }],
      compose: ([area]) => `My ${area.toLowerCase()} hurt during ${workout}. What should I change?`,
    },
  ]
}

/** The question asked when the coach is opened from a new body scan. */
export function scanProgressMessage(scanCount: number): string {
  return scanCount > 1
    ? "I've just uploaded a new body scan. Compare it with my earlier scans: how am I progressing, and what should I focus on next?"
    : "I've just uploaded my first body scan. What does it tell you, and what should I focus on?"
}

export function contextTitle(context: CoachEntryContext): string {
  if (context.kind === 'exercise') return `About ${context.exercise}`
  if (context.kind === 'after_scan') return 'About your new scan'
  return `How was ${context.workout}?`
}

/** Reads router state defensively: it can be anything after a reload or a bad link. */
export function parseCoachEntryContext(state: unknown): CoachEntryContext | null {
  if (!state || typeof state !== 'object') return null
  const raw = (state as { coach?: unknown }).coach
  if (!raw || typeof raw !== 'object') return null
  const c = raw as Record<string, unknown>
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : undefined)
  if (c.kind === 'exercise' && str(c.exercise)) {
    return {
      kind: 'exercise',
      exercise: str(c.exercise)!,
      workout: str(c.workout),
      lastSession: str(c.lastSession) ?? null,
    }
  }
  if (c.kind === 'after_scan') {
    const count = typeof c.scanCount === 'number' && c.scanCount >= 1 ? Math.min(Math.floor(c.scanCount), 999) : 1
    return { kind: 'after_scan', scanCount: count, autoAsk: c.autoAsk === true }
  }
  if (c.kind === 'after_workout' && str(c.workout)) {
    return {
      kind: 'after_workout',
      workout: str(c.workout)!,
      skipped: typeof c.skipped === 'number' && c.skipped > 0 ? Math.floor(c.skipped) : undefined,
    }
  }
  return null
}

/** Router state for opening the coach from another screen: `navigate(path, { state: coachNavState(ctx) })`. */
export function coachNavState(context: CoachEntryContext): { coach: CoachEntryContext } {
  return { coach: context }
}
