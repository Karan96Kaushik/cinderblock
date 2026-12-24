import { describe, expect, it } from 'vitest'
import { buildCoachContext } from '../../amplify/functions/ai-chat/prompts'
import { AI_CHAT_MAX_PROFILE_CONTEXT_CHARS } from '../ai-chat/parse-sentinels'
import type { V2ProfileRow } from '../v2/database.types'
import {
  applyProfileUpdate,
  buildProfileCoachContext,
  effectiveProfileUpdate,
  isLastingProfileUpdate,
  EMPTY_PROFILE,
  normalizeProfileUpdate,
  PROFILE_NOTES_MAX,
  profileFromOnboarding,
  profileFromRow,
  profileToColumns,
  WEEKDAYS,
  type TrainingProfile,
} from './training-profile'

const NOW = new Date('2026-12-24T12:00:00Z')
const profile: TrainingProfile = {
  daysPerWeek: 4,
  preferredDays: ['mon', 'thu'],
  equipment: 'both',
  experience: 'some',
  sex: 'F',
  birthYear: 1990,
  notes: 'Sore left knee\nPrefer dumbbells',
}

describe('database columns', () => {
  it.each(['machines', 'free_weights', 'both', null] as const)('round-trips equipment %s', (equipment) => {
    const full = { ...profile, equipment }
    expect(profileFromRow(profileToColumns(full) as V2ProfileRow)).toEqual(full)
  })

  it('writes only the patched columns and keeps other metadata', () => {
    expect(profileToColumns({ daysPerWeek: 3 })).toEqual({ training_days_per_week: 3 })
    expect(profileToColumns({ preferredDays: ['sat'] }, { other: 1 })).toEqual({
      metadata: { other: 1, preferred_days: ['sat'] },
    })
  })
})

describe('onboarding answers', () => {
  const answers = { daysPerWeek: 5, experience: 'beginner', equipment: 'machines', notes: ' ' } as const
  it('leaves unanswered questions out', () => {
    expect(profileFromOnboarding(answers, NOW)).toEqual({
      daysPerWeek: 5, experience: 'beginner', equipment: 'machines',
    })
  })
  it('maps age, sex and notes', () => {
    expect(
      profileFromOnboarding({ ...answers, age: 30, sex: 'male', notes: 'Bad knee' }, NOW),
    ).toMatchObject({ birthYear: 1996, sex: 'M', notes: 'Bad knee' })
  })
})

describe('coach context', () => {
  it('lists what is saved', () => {
    const text = buildProfileCoachContext(profile, NOW)
    for (const part of ['per week: 4', 'Monday, Thursday', 'Full gym', 'about 36', '- Sore left knee']) {
      expect(text).toContain(part)
    }
    expect(buildProfileCoachContext(EMPTY_PROFILE)).toBe('Nothing saved yet.')
  })

  it('fits the limit the Lambda cuts at', () => {
    const full = { ...profile, preferredDays: [...WEEKDAYS], notes: 'a\n'.repeat(PROFILE_NOTES_MAX / 2) }
    expect(buildProfileCoachContext(full, NOW).length).toBeLessThan(AI_CHAT_MAX_PROFILE_CONTEXT_CHARS)
  })

  it('reaches the coach, and is left out when it could not be read', () => {
    const base = { runningSummary: '', programJson: null, recentTurns: [], newMessage: 'Hi' }
    expect(buildCoachContext({ ...base, profile: 'Equipment: Full gym' })).toContain('Saved profile:\nEquipment')
    expect(buildCoachContext({ ...base, profile: null })).not.toContain('Saved profile')
  })
})

describe('lasting facts only', () => {
  const lasting = (message: string, quote = message, mark = 'yes') =>
    isLastingProfileUpdate({ quote, lasting: mark, addNote: 'x' }, message)

  it.each([
    ['I have a slipped disc, can I deadlift?', 'I have a slipped disc'],
    ['I’ve got a bad knee.', "I've got a bad knee"],
    ['From today I can only train three days a week', undefined],
    ['Skip legs today. I hate burpees!', 'I hate burpees'],
  ])('accepts %s', (message, quote) => expect(lasting(message, quote)).toBe(true))

  it.each([
    ['I only have dumbbells today', 'I only have dumbbells'],
    ['This week I can train twice', 'I can train twice'],
    ["I'm travelling, so bodyweight only", 'bodyweight only'],
  ])('rejects the one-off "%s" even when the quote hides it', (message, quote) =>
    expect(lasting(message, quote)).toBe(false))

  it('rejects doubt, words the user never said, and a missing quote', () => {
    expect(lasting('I like rows', 'I like rows', 'unsure')).toBe(false)
    expect(lasting('Swap bench for dumbbells', 'I prefer dumbbells')).toBe(false)
    expect(lasting('I like rows', '')).toBe(false)
    expect(isLastingProfileUpdate(null, 'Hi')).toBe(false)
  })
})

describe('suggested updates', () => {
  it('drops unusable values instead of failing', () => {
    expect(
      normalizeProfileUpdate({
        addNote: '- Sore  shoulder', removeNote: null, daysPerWeek: 9, preferredDays: ['sun', 'x', 'mon'],
        equipment: 'rocks', experience: null,
      }),
    ).toEqual({ addNote: 'Sore shoulder', preferredDays: ['mon', 'sun'] })
    expect(normalizeProfileUpdate({ addNote: ' ', preferredDays: [] })).toBeUndefined()
    expect(normalizeProfileUpdate(null)).toBeUndefined()
  })

  it('ignores what the profile already says and notes it does not have', () => {
    expect(
      effectiveProfileUpdate(profile, {
        addNote: 'sore left KNEE', removeNote: 'Hates squats', daysPerWeek: 4, equipment: 'both',
      }),
    ).toBeNull()
  })

  it('replaces a note and leaves the others', () => {
    expect(
      applyProfileUpdate(profile, { removeNote: 'sore left knee', addNote: 'Knee is fine now', daysPerWeek: 3 }),
    ).toEqual({ daysPerWeek: 3, notes: 'Prefer dumbbells\nKnee is fine now' })
  })

  it('refuses to overflow the notes', () => {
    const full = { ...profile, notes: 'a'.repeat(PROFILE_NOTES_MAX) }
    expect(() => applyProfileUpdate(full, { addNote: 'More' })).toThrow(/full/)
  })
})
