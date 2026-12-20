import { describe, expect, it } from 'vitest'
import { buildStarterPlan } from '@/lib/onboarding/starter-plan'
import {
  buildContextStarters,
  buildStarters,
  parseCoachEntryContext,
  planExercises,
  todaysWorkout,
} from './starters'
import { inferChipAction, normalizeChips } from './chips'
import { normalizeCoachReplyDraft, parseCoachReply } from './coach-reply'

const plan = () => buildStarterPlan(() => 0).program

// 2026-12-07 is a Monday.
const monday = new Date('2026-12-07T09:00:00')

describe('coach starters', () => {
  it('maps Monday to day1', () => {
    const p = plan()
    const expected = /^rest$/i.test(p.schedule.day1) ? null : p.schedule.day1
    expect(todaysWorkout(p, monday)).toBe(expected)
  })

  it('offers a rest-day starter instead of a walkthrough on rest days', () => {
    const p = plan()
    p.schedule.day1 = 'Rest'
    const ids = buildStarters(p, monday).map((s) => s.id)
    expect(ids).toContain('rest-day')
    expect(ids).not.toContain('walkthrough')
  })

  it('swap starter lists plan exercises and names the workout', () => {
    const p = plan()
    const swap = buildStarters(p, monday).find((s) => s.id === 'swap')!
    const [first] = planExercises(p)
    expect(swap.steps[0].options).toContain(first.name)
    const message = swap.compose([first.name, "I don't have the kit"])
    expect(message).toContain(first.name)
    expect(message).toContain(first.workout)
    expect(message).toContain("i don't have the kit")
  })

  it('days starter never offers the current day count', () => {
    const p = plan()
    const current = Object.values(p.schedule).filter((d) => !/^rest$/i.test(d)).length
    const days = buildStarters(p, monday).find((s) => s.id === 'days')!
    expect(days.steps[0].options).not.toContain(String(current))
  })

  it('exercise context starters include the last session when known', () => {
    const [, weight] = buildContextStarters({
      kind: 'exercise',
      exercise: 'Lat Pulldown',
      lastSession: '40kg × 10, 40kg × 9',
    })
    expect(weight.compose([])).toContain('40kg × 10')
    const [, first] = buildContextStarters({ kind: 'exercise', exercise: 'Lat Pulldown' })
    expect(first.compose([])).toContain('first time')
  })

  it('parses router state defensively', () => {
    expect(parseCoachEntryContext(null)).toBeNull()
    expect(parseCoachEntryContext({ coach: { kind: 'exercise' } })).toBeNull()
    expect(parseCoachEntryContext({ coach: { kind: 'after_workout', workout: 'Upper A', skipped: 2 } })).toEqual({
      kind: 'after_workout',
      workout: 'Upper A',
      skipped: 2,
    })
  })
})

describe('coach chips', () => {
  it('infers actions from plain labels', () => {
    expect(inferChipAction('Save plan')).toBe('save')
    // Undo lives on each edit, so suggestions to undo are dropped.
    expect(normalizeChips([{ label: 'Undo that', action: 'revert' }, 'Save plan'])).toEqual([
      { label: 'Save plan', action: 'save' },
    ])
    expect(inferChipAction('View plan')).toBe('view_plan')
    expect(inferChipAction('Swap bench press')).toBe('send')
    expect(inferChipAction('Saving tips for travel')).toBe('send')
  })

  it('accepts strings and objects, dedupes and caps at 4', () => {
    const chips = normalizeChips([
      'Save plan',
      { label: 'Swap squat', action: 'send' },
      { label: 'save plan', action: 'save' },
      { label: 'View plan', action: 'bogus' },
      'Make it shorter',
      'One too many',
    ])
    expect(chips).toEqual([
      { label: 'Save plan', action: 'save' },
      { label: 'Swap squat', action: 'send' },
      { label: 'View plan', action: 'view_plan' },
      { label: 'Make it shorter', action: 'send' },
    ])
  })

  it('normalised model output passes the reply schema', () => {
    const reply = parseCoachReply(
      normalizeCoachReplyDraft({
        say: 'Done.',
        detail: null,
        runningSummary: null,
        changes: [],
        chips: [{ label: 'Save plan', action: 'save' }, 'Swap squat'],
        needsClarification: null,
      }),
    )
    expect(reply.chips.map((c) => c.action)).toEqual(['save', 'send'])
  })
})

describe('after-scan coach entry', () => {
  it('asks for a comparison when there are earlier scans', () => {
    const [progress] = buildContextStarters({ kind: 'after_scan', scanCount: 3 })
    expect(progress.label).toBe('How am I progressing?')
    expect(progress.compose([])).toContain('Compare it with my earlier scans')
  })

  it('asks about a first scan without promising a trend', () => {
    const [progress] = buildContextStarters({ kind: 'after_scan', scanCount: 1 })
    expect(progress.label).toBe('What does my scan say?')
    expect(progress.compose([])).toContain('first body scan')
  })

  it('reads after-scan router state defensively', () => {
    expect(parseCoachEntryContext({ coach: { kind: 'after_scan', scanCount: 2, autoAsk: true } })).toEqual({
      kind: 'after_scan',
      scanCount: 2,
      autoAsk: true,
    })
    expect(parseCoachEntryContext({ coach: { kind: 'after_scan', scanCount: 'lots', autoAsk: 'yes' } })).toEqual({
      kind: 'after_scan',
      scanCount: 1,
      autoAsk: false,
    })
  })
})
