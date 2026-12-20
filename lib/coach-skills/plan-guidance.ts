import type { ProgramDocument, ProgramExercise, ProgramProgression } from '../program-json/types'

/**
 * The parts of a plan the app writes itself: effort per phase, the progression example,
 * cues for timed work and easier versions of bodyweight exercises. One source for all of
 * them, so the AI coaches and the rules engine cannot contradict each other.
 * Relative imports only: this file is bundled into Lambdas.
 */

/** Advice about how close to failure to go. The phases own this, not single exercises. */
const EFFORT =
  /\bRIR\b|\bRPE\b|\bAMRAP\b|\breps? (?:left )?in (?:reserve|the tank)\b|\breps? (?:before|short of|shy of|from|off) failure\b|\b(?:to|near|until|before|short of) (?:\w+ )?failure\b/i

/** "Never train to failure" is a safety rule and fits every phase. */
const SAFETY = /\b(?:never|don['’]?t|do not|avoid|not|no|without)\b[^,;.]*\bfailure\b/i

/** Removes effort advice and keeps the rest: "Brace hard, stop at 2 RIR." gives "Brace hard." */
export function withoutEffort(note: string): string {
  if (!EFFORT.test(note)) return note
  const parts = note.split(/(?<=[.;,])\s+|\s+[–—-]\s+|\s+(?=(?:and|then|but)\s)/)
  const kept = parts.filter((part) => !EFFORT.test(part) || SAFETY.test(part))
  if (kept.length === parts.length) return note
  const text = kept
    .join(' ')
    .replace(/^(?:and|then|but)\s+/i, '')
    .replace(/[\s,;]+$/, '')
  return text && text.charAt(0).toUpperCase() + text.slice(1)
}

const SECONDS = /\d\s*(?:s|secs?|seconds?)\b/i

export function isTimed(exercise: Pick<ProgramExercise, 'reps' | 'duration'>): boolean {
  return exercise.reps ? SECONDS.test(exercise.reps) : Boolean(exercise.duration)
}

const MOVING = /\b(walk|walking|carry|carries|run|running|sprints?|bike|cycle|cycling|row|rower|rowing|jump|jumps|rope|intervals?|climbers?)\b/i
const HOLD_CUE = 'Timed hold:'

/** Null for carries and cardio, which are not held still. */
function holdCue(exercise: ProgramExercise): string | null {
  const time = exercise.duration ?? exercise.reps ?? ''
  if (!isTimed(exercise) || !SECONDS.test(time) || MOVING.test(exercise.name)) return null
  const range = time.match(/(\d+)\s*(?:-|–|to)\s*(\d+)/)
  const target = range
    ? `start at ${range[1]} seconds and add about 5 seconds a week, up to ${range[2]}.`
    : `hold for ${time.trim()}.`
  return `${HOLD_CUE} ${target} End the set when your form slips.`
}

const EASIER = 'Easier version:'

/** First match wins. Names that already describe an easier or supported version are skipped. */
const EASIER_VERSIONS: Array<[name: RegExp, easier: string]> = [
  [/\b(?:pull|chin)[ -]?ups?\b/i, 'use a band or an assisted machine until you reach the bottom of the rep range on every set.'],
  [/\b(?:push|press)[ -]?ups?\b/i, 'put your hands on a bench, or drop to your knees.'],
  [/\bdips?\b/i, 'use a band or an assisted machine.'],
  [/\b(?:inverted|body ?weight|trx|ring) rows?\b/i, 'raise the bar or handles so you stand more upright.'],
  [/\bside planks?\b/i, 'bend your knees and support yourself on the lower one.'],
  [/\bplanks?\b/i, 'drop to your knees, or put your hands on a bench.'],
  [/\bdead ?bugs?\b/i, 'move only your legs, or tap your heels with bent knees.'],
  [/\bhanging (?:leg|knee) raises?\b/i, 'lie on your back and raise bent knees.'],
  [/\bsplit squats?\b/i, 'keep your back foot on the floor and hold on to something steady.'],
  [/\blunges?\b/i, 'take shorter steps without weights, or hold on to something steady.'],
  [/\bstep[ -]?ups?\b/i, 'use a lower step and no weights.'],
  [/\b(?:pistol|air|body ?weight) squats?\b/i, 'sit down to a box or bench and stand back up.'],
  [/\bsliding leg curls?\b/i, 'keep your hips on the floor and slide only part of the way.'],
  [/\bnordic\b/i, 'use a band, or lower only part of the way.'],
  [/^(?:standing )?calf raises?$/i, 'use both legs and hold on to something steady.'],
]
const ALREADY_EASIER = /\b(?:assisted|band(?:ed)?|machine|knee push|kneeling|incline push|wall)\b/i

function easierVersion(name: string): string | null {
  if (ALREADY_EASIER.test(name)) return null
  const match = EASIER_VERSIONS.find(([pattern]) => pattern.test(name))
  return match ? `${EASIER} ${match[1]}` : null
}

/** Notes the app added, which no longer apply once the exercise is swapped or retimed. */
const isAppCue = (note: string) => note.startsWith(HOLD_CUE) || note.startsWith(EASIER)

/** Timed exercises get time-based cues; reps in reserve means nothing on a hold. */
export function withTimedCues(exercise: ProgramExercise): ProgramExercise {
  if (!isTimed(exercise)) return exercise
  const cue = holdCue(exercise)
  const notes = exercise.notes
    .filter((note) => note === cue || !note.startsWith(HOLD_CUE))
    .map(withoutEffort)
    .filter(Boolean)
  return { ...exercise, notes: !cue || notes.includes(cue) ? notes : [...notes, cue] }
}

export function withEasierVersion(exercise: ProgramExercise): ProgramExercise {
  const easier = easierVersion(exercise.name)
  if (!easier || exercise.notes.some((note) => /\b(?:easier|assisted|assistance)\b/i.test(note))) {
    return exercise
  }
  return { ...exercise, notes: [...exercise.notes, easier] }
}

/** For an exercise that has just been added or swapped in. */
export function withFreshCues(exercise: ProgramExercise): ProgramExercise {
  const notes = exercise.notes.filter((note) => !isAppCue(note))
  return withEasierVersion(withTimedCues({ ...exercise, notes }))
}

function tidyExercise(exercise: ProgramExercise): ProgramExercise {
  const vagueReps = exercise.reps && EFFORT.test(exercise.reps) && !/\d/.test(exercise.reps)
  const notes = exercise.notes.map(withoutEffort).filter(Boolean)
  const tidy = withEasierVersion(
    withTimedCues({ ...exercise, ...(vagueReps ? { reps: '8-15' } : {}), notes }),
  )
  return tidy.notes.length > 0 ? tidy : { ...tidy, notes: ['Move with control through a full range.'] }
}

function repRange(exercise: ProgramExercise): [number, number] | null {
  const match = exercise.reps?.match(/^\s*(\d+)\s*(?:-|–|to)\s*(\d+)/)
  if (!match || isTimed(exercise)) return null
  const [low, high] = [Number(match[1]), Number(match[2])]
  return low < high ? [low, high] : null
}

/** Double progression with the plan's own numbers. */
export function buildProgression(program: Pick<ProgramDocument, 'workouts'>): ProgramProgression {
  const ranged = Object.values(program.workouts)
    .flatMap((workout) => workout.exercises)
    .filter((exercise) => repRange(exercise))
  const loaded = ranged.find((exercise) => !easierVersion(exercise.name))
  const exercise = loaded ?? ranged[0]
  const [low, high] = (exercise && repRange(exercise)) ?? [8, 12]
  const sets = exercise?.sets ?? 3
  const at = (reps: number) => `${sets}×${reps}`
  return {
    method: 'Double progression',
    example: {
      exercise: exercise?.name ?? 'Main lift',
      week1: [at(low)],
      week2: [at(Math.round((low + high) / 2))],
      week3: [at(high)],
      nextStep:
        loaded || !exercise
          ? `${at(low)} → ${at(high)} at the same weight, then add the smallest step (about 2.5 kg) and go back to ${at(low)}.`
          : `${at(low)} → ${at(high)}, then add a little weight or a harder version and go back to ${at(low)}.`,
    },
  }
}

/** Earlier versions of the app saved this instead of an example. */
const UNFILLED = 'Repeat double progression'

/** Keeps the example true after edits. An example someone wrote by hand stays while its exercise does. */
export function refreshProgression(before: ProgramDocument, after: ProgramDocument): ProgramProgression {
  const { example } = after.progression
  const has = (program: ProgramDocument) =>
    Object.values(program.workouts).some((workout) =>
      workout.exercises.some((exercise) => exercise.name === example.exercise),
    )
  const written = JSON.stringify(after.progression) === JSON.stringify(buildProgression(before))
  return written || example.nextStep === UNFILLED || (has(before) && !has(after))
    ? buildProgression(after)
    : after.progression
}

/** Beginners, over-65s and anyone training around an injury stay further from failure. */
export function needsCaution(athlete: {
  experience?: string
  age?: number
  injured?: boolean
}): boolean {
  return athlete.experience === 'beginner' || (athlete.age ?? 0) >= 65 || Boolean(athlete.injured)
}

/** One effort target per phase. Keep in step with section 6 of the program-design skill. */
export function buildPhases(cautious: boolean): ProgramDocument['weeks'] {
  const peak = cautious ? 2 : 1
  return {
    'week1-2': ['Learn the movements.', 'Effort: 3 RIR on every exercise.'],
    'week3-6': [
      'Build reps, then add weight once every set reaches the top of its range.',
      'Effort: 2 RIR on every exercise.',
    ],
    week7: ['Aim for your best sets so far.', `Effort: ${peak} RIR on every exercise.`],
    week8: [
      'Lighter week: same exercises and weights, about half the sets.',
      'Effort: at least 4 RIR on every exercise.',
    ],
    'week9+': [
      'Repeat weeks 3-8 as a six-week cycle, starting from your current weights.',
      'Swap an exercise only if it has stalled for 2-3 sessions or feels uncomfortable.',
    ],
  }
}

const EFFORT_NOTE =
  'Effort: follow the RIR (reps in reserve) for your current phase. RIR is how many more good reps you could have done. Timed holds go by time instead.'

/** The athlete's own words, quoted in the plan. */
const ATHLETE_NOTE = /^Injuries, preferences/i

function withEffortNote(globalNotes: string[]): string[] {
  const rest = globalNotes
    .filter((note) => !note.startsWith('Effort:'))
    .map((note) => (ATHLETE_NOTE.test(note) ? note : withoutEffort(note)))
    .filter(Boolean)
  return [...rest.slice(0, 1), EFFORT_NOTE, ...rest.slice(1)]
}

/**
 * Finishes a generated plan. Safe to run again after every edit.
 * Leave `cautious` out to keep the phases the plan already has.
 */
export function applyPlanGuidance(program: ProgramDocument, cautious?: boolean): ProgramDocument {
  const workouts = Object.fromEntries(
    Object.entries(program.workouts).map(([key, workout]) => [
      key,
      { ...workout, exercises: workout.exercises.map(tidyExercise) },
    ]),
  )
  return {
    ...program,
    workouts,
    globalNotes: withEffortNote(program.globalNotes),
    progression: buildProgression({ workouts }),
    weeks: cautious === undefined ? program.weeks : buildPhases(cautious),
  }
}
