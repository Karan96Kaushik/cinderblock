import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { exerciseIllustration } from './exercise-images'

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

  it('does not match a different exercise', () => {
    expect(exerciseIllustration('Incline Dumbbell Bicep Curl')).toBeNull()
    expect(exerciseIllustration('Leg Press')).toBeNull()
  })

  it('points at files that exist', () => {
    const names = ['Lat Pulldown', 'Push-Ups', 'Seated Row', 'Dumbbell Bicep Curls', 'Walking Lunges', 'Calf Raises', 'Cable Fly', 'Cable Crunches', 'Russian Twists']
    for (const name of names) {
      const url = exerciseIllustration(name)
      expect(url, name).not.toBeNull()
      expect(existsSync(`public${url}`), url ?? name).toBe(true)
    }
  })
})
