import { beforeEach, describe, expect, it, vi } from 'vitest'
import { requestCoachReply } from '../../amplify/functions/ai-chat/agent'
import type { VertexClient } from '../vertex/client'
import { createProgramTemplate } from '../program-json'
import type { ProgramDocument } from '../program-json'
import { applyPlanChangeOps } from './apply-plan-ops'
import { evaluateCoachReply, noteOutcome, presentCoachReply } from './coach-outcome'
import type { PlanChangeOp } from './coach-reply'

const exercise = (name: string) => ({ name, sets: 3, reps: '8-12', muscles: [], notes: [] })
const swap = (workout: string, from: string, to: string): PlanChangeOp => ({
  op: 'swap',
  workout,
  from,
  to,
  reason: 'test',
})

let program: ProgramDocument
beforeEach(() => {
  program = createProgramTemplate({ name: 'PPL' })
  program.workouts = {
    pushA: {
      name: 'Push A',
      exercises: [exercise('Dumbbell Shoulder Press'), exercise('Lateral Raises')],
    },
  }
})

const names = (p: ProgramDocument) => p.workouts.pushA!.exercises.map((ex) => ex.name)
const evaluate = (userMessage: string, reply: Parameters<typeof evaluateCoachReply>[0]['reply']) =>
  evaluateCoachReply({ mode: 'discuss', userMessage, program, reply })

describe('applyPlanChangeOps name matching', () => {
  it('accepts a display name for the workout and a singular exercise name', () => {
    const result = applyPlanChangeOps(program, [
      swap('Push A', 'dumbbell shoulder press', 'Barbell Bench Press'),
      swap('push-a', 'Lateral Raise', 'Skullcrushers'),
    ])
    expect(result.ok && names(result.program)).toEqual(['Barbell Bench Press', 'Skullcrushers'])
    expect(result.ok && Object.keys(result.program.workouts)).toEqual(['pushA'])
  })

  it('refuses to guess between ambiguous or partial names', () => {
    program.workouts.pushA2 = { name: 'Push A', exercises: [] }
    expect(applyPlanChangeOps(program, [swap('Push A', 'Lateral Raises', 'X')]).ok).toBe(false)
    expect(applyPlanChangeOps(program, [swap('pushA', 'Shoulder Press', 'X')]).ok).toBe(false)
  })

  it('creates a workout on add and stores its display name in the schedule', () => {
    const result = applyPlanChangeOps(program, [
      { op: 'add', workout: 'Upper', exercise: 'Row', reason: 'test' },
      { op: 'schedule', workout: 'Upper', day: 'day1', scheduleWorkout: 'upper', reason: 'test' },
      { op: 'schedule', workout: 'pushA', day: 'day2', scheduleWorkout: 'pushA', reason: 'test' },
    ])
    expect(result.ok && result.program.schedule).toMatchObject({ day1: 'Upper', day2: 'Push A' })
  })
})

describe('evaluateCoachReply', () => {
  const schedule: PlanChangeOp[] = [
    { op: 'schedule', workout: 'pushA', day: 'day4', scheduleWorkout: 'Rest', reason: 'test' },
  ]

  it.each(['Restructure my plan around rest', 'Reorganise my week'])(
    'applies "%s", with or without an intent',
    (message) => {
      expect(evaluate(message, { changes: schedule }).status).toBe('applied')
      expect(evaluate(message, { intent: 'restructure', changes: schedule }).status).toBe('applied')
    },
  )

  it('rejects edits on a question and edits that do not exist', () => {
    expect(evaluate('Why this split?', { intent: 'question', changes: schedule })).toEqual({
      status: 'needs_confirmation',
      about: 'question',
      isQuestion: true,
    })
    const missing = evaluate('Change it', { intent: 'edit', changes: [swap('pushA', 'Dips', 'Row')] })
    expect(missing).toMatchObject({ status: 'rejected', stage: 'apply' })
    expect(missing.status === 'rejected' && missing.reason).toContain('Lateral Raises')
  })

  it('flags an edit reply that lists no edits', () => {
    expect(evaluate('Make it harder', { intent: 'edit', changes: [] }).status).toBe('missing_changes')
    expect(evaluate('Why?', { intent: 'question', changes: [] }).status).toBe('no_changes')
  })

  it('never repeats the success claim for a rejected edit', () => {
    const outcome = { status: 'rejected', stage: 'apply', reason: 'Not found.' } as const
    const shown = presentCoachReply(outcome, { say: "I've updated your routine" }, program)
    expect(noteOutcome(shown, outcome)).not.toContain('updated your routine')
    expect(shown.content).toContain('nothing in your plan was changed')
  })
})

describe('requestCoachReply correction', () => {
  const raw = (changes: PlanChangeOp[]) => ({
    content: JSON.stringify({
      intent: 'edit', plan: 'private', changes, say: 'Drafted.', detail: null,
      runningSummary: null, chips: [], needsClarification: null,
    }),
  })
  const ask = (chatCompletion: ReturnType<typeof vi.fn>) =>
    requestCoachReply({
      client: { chatCompletion } as unknown as VertexClient,
      mode: 'discuss',
      userPayload: 'payload',
      userMessage: 'Change my push day',
      programJson: JSON.stringify(program),
    })
  const good = [swap('pushA', 'Lateral Raises', 'Skullcrushers')]
  const bad = [swap('pushA', 'Dips', 'Skullcrushers')]

  it('makes one call when the edits work, and drops the private plan', async () => {
    const chat = vi.fn().mockResolvedValue(raw(good))
    const result = await ask(chat)
    expect(chat).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ outcome: 'applied', retried: false })
    expect(result.reply).not.toHaveProperty('plan')
  })

  it('sends the error back once and uses the corrected reply', async () => {
    const chat = vi.fn().mockResolvedValueOnce(raw(bad)).mockResolvedValueOnce(raw(good))
    const result = await ask(chat)
    expect(chat.mock.calls[1]![0].messages[1].content).toContain('"Dips" not found in Push A. Exercises there')
    expect(result).toMatchObject({ outcome: 'applied', retried: true, reply: { changes: good } })
  })

  it('stops after one retry, and survives the retry failing', async () => {
    const stillBad = vi.fn().mockResolvedValue(raw(bad))
    expect(await ask(stillBad)).toMatchObject({ outcome: 'rejected', retried: true })
    expect(stillBad).toHaveBeenCalledTimes(2)

    const throws = vi.fn().mockResolvedValueOnce(raw(bad)).mockRejectedValueOnce(new Error('503'))
    expect(await ask(throws)).toMatchObject({ outcome: 'rejected', reply: { changes: bad } })
  })
})
