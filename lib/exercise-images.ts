/**
 * Illustrations for exercises, looked up by name so they work for catalogue
 * exercises, AI-written plans and anything the athlete typed in.
 * Files live in public/exercises/illustrations/.
 */
const BASE = '/exercises/illustrations'

/** Image file (without extension) and the names it should be shown for. */
const ILLUSTRATIONS: Array<{ file: string; names: string[] }> = [
  { file: 'lat-pulldown', names: ['Lat Pulldown', 'Lat Pull-Down', 'Wide Grip Lat Pulldown', 'Wide-Grip Lat Pulldown'] },
  { file: 'push-up', names: ['Push-Ups', 'Push Ups', 'Pushups'] },
  { file: 'seated-row', names: ['Seated Row', 'Seated Cable Row', 'Cable Row', 'Row Machine'] },
  { file: 'dumbbell-bicep-curl', names: ['Dumbbell Bicep Curls', 'Dumbbell Biceps Curl', 'Dumbbell Curl', 'DB Curls'] },
  { file: 'walking-lunge', names: ['Walking Lunges', 'Dumbbell Walking Lunges'] },
  { file: 'standing-calf-raise', names: ['Standing Calf Raises', 'Calf Raises', 'Standing Calf Raise'] },
  { file: 'cable-chest-fly', names: ['Cable Chest Fly', 'Cable Fly', 'Cable Flyes', 'Standing Cable Fly'] },
  { file: 'cable-crunch', names: ['Cable Crunches', 'Kneeling Cable Crunch'] },
  { file: 'russian-twist', names: ['Russian Twists', 'Weighted Russian Twist'] },
]

/** Lower-case, drop punctuation and spaces, and singularise so "Calf Raises" matches "calf raise". */
function canonical(name: string): string {
  const flat = name.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (/(ch|sh|x|z|ss)es$/.test(flat)) return flat.slice(0, -2)
  if (/s$/.test(flat) && !/ss$/.test(flat)) return flat.slice(0, -1)
  return flat
}

const BY_NAME = new Map<string, string>()
for (const { file, names } of ILLUSTRATIONS) {
  for (const name of names) BY_NAME.set(canonical(name), `${BASE}/${file}.jpg`)
}

/** URL of the illustration for an exercise name, or null when there is none. */
export function exerciseIllustration(name: string): string | null {
  return BY_NAME.get(canonical(name)) ?? null
}
