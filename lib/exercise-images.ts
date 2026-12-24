import { EXERCISE_CATALOGUE } from './onboarding/catalogue'

/**
 * Exercise artwork, resolved in one place so every screen shows the same picture for the same exercise.
 *
 * Two sources exist:
 * - Illustrations: one still per movement, in public/exercises/illustrations/. Matched by name, so they
 *   also cover AI-written plans and anything the athlete typed in. These are the canonical still.
 * - Frames: two-frame motion sets in public/exercises/{imageSlug}/{0,1}.jpg, from the catalogue's imageSlug.
 *   Used only when there is no illustration, and flipped between in the onboarding swap cards.
 */
const ILLUSTRATION_BASE = '/exercises/illustrations'
const FRAME_BASE = '/exercises'

/** Image file (without extension) and the names it should be shown for. */
const ILLUSTRATIONS: Array<{ file: string; names: string[] }> = [
  { file: 'lat-pulldown', names: ['Lat Pulldown', 'Lat Pull-Down', 'Wide Grip Lat Pulldown', 'Wide-Grip Lat Pulldown'] },
  { file: 'push-up', names: ['Push-Ups', 'Push Ups', 'Pushups'] },
  { file: 'seated-row', names: ['Seated Row', 'Seated Cable Row', 'Cable Row', 'Row Machine'] },
  { file: 'bent-over-barbell-row', names: ['Bent-Over Barbell Row', 'Bent Over Barbell Row', 'Barbell Row'] },
  { file: 'dumbbell-bicep-curl', names: ['Dumbbell Bicep Curls', 'Dumbbell Biceps Curl', 'Dumbbell Curl', 'DB Curls'] },
  { file: 'romanian-deadlift', names: ['Romanian Deadlift', 'Romanian Dead Lift', 'Dumbbell Romanian Deadlift', 'Barbell Romanian Deadlift', 'RDL'] },
  { file: 'hanging-leg-raise', names: ['Hanging Leg Raise', 'Hanging Leg Raises'] },
  { file: 'walking-lunge', names: ['Walking Lunges', 'Dumbbell Walking Lunges'] },
  { file: 'standing-calf-raise', names: ['Standing Calf Raises', 'Calf Raises', 'Standing Calf Raise'] },
  { file: 'cable-chest-fly', names: ['Cable Chest Fly', 'Cable Fly', 'Cable Flyes', 'Standing Cable Fly'] },
  { file: 'cable-crunch', names: ['Cable Crunches', 'Kneeling Cable Crunch'] },
  { file: 'russian-twist', names: ['Russian Twists', 'Weighted Russian Twist'] },
  { file: 'bulgarian-split-squat', names: ['Bulgarian Split Squats', 'Dumbbell Bulgarian Split Squat', 'Rear Foot Elevated Split Squat'] },
  { file: 'step-up', names: ['Step-Ups', 'Box Step-Ups', 'Dumbbell Step-Ups'] },
  { file: 'sliding-leg-curl', names: ['Sliding Leg Curl', 'Slider Leg Curl'] },
  { file: 'seated-leg-curl', names: ['Seated Leg Curl', 'Seated Hamstring Curl'] },
  { file: 'leg-press', names: ['Leg Press', 'Leg Press Machine'] },
  { file: 'leg-extension', names: ['Leg Extension', 'Leg Extension Machine'] },
  { file: 'hip-thrust', names: ['Hip Thrusts', 'Barbell Hip Thrust'] },
]

/**
 * Catalogue slugs that have a two-frame set on disk. Kept in step with public/exercises/ by a test.
 * Add a slug here when its folder is added.
 */
export const FRAME_SLUGS: ReadonlySet<string> = new Set([
  'dumbbell_bench_press',
  'dumbbell_one_arm_row',
  'dumbbell_shoulder_press',
  'front_plank',
  'goblet_squat',
  'pull_up',
  'push_up',
  'romanian_deadlift',
  'seated_cable_row',
  'stationary_bike',
  'wide_grip_lat_pulldown',
])

/** Lower-case, drop punctuation and spaces, and singularise so "Calf Raises" matches "calf raise". */
export function canonical(name: string): string {
  const flat = name.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (/(ch|sh|x|z|ss)es$/.test(flat)) return flat.slice(0, -2)
  if (/s$/.test(flat) && !/ss$/.test(flat)) return flat.slice(0, -1)
  return flat
}

const BY_NAME = new Map<string, string>()
for (const { file, names } of ILLUSTRATIONS) {
  for (const name of names) BY_NAME.set(canonical(name), `${ILLUSTRATION_BASE}/${file}.jpg`)
}

const SLUG_BY_CATALOGUE_NAME = new Map<string, string>()
for (const exercise of EXERCISE_CATALOGUE) {
  if (exercise.imageSlug) SLUG_BY_CATALOGUE_NAME.set(canonical(exercise.name), exercise.imageSlug)
}

/** URL of the illustration for an exercise name, or null when there is none. */
export function exerciseIllustration(name: string): string | null {
  return BY_NAME.get(canonical(name)) ?? null
}

/** Frame slug for an exercise name when it matches a catalogue entry that has frames on disk. */
function framesSlugFor(name: string, imageSlug?: string): string | null {
  const slug = imageSlug ?? SLUG_BY_CATALOGUE_NAME.get(canonical(name))
  return slug && FRAME_SLUGS.has(slug) ? slug : null
}

export type ExerciseArt =
  /** One image, shown as is. */
  | { kind: 'still'; src: string }
  /** Two frames to flip between. */
  | { kind: 'frames'; srcs: [string, string] }

/**
 * The artwork to show for an exercise, or null when there is none.
 * An illustration always wins over frames, so the same exercise looks the same on every screen.
 */
export function exerciseArt(name: string, imageSlug?: string): ExerciseArt | null {
  const illustration = exerciseIllustration(name)
  if (illustration) return { kind: 'still', src: illustration }
  const slug = framesSlugFor(name, imageSlug)
  if (slug) return { kind: 'frames', srcs: [`${FRAME_BASE}/${slug}/0.jpg`, `${FRAME_BASE}/${slug}/1.jpg`] }
  return null
}
