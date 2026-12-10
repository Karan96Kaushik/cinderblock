/**
 * Shared contract for the onboarding plan coach (client + ai-onboarding-plan Lambda).
 * Relative imports only: this file is bundled into the Lambda.
 *
 * Two stages:
 * - revise: a fast Flash model adjusts the current draft after each answer.
 * - review: a Pro model audits the finished draft once onboarding completes.
 */
import { coachPatchSchema, PATCH_RULES } from './coach-patch'
import type { ProgramDocument } from '../program-json/types'
import type { BcaHints, OnboardingAnswers } from './types'
import type { ExerciseEditsSummary } from './exercise-edits'

export type OnboardingCoachStage = 'revise' | 'review'

export type OnboardingAnswerKey = keyof OnboardingAnswers

export type OnboardingCoachRequest = {
  stage: OnboardingCoachStage
  /** Only fields the athlete has actually answered (no defaults). */
  answers: Partial<OnboardingAnswers>
  /** The answer that triggered this revision (revise stage). */
  lastAnswered?: OnboardingAnswerKey | 'bca' | null
  bca?: BcaHints | null
  /** Exercises the athlete removed or replaced by hand. Never bring them back. */
  exerciseEdits?: ExerciseEditsSummary | null
  plan: ProgramDocument
}

export type OnboardingCoachSuccess = {
  ok: true
  plan: ProgramDocument
  headline: string
  changes: string[]
  model: string
}

export type OnboardingCoachFailure = {
  ok: false
  error: string
  reason?: string
}

export type OnboardingCoachResponse = OnboardingCoachSuccess | OnboardingCoachFailure

/**
 * Model output: a short explanation plus only the edits to make. The Lambda applies
 * the edits to the draft and returns the full plan, so the client contract is unchanged.
 */
export const onboardingCoachSchema = {
  type: 'object',
  properties: {
    headline: {
      type: 'string',
      description: 'One short sentence (max 90 chars) telling the athlete what you changed and why.',
    },
    changes: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 4 concrete edits, each under 80 chars. Empty if nothing changed.',
    },
    edits: coachPatchSchema,
  },
  required: ['headline', 'changes', 'edits'],
  additionalProperties: false,
} as const

export const ONBOARDING_COACH_MAX_PLAN_CHARS = 40_000

const SHARED_RULES = `Program JSON conventions (must follow exactly):
- Exercise "sets" is a positive integer. "reps" is a range string like "8-12"; use null only for timed holds, which set "duration" (e.g. "30-45 seconds").
- "muscles" and "notes" are non-empty arrays of short strings. "seconds" and "refVideo" are null unless already present.
- Workout "key" values are short camelCase ids, unique per workout (e.g. "upperA").
- schedule.day1..day7 is Monday..Sunday. Each value is exactly a workout "name" or "Rest".
- Every workout must appear in the schedule at least once; the number of non-Rest days equals the athlete's days per week when known.
- Use common, gym-standard exercise names (e.g. "Goblet Squat", "Lat Pulldown").
- Respect injuries: remove or substitute movements that load an injured joint, and say so in a note.
- Respect equipment: machines-only athletes get machine/cable options; free-weight athletes get dumbbell/barbell/bodyweight options.

${PATCH_RULES}`

export const ONBOARDING_REVISE_CONTEXT = `You are Cinderblock's onboarding coach. An athlete is answering setup questions one at a time while watching their training plan change live.
After each answer you receive the current draft plan and everything answered so far. Revise the draft so it fits every answer.
Make the smallest set of edits that fully reflects the new answer; keep exercises that still fit so the plan feels stable.
Unanswered fields are unknown: do not guess them, keep the draft's existing choices for them.
Your headline speaks to the athlete in second person, British English, upbeat and specific (e.g. "Moved to an upper/lower split for your 4 days").
${SHARED_RULES}
Return only JSON matching the schema.`

export const ONBOARDING_REVIEW_CONTEXT = `You are Cinderblock's head coach reviewing a training plan a junior coach drafted live during onboarding.
Audit it against the athlete's full profile: weekly volume per muscle group, push/pull and knee/hip balance, recovery between sessions hitting the same muscles, exercise order (compounds first), injury and equipment constraints, suitability for their experience, and alignment with their goal.
Fix any real problems. If the plan is already sound, return every edit field empty and say so.
Your headline speaks to the athlete in second person, British English, and summarises the review in one sentence.
List each fix in "changes"; leave "changes" empty when nothing needed fixing.
${SHARED_RULES}
Return only JSON matching the schema.`

const ANSWER_LABELS: Record<OnboardingAnswerKey, string> = {
  daysPerWeek: 'Training days per week',
  age: 'Age',
  sex: 'Sex',
  experience: 'Experience',
  equipment: 'Equipment',
  notes: 'Injuries, preferences or goals',
  goal: 'Goal',
}

function describeValue(key: OnboardingAnswerKey, value: unknown): string {
  if (key === 'experience') {
    if (value === 'beginner') return 'beginner (new or under 6 months)'
    if (value === 'some') return 'some experience (6-24 months)'
    if (value === 'experienced') return 'experienced (2+ years structured lifting)'
  }
  if (key === 'equipment') {
    if (value === 'machines') return 'mostly machines and cables'
    if (value === 'free_weights') return 'free weights (dumbbells, barbells, benches)'
    if (value === 'both') return 'full gym (machines and free weights)'
  }
  if (key === 'sex' && value === 'other') return 'prefer not to say'
  if (typeof value === 'string') return value.replace(/_/g, ' ')
  return String(value)
}

export function describeAnswers(answers: Partial<OnboardingAnswers>): string {
  const lines: string[] = []
  for (const key of Object.keys(ANSWER_LABELS) as OnboardingAnswerKey[]) {
    const value = answers[key]
    if (value === undefined || value === null) continue
    if (typeof value === 'string' && !value.trim()) continue
    lines.push(`- ${ANSWER_LABELS[key]}: ${describeValue(key, value)}`)
  }
  return lines.length ? lines.join('\n') : '- (nothing answered yet)'
}

export function describeBca(bca?: BcaHints | null): string {
  if (!bca) return ''
  const lines: string[] = []
  if (bca.age) lines.push(`- Age: ${bca.age}`)
  if (bca.sex) lines.push(`- Sex: ${bca.sex}`)
  if (bca.heightCm) lines.push(`- Height: ${bca.heightCm} cm`)
  if (bca.weightKg) lines.push(`- Weight: ${bca.weightKg} kg`)
  if (typeof bca.pbfPct === 'number') lines.push(`- Body fat: ${bca.pbfPct}%`)
  if (typeof bca.smmKg === 'number') lines.push(`- Skeletal muscle mass: ${bca.smmKg} kg`)
  if (typeof bca.visceralFatLevel === 'number') lines.push(`- Visceral fat level: ${bca.visceralFatLevel}`)
  if (bca.weakSegments?.length) lines.push(`- Lagging segments: ${bca.weakSegments.join(', ')}`)
  if (bca.highTrunkFat) lines.push('- Elevated trunk fat')
  return lines.length ? `Body scan:\n${lines.join('\n')}` : ''
}

export function describeExerciseEdits(edits?: ExerciseEditsSummary | null): string {
  if (!edits || (!edits.removed.length && !edits.replaced.length)) return ''
  const lines: string[] = []
  for (const name of edits.removed) lines.push(`- Removed: ${name}`)
  for (const item of edits.replaced) lines.push(`- Replaced ${item.from} with ${item.to}`)
  return `The athlete edited exercises by hand (they dislike them or lack the equipment). Keep these edits exactly. Never reintroduce a removed or replaced exercise, and do not swap their chosen replacements. If an edit leaves a muscle group under-trained, cover it with a different exercise:\n${lines.join('\n')}`
}

export function buildOnboardingCoachPrompt(request: OnboardingCoachRequest): string {
  const parts: string[] = []
  parts.push(`Athlete answers so far:\n${describeAnswers(request.answers)}`)
  const bca = describeBca(request.bca)
  if (bca) parts.push(bca)
  const edits = describeExerciseEdits(request.exerciseEdits)
  if (edits) parts.push(edits)
  if (request.stage === 'revise' && request.lastAnswered) {
    const label =
      request.lastAnswered === 'bca' ? 'Body scan' : ANSWER_LABELS[request.lastAnswered] ?? request.lastAnswered
    parts.push(`They just answered: ${label}. Revise the draft to reflect it.`)
  }
  parts.push(`Current draft plan (JSON):\n${JSON.stringify(request.plan)}`)
  return parts.join('\n\n')
}
