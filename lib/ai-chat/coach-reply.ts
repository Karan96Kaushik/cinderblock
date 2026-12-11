import { z } from 'zod'
import { COACH_CHIP_ACTIONS, normalizeChips } from './chips'

export const COACH_SAY_MAX = 240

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

export const coachReplySchema = z.object({
  say: z.string().max(COACH_SAY_MAX),
  detail: z.string().optional(),
  runningSummary: z.string().optional(),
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

/** JSON Schema for Vertex strict structured output. */
export const coachReplyJsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    say: {
      type: 'string',
      description: 'Short user-facing reply, at most 240 characters, 1–2 sentences.',
    },
    detail: {
      type: ['string', 'null'],
      description: 'Optional longer explanation shown behind a Why? expander.',
    },
    runningSummary: {
      type: ['string', 'null'],
      description: 'One-paragraph durable constraints and decisions for future turns.',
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
    chips: {
      type: 'array',
      description:
        '2–4 short next-step suggestions. action "send" sends the label as the next user message; "save", "revert" and "view_plan" run that app action directly.',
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
  required: ['say', 'detail', 'runningSummary', 'changes', 'chips', 'needsClarification'],
} as const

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
        return cleaned
      })
    : []

  const clarification =
    raw.needsClarification && typeof raw.needsClarification === 'object'
      ? raw.needsClarification
      : undefined

  return {
    say: raw.say ?? '',
    detail: raw.detail === null ? undefined : raw.detail,
    runningSummary: raw.runningSummary === null ? undefined : raw.runningSummary,
    changes,
    chips: normalizeChips(raw.chips),
    needsClarification: clarification,
  }
}