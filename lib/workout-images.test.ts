import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { coversFor, planCovers, workoutCover, type WorkoutImageCatalog } from './workout-images'
import type { ProgramDocument } from './program-json/types'

const catalog = JSON.parse(readFileSync('public/workout-images.json', 'utf8')) as WorkoutImageCatalog

/** A plan with one workout per day, Monday onwards. Keys are w0, w1, … */
function plan(...names: string[]): Pick<ProgramDocument, 'schedule' | 'workouts'> {
  const day = (index: number) => names[index] ?? 'Rest'
  return {
    schedule: { day1: day(0), day2: day(1), day3: day(2), day4: day(3), day5: day(4), day6: day(5), day7: day(6) },
    workouts: Object.fromEntries(names.map((name, index) => [`w${index}`, { name, exercises: [] }])),
  }
}

describe('coversFor', () => {
  it.each([
    ['Push A', '/images/push.jpg'],
    ['Pull', '/images/pull.jpg'],
    ['Lower B', '/images/legs.jpg'],
    ['Upper A', '/images/push.jpg'],
    ['Upper B', '/images/pull.jpg'],
    ['Shoulders', '/images/shoulders.jpg'],
    ['Core', '/images/abs.jpg'],
  ])('starts with the main image for %s', (name, cover) => {
    expect(coversFor(catalog, name)[0]).toBe(cover)
  })

  it('treats full body as its own kind, not as a misspelt "pull"', () => {
    expect(coversFor(catalog, 'Full Body A')).toContain('/images/legs.jpg')
    expect(coversFor(catalog, 'Full Body A')).toContain('/images/push.jpg')
  })

  it('falls back to the drawable when a rule has no covers', () => {
    const old = { default: 'push', minScore: 0.45, images: [{ drawable: 'legs' }] }
    expect(coversFor(old, 'Legs')).toEqual(['/images/legs.jpg'])
    expect(coversFor(old, 'Zumba')).toEqual(['/images/push.jpg'])
  })

  it('only lists files that exist', () => {
    const all = [...(catalog.defaultCovers ?? []), ...catalog.images.flatMap((rule) => rule.covers ?? [])]
    for (const cover of all) expect(existsSync(`public${cover}`), cover).toBe(true)
  })
})

describe('planCovers', () => {
  it.each([
    [['Full Body A', 'Full Body B', 'Full Body C']],
    [['Upper A', 'Lower A', 'Upper B', 'Lower B']],
    [['Upper A', 'Lower A', 'Push', 'Pull', 'Legs']],
    [['Push A', 'Pull A', 'Legs A', 'Push B', 'Pull B', 'Legs B']],
    [['Workout 1', 'Workout 2', 'Workout 3']],
  ])('gives every workout in %j a different cover', (names) => {
    expect(new Set(planCovers(catalog, plan(...names)).values()).size).toBe(names.length)
  })

  it('does not depend on the order the workouts were saved in', () => {
    const saved = plan('Full Body A', 'Full Body B', 'Full Body C')
    const reordered = { ...saved, workouts: Object.fromEntries(Object.entries(saved.workouts).reverse()) }
    expect(Object.fromEntries(planCovers(catalog, reordered))).toEqual(Object.fromEntries(planCovers(catalog, saved)))
  })

  it('repeats covers evenly once they run out', () => {
    const one = { default: 'push', minScore: 0.45, images: [{ drawable: 'legs', covers: ['a', 'b'] }] }
    expect([...planCovers(one, plan('Legs A', 'Legs B', 'Legs C', 'Legs D')).values()]).toEqual(['a', 'b', 'a', 'b'])
  })
})

describe('workoutCover', () => {
  const week = plan('Full Body A', 'Full Body B', 'Full Body C')

  it("shows today's schedule label with the same cover as its workout", () => {
    expect(workoutCover(catalog, week, 'Full Body B + Run')).toBe(workoutCover(catalog, week, 'Full Body B', 'w1'))
    expect(workoutCover(catalog, week, 'Full Body B + Run')).not.toBe(workoutCover(catalog, week, 'Full Body A'))
  })

  it('picks the longest matching name', () => {
    const both = plan('Push', 'Push B')
    expect(workoutCover(catalog, both, 'Push B')).toBe(planCovers(catalog, both).get('w1'))
  })

  it('goes by name alone for a label that is not in the plan', () => {
    expect(workoutCover(catalog, week, 'Legs')).toBe('/images/legs.jpg')
  })
})
