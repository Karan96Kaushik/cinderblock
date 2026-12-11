import { existsSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { exerciseIllustration, exerciseArt, FRAME_SLUGS } from './exercise-images'

describe('exerciseIllustration', () => {
  it('matches names regardless of case, punctuation and plurals', () => {
    expect(exerciseIllustration('Push-Ups')).toBe('/exercises/illustrations/push-up.jpg')
    expect(exerciseIllustration('push up')).toBe('/exercises/illustrations/push-up.jpg')
    expect(exerciseIllustration('Calf Raises')).toBe('/exercises/illustrations/standing-calf-raise.jpg')
    expect(exerciseIllustration('Cable Crunch')).toBe('/exercises/illustrations/cable-crunch.jpg')
    expect(exerciseIllustration('Russian Twist')).toBe('/exercises/illustrations/russian-twist.jpg')
    expect(exerciseIllustration('Cable Row')).toBe('/exercises/illustrations/seated-row.jpg')
    expect(exerciseIllustration('Row Machine')).toBe('/exercises/illustrations/seated-row.jpg')
  })

  it('matches the newer barbell row, Romanian deadlift and hanging leg raise images', () => {
    expect(exerciseIllustration('Bent-Over Barbell Row')).toBe('/exercises/illustrations/bent-over-barbell-row.jpg')
    expect(exerciseIllustration('Romanian Deadlift')).toBe('/exercises/illustrations/romanian-deadlift.jpg')
    expect(exerciseIllustration('RDL')).toBe('/exercises/illustrations/romanian-deadlift.jpg')
    expect(exerciseIllustration('Hanging Leg Raises')).toBe('/exercises/illustrations/hanging-leg-raise.jpg')
  })

  it('does not match a different exercise', () => {
    expect(exerciseIllustration('Incline Dumbbell Bicep Curl')).toBeNull()
    expect(exerciseIllustration('Dumbbell Row')).toBeNull()
    expect(exerciseIllustration('Leg Press')).toBeNull()
  })

  it('points at files that exist', () => {
    const names = [
      'Lat Pulldown', 'Push-Ups', 'Seated Row', 'Bent-Over Barbell Row', 'Dumbbell Bicep Curls',
      'Romanian Deadlift', 'Hanging Leg Raise', 'Walking Lunges', 'Calf Raises', 'Cable Fly',
      'Cable Crunches', 'Russian Twists',
    ]
    for (const name of names) {
      const url = exerciseIllustration(name)
      expect(url, name).not.toBeNull()
      expect(existsSync(`public${url}`), url ?? name).toBe(true)
    }
  })
})

describe('exerciseArt', () => {
  it('prefers the illustration when both an illustration and frames exist', () => {
    expect(exerciseArt('Push-Ups', 'push_up')).toEqual({ kind: 'still', src: '/exercises/illustrations/push-up.jpg' })
    expect(exerciseArt('Cable Row', 'seated_cable_row')).toEqual({ kind: 'still', src: '/exercises/illustrations/seated-row.jpg' })
  })

  it('uses frames when there is no illustration but the frames exist on disk', () => {
    expect(exerciseArt('Goblet Squat', 'goblet_squat')).toEqual({
      kind: 'frames',
      srcs: ['/exercises/goblet_squat/0.jpg', '/exercises/goblet_squat/1.jpg'],
    })
  })

  it('finds frames by catalogue name when no slug is given', () => {
    expect(exerciseArt('Plank')).toEqual({
      kind: 'frames',
      srcs: ['/exercises/front_plank/0.jpg', '/exercises/front_plank/1.jpg'],
    })
  })

  it('returns null when there is neither an illustration nor frames', () => {
    expect(exerciseArt('Leg Press', 'leg_press')).toBeNull()
    expect(exerciseArt('Mystery Machine')).toBeNull()
  })
})

describe('FRAME_SLUGS', () => {
  it('lists exactly the frame folders on disk', () => {
    const onDisk = readdirSync('public/exercises', { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== 'illustrations')
      .map((entry) => entry.name)
      .sort()
    expect([...FRAME_SLUGS].sort()).toEqual(onDisk)
  })
})
