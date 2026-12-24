import { z } from 'zod'
import {
  EQUIPMENT_OPTIONS,
  EXPERIENCE_LEVELS,
  normalizeProfileUpdate,
  WEEKDAYS,
} from '../profile/training-profile'
import { COACH_CHIP_ACTIONS, normalizeChips } from './chips'

export const COACH_SAY_MAX = 240

export const COACH_INTENTS = ['question', 'information', 'edit', 'restructure'] as const
export type CoachIntent = (typeof COACH_INTENTS)[number]

export const planChangeOpSchema = z.object({
  op: z.enum(['swap', 'set', 'add', 'remove', 'schedule']),
  workout: z.string().min(1),
  exercise: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  sets: z.number().int().positive().optional(),
  reps: z.string().optional(),
  duration: z.string().optional(),
  seconds: z.string().optional(),
  muscles: z.array(z.string()).optional(),
  reason: z.string().min(1),
  day: z.enum(['day1', 'day2', 'day3', 'day4', 'day5', 'day6', 'day7']).optional(),
  scheduleWorkout: z.string().optional(),
})

export type PlanChangeOp = z.infer<typeof planChangeOpSchema>

export const coachClarificationSchema = z.object({
  question: z.string().min(1),
  options: z.array(z.string().min(1)).min(2).max(6),
})

export const COACH_REQUEST_KINDS = [
  'exercise_count',
  'trained_together',
  'own_day',
  'other',
] as const

/** Something the user spelled out, in a form the app can check the plan against. */
export const coachRequestSchema = z.object({
  kind: z.enum(COACH_REQUEST_KINDS),
  workout: z.string().optional(),
  muscles: z.array(z.string()),
  min: z.number().int().nonnegative().optional(),
  max: z.number().int().nonnegative().optional(),
})

export type CoachRequest = z.infer<typeof coachRequestSchema>

export const coachConcernSchema = z.object({
  advice: z.string().min(1),
  alternative: z.string().optional(),
})

export const coachReplySchema = z.object({
  /** Missing on replies from older Lambdas. */
  intent: z.enum(COACH_INTENTS).optional(),
  requests: z.array(coachRequestSchema).optional(),
  concern: coachConcernSchema.optional(),
  say: z.string().max(COACH_SAY_MAX),
  detail: z.string().optional(),
  runningSummary: z.string().optional(),
  /** A lasting fact worth saving to the user's profile, if they agree. */
  profileUpdate: z
    .object({
      addNote: z.string().optional(),
      removeNote: z.string().optional(),
      daysPerWeek: z.number().int().min(1).max(7).optional(),
      preferredDays: z.array(z.enum(WEEKDAYS)).optional(),
      equipment: z.enum(EQUIPMENT_OPTIONS).optional(),
      experience: z.enum(EXPERIENCE_LEVELS).optional(),
    })
    .optional(),
  changes: z.array(planChangeOpSchema),
  chips: z
    .array(z.object({ label: z.string().min(1), action: z.enum(COACH_CHIP_ACTIONS) }))
    .max(4),
  needsClarification: coachClarificationSchema.optional(),
})

export type CoachReply = z.infer<typeof coachReplySchema>

export function parseCoachReply(raw: unknown): CoachReply {
  return coachReplySchema.parse(raw)
}

function nullableString(description: string) {
  return { type: ['string', 'null'] as const, description }
}

/**
 * JSON Schema for Vertex strict structured output. Property order matters: the model
 * writes fields in this order, so it classifies and plans before listing edits, and only
 * then writes the message describing them. `plan` is working space and is dropped on parse.
 */
export const coachReplyJsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    intent: {
      type: 'string',
      enum: [...COACH_INTENTS],
      description:
        'question: asks for an answer or advice. information: tells you something without asking for anything. edit: wants specific or general tweaks. restructure: wants the week or split rebuilt.',
    },
    requests: {
      type: 'array',
      description:
        'Everything the user explicitly asked for about exercise counts and muscle pairings, still standing in this conversation. Counts are final totals per session, not how many to add. Empty when there are none.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          kind: {
            type: 'string',
            enum: [...COACH_REQUEST_KINDS],
            description:
              'exercise_count: muscles + min/max (no muscles = whole session). trained_together: muscles that share a session. own_day: muscles that get a session to themselves.',
          },
          workout: nullableString('Workout it applies to, if they named one.'),
          muscles: { type: 'array', items: { type: 'string' } },
          min: { type: ['integer', 'null'] },
          max: { type: ['integer', 'null'] },
        },
        required: ['kind', 'workout', 'muscles', 'min', 'max'],
      },
    },
    plan: {
      type: ['string', 'null'],
      description:
        'Private working notes, at most 2 sentences: which workouts and exercises to touch and why. Never shown to the user.',
    },
    changes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          op: { type: 'string', enum: ['swap', 'set', 'add', 'remove', 'schedule'] },
          workout: { type: 'string', description: 'Workout key in program.workouts, e.g. upperA.' },
          exercise: nullableString('Exercise name for set/add/remove.'),
          from: nullableString('Current exercise name for swap.'),
          to: nullableString('New exercise name for swap.'),
          sets: { type: ['integer', 'null'] },
          reps: nullableString('Reps prescription, e.g. 8-10.'),
          duration: nullableString('Duration prescription.'),
          seconds: nullableString('Hold seconds per set.'),
          muscles: {
            type: ['array', 'null'],
            items: { type: 'string' },
          },
          reason: { type: 'string', description: 'Brief reason for UI diff card.' },
          day: {
            type: ['string', 'null'],
            enum: ['day1', 'day2', 'day3', 'day4', 'day5', 'day6', 'day7', null],
          },
          scheduleWorkout: {
            type: ['string', 'null'],
            description: 'For schedule op: workout name or Rest for that day.',
          },
        },
        required: [
          'op',
          'workout',
          'exercise',
          'from',
          'to',
          'sets',
          'reps',
          'duration',
          'seconds',
          'muscles',
          'reason',
          'day',
          'scheduleWorkout',
        ],
      },
    },
    concern: {
      type: ['object', 'null'],
      additionalProperties: false,
      description: 'Only when you have a real reservation about something the user asked for and you did it anyway.',
      properties: {
        advice: {
          type: 'string',
          description: 'One calm sentence: the practical trade-off. No alarm, no description of edits.',
        },
        alternative: nullableString(
          'A different option as a short request the user could send, at most 40 characters, e.g. "Use 4 chest exercises".',
        ),
      },
      required: ['advice', 'alternative'],
    },
    say: {
      type: 'string',
      description:
        'Short user-facing reply, at most 240 characters, 1–2 sentences. When changes is not empty the app replaces this with a summary of the applied edits.',
    },
    detail: {
      type: ['string', 'null'],
      description: 'Optional explanation shown behind a Why? expander: reasons, trade-offs and answers. Never restates edits.',
    },
    runningSummary: {
      type: ['string', 'null'],
      description: 'One-paragraph durable constraints and decisions for future turns.',
    },
    profileUpdate: {
      type: ['object', 'null'],
      additionalProperties: false,
      description:
        'Null for almost every message. Only for a lasting fact the user plainly stated about themselves that their saved profile lacks or contradicts.',
      properties: {
        quote: { type: 'string', description: "The user's exact words stating the fact, copied from the new message." },
        lasting: {
          type: 'string',
          enum: ['yes', 'no', 'unsure'],
          description: 'Do those words alone show this will still be true in a few months?',
        },
        addNote: nullableString('Injury, preference or goal to add, at most 200 characters.'),
        removeNote: nullableString('Saved note that is out of date, copied word for word.'),
        daysPerWeek: { type: ['integer', 'null'] },
        preferredDays: {
          type: ['array', 'null'],
          description: 'The full list of weekdays they like to train on.',
          items: { type: 'string', enum: [...WEEKDAYS] },
        },
        equipment: { type: ['string', 'null'], enum: [...EQUIPMENT_OPTIONS, null] },
        experience: { type: ['string', 'null'], enum: [...EXPERIENCE_LEVELS, null] },
      },
      required: ['quote', 'lasting', 'addNote', 'removeNote', 'daysPerWeek', 'preferredDays', 'equipment', 'experience'],
    },
    chips: {
      type: 'array',
      description:
        '2–4 short next-step suggestions. action "send" sends the label as the next user message; "save" and "view_plan" run that app action directly.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          label: { type: 'string', description: 'At most 4 words, sentence case.' },
          action: { type: 'string', enum: [...COACH_CHIP_ACTIONS] },
        },
        required: ['label', 'action'],
      },
    },
    needsClarification: {
      type: ['object', 'null'],
      additionalProperties: false,
      properties: {
        question: { type: 'string' },
        options: {
          type: 'array',
          items: { type: 'string' },
          minItems: 2,
          maxItems: 6,
        },
      },
      required: ['question', 'options'],
    },
  },
  required: [
    'intent',
    'requests',
    'plan',
    'changes',
    'concern',
    'say',
    'detail',
    'runningSummary',
    'profileUpdate',
    'chips',
    'needsClarification',
  ],
} as const

function withoutNulls(value: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== null && item !== undefined),
  )
}

/** Strip null placeholders from strict-schema output before Zod parse. */
export function normalizeCoachReplyDraft(raw: Record<string, unknown>): unknown {
  const changes = Array.isArray(raw.changes)
    ? raw.changes.map((item) => {
        if (!item || typeof item !== 'object') return item
        const row = item as Record<string, unknown>
        const cleaned: Record<string, unknown> = {}
        for (const [key, value] of Object.entries(row)) {
          if (value === null || value === undefined) continue
          if (key === 'muscles' && Array.isArray(value) && value.length === 0) continue
          cleaned[key] = value
        }
        // A schedule op acts on a day, so the model often leaves its workout blank.
        if (cleaned.op === 'schedule' && !String(cleaned.workout ?? '').trim()) {
          cleaned.workout = cleaned.scheduleWorkout ?? cleaned.to ?? 'schedule'
        }
        return cleaned
      })
    : []

  const clarification =
    raw.needsClarification && typeof raw.needsClarification === 'object'
      ? raw.needsClarification
      : undefined

  return {
    intent: raw.intent ?? undefined,
    requests: Array.isArray(raw.requests)
      ? raw.requests.map((item) => (item && typeof item === 'object' ? withoutNulls(item) : item))
      : undefined,
    concern:
      raw.concern && typeof raw.concern === 'object' ? withoutNulls(raw.concern) : undefined,
    say: raw.say ?? '',
    detail: raw.detail === null ? undefined : raw.detail,
    runningSummary: raw.runningSummary === null ? undefined : raw.runningSummary,
    profileUpdate: normalizeProfileUpdate(raw.profileUpdate),
    changes,
    chips: normalizeChips(raw.chips),
    needsClarification: clarification,
  }
}