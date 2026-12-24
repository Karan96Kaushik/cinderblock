import type { EquipmentPreference, ExperienceLevel, OnboardingAnswers } from '../onboarding/types'
import type { V2ProfileRow } from '../v2/database.types'

/** Kept free of browser and `@/` imports: the ai-chat Lambda bundles this file. */

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type Weekday = (typeof WEEKDAYS)[number]

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
}

export const EXPERIENCE_LEVELS = ['beginner', 'some', 'experienced'] as const
export const EXPERIENCE_LABELS: Record<ExperienceLevel, string> = {
  beginner: 'Beginner',
  some: 'Some experience',
  experienced: 'Experienced',
}

export const EQUIPMENT_OPTIONS = ['machines', 'free_weights', 'both'] as const
export const EQUIPMENT_LABELS: Record<EquipmentPreference, string> = {
  machines: 'Mostly machines',
  free_weights: 'Free weights',
  both: 'Full gym',
}

export const PROFILE_NOTES_MAX = 1000
export const PROFILE_NOTE_LINE_MAX = 200

/** What the coach should always know about someone. Null means they have not said. */
export type TrainingProfile = {
  daysPerWeek: number | null
  preferredDays: Weekday[]
  equipment: EquipmentPreference | null
  experience: ExperienceLevel | null
  sex: V2ProfileRow['sex']
  birthYear: number | null
  /** Injuries, preferences and goals, one per line. */
  notes: string
}

export const EMPTY_PROFILE: TrainingProfile = {
  daysPerWeek: null,
  preferredDays: [],
  equipment: null,
  experience: null,
  sex: null,
  birthYear: null,
  notes: '',
}

/** Known weekdays only, Monday first, no repeats. */
export function toWeekdays(value: unknown): Weekday[] {
  return Array.isArray(value) ? WEEKDAYS.filter((day) => value.includes(day)) : []
}

function oneOf<T extends string>(options: readonly T[], value: unknown): T | null {
  return options.includes(value as T) ? (value as T) : null
}

function equipmentFromColumn(tags: string[] | null | undefined): EquipmentPreference | null {
  const machines = tags?.includes('machines') ?? false
  const free = tags?.includes('free_weights') ?? false
  if (machines && free) return 'both'
  return machines ? 'machines' : free ? 'free_weights' : null
}

export function profileFromRow(row: V2ProfileRow): TrainingProfile {
  return {
    daysPerWeek: row.training_days_per_week,
    preferredDays: toWeekdays(row.metadata?.preferred_days),
    equipment: equipmentFromColumn(row.equipment),
    experience: row.experience,
    sex: row.sex,
    birthYear: row.birth_year,
    notes: row.notes ?? '',
  }
}

/** Only the columns in the patch. `metadata` is merged so other keys in it survive. */
export function profileToColumns(
  patch: Partial<TrainingProfile>,
  metadata: Record<string, unknown> = {},
): Partial<V2ProfileRow> {
  const row: Partial<V2ProfileRow> = {}
  if (patch.daysPerWeek !== undefined) row.training_days_per_week = patch.daysPerWeek
  if (patch.equipment !== undefined) {
    row.equipment =
      patch.equipment === 'both'
        ? ['machines', 'free_weights']
        : patch.equipment
          ? [patch.equipment]
          : []
  }
  if (patch.experience !== undefined) row.experience = patch.experience
  if (patch.sex !== undefined) row.sex = patch.sex
  if (patch.birthYear !== undefined) row.birth_year = patch.birthYear
  if (patch.notes !== undefined) row.notes = patch.notes.trim() || null
  if (patch.preferredDays !== undefined) {
    row.metadata = { ...metadata, preferred_days: patch.preferredDays }
  }
  return row
}

/** Blank answers are left out so they never wipe something already saved. */
export function profileFromOnboarding(
  answers: OnboardingAnswers,
  now: Date = new Date(),
): Partial<TrainingProfile> {
  const patch: Partial<TrainingProfile> = {
    daysPerWeek: answers.daysPerWeek,
    equipment: answers.equipment,
    experience: answers.experience,
  }
  if (answers.sex) patch.sex = answers.sex === 'male' ? 'M' : answers.sex === 'female' ? 'F' : 'other'
  if (answers.age) patch.birthYear = now.getFullYear() - answers.age
  const notes = answers.notes.trim().slice(0, PROFILE_NOTES_MAX)
  if (notes) patch.notes = notes
  return patch
}

function dayNames(days: Weekday[]): string {
  return days.map((day) => WEEKDAY_LABELS[day]).join(', ')
}

function noteLines(notes: string): string[] {
  return notes
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

/** Plain-text profile sent to the coach with every message. */
export function buildProfileCoachContext(profile: TrainingProfile, now: Date = new Date()): string {
  const lines: string[] = []
  if (profile.daysPerWeek) lines.push(`Training days per week: ${profile.daysPerWeek}`)
  if (profile.preferredDays.length) lines.push(`Preferred days: ${dayNames(profile.preferredDays)}`)
  if (profile.equipment) lines.push(`Equipment: ${EQUIPMENT_LABELS[profile.equipment]}`)
  if (profile.experience) lines.push(`Experience: ${EXPERIENCE_LABELS[profile.experience]}`)
  if (profile.birthYear) lines.push(`Age: about ${now.getFullYear() - profile.birthYear}`)
  if (profile.sex === 'M' || profile.sex === 'F') {
    lines.push(`Sex assigned at birth: ${profile.sex === 'M' ? 'male' : 'female'}`)
  }
  const notes = noteLines(profile.notes)
  if (notes.length) {
    lines.push('Injuries, preferences and goals (one note per line):', ...notes.map((n) => `- ${n}`))
  }
  return lines.length ? lines.join('\n') : 'Nothing saved yet.'
}

/** A change to the profile the coach suggests. Nothing is saved until the user confirms it. */
export type ProfileUpdate = {
  addNote?: string
  /** An existing note, word for word. */
  removeNote?: string
  daysPerWeek?: number
  preferredDays?: Weekday[]
  equipment?: EquipmentPreference
  experience?: ExperienceLevel
}

/** Reads the model's suggestion, dropping anything unusable so it can never sink the reply. */
export function normalizeProfileUpdate(raw: unknown): ProfileUpdate | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const value = raw as Record<string, unknown>
  const text = (item: unknown) =>
    typeof item === 'string' ? item.replace(/\s+/g, ' ').trim().replace(/^- /, '') : ''

  const update: ProfileUpdate = {}
  const addNote = text(value.addNote)
  if (addNote && addNote.length <= PROFILE_NOTE_LINE_MAX) update.addNote = addNote
  const removeNote = text(value.removeNote)
  if (removeNote) update.removeNote = removeNote
  const days = value.daysPerWeek
  if (typeof days === 'number' && Number.isInteger(days) && days >= 1 && days <= 7) {
    update.daysPerWeek = days
  }
  const preferredDays = toWeekdays(value.preferredDays)
  if (preferredDays.length) update.preferredDays = preferredDays
  const equipment = oneOf(EQUIPMENT_OPTIONS, value.equipment)
  if (equipment) update.equipment = equipment
  const experience = oneOf(EXPERIENCE_LEVELS, value.experience)
  if (experience) update.experience = experience
  return Object.keys(update).length ? update : undefined
}

/** Wording that ties a statement to the moment rather than to the person. */
const ONE_OFF =
  /(?<!\b(?:from|starting|as of) )\b(?:today|tonight|tomorrow|yesterday|right now|at the moment|this (?:time|once|morning|afternoon|evening|week|weekend|month|session|workout)|next (?:week|session|workout)|(?:just|only) once|for now|one[- ]off|on holiday|on vacation|travell?ing)\b/i

const plainText = (text: string) =>
  text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase()

/**
 * Second check on the model's suggestion: it must be marked as lasting and quote the user's own
 * words, and the sentence quoted must not be about the moment. A missed fact costs little, since
 * the user can add it in Settings, but a wrong one shapes every later chat.
 */
export function isLastingProfileUpdate(raw: unknown, userMessage: string): boolean {
  if (!raw || typeof raw !== 'object') return false
  const { quote, lasting } = raw as { quote?: unknown; lasting?: unknown }
  if (lasting !== 'yes' || typeof quote !== 'string') return false
  const message = plainText(userMessage)
  const said = plainText(quote).replace(/^["'.… ]+|["'.!?… ]+$/g, '')
  const start = message.indexOf(said)
  if (said.length < 3 || start < 0) return false
  // Read the whole sentence, in case the quote leaves out its "today".
  const before = message.slice(0, start).split(/[.!?] /).pop()!
  const after = message.slice(start + said.length).split(/[.!?](?: |$)/)[0]!
  return !ONE_OFF.test(before + said + after)
}

const sameNote = (a: string, b: string) =>
  a.replace(/\s+/g, ' ').toLowerCase() === b.replace(/\s+/g, ' ').toLowerCase()

/** The parts of a suggestion that would really change this profile, or null when none would. */
export function effectiveProfileUpdate(
  profile: TrainingProfile,
  update: ProfileUpdate,
): ProfileUpdate | null {
  const notes = noteLines(profile.notes)
  const next: ProfileUpdate = {}
  if (update.addNote && !notes.some((note) => sameNote(note, update.addNote!))) {
    next.addNote = update.addNote
  }
  if (update.removeNote) {
    const held = notes.find((note) => sameNote(note, update.removeNote!))
    if (held && !(update.addNote && sameNote(held, update.addNote))) next.removeNote = held
  }
  if (update.daysPerWeek && update.daysPerWeek !== profile.daysPerWeek) {
    next.daysPerWeek = update.daysPerWeek
  }
  if (update.preferredDays && update.preferredDays.join() !== profile.preferredDays.join()) {
    next.preferredDays = update.preferredDays
  }
  if (update.equipment && update.equipment !== profile.equipment) next.equipment = update.equipment
  if (update.experience && update.experience !== profile.experience) {
    next.experience = update.experience
  }
  return Object.keys(next).length ? next : null
}

export function applyProfileUpdate(
  profile: TrainingProfile,
  update: ProfileUpdate,
): Partial<TrainingProfile> {
  const { addNote, removeNote, ...fields } = effectiveProfileUpdate(profile, update) ?? {}
  if (!addNote && !removeNote) return fields
  const notes = noteLines(profile.notes).filter((note) => note !== removeNote)
  if (addNote) notes.push(addNote)
  const joined = notes.join('\n')
  if (joined.length > PROFILE_NOTES_MAX) {
    throw new Error('Your profile notes are full. Shorten them in Settings, then try again.')
  }
  return { ...fields, notes: joined }
}

/** What the suggestion card lists. */
export function describeProfileUpdate(update: ProfileUpdate): string[] {
  const lines: string[] = []
  if (update.removeNote) lines.push(`Remove note: ${update.removeNote}`)
  if (update.addNote) lines.push(`Add note: ${update.addNote}`)
  if (update.daysPerWeek) lines.push(`Days per week: ${update.daysPerWeek}`)
  if (update.preferredDays) lines.push(`Preferred days: ${dayNames(update.preferredDays)}`)
  if (update.equipment) lines.push(`Equipment: ${EQUIPMENT_LABELS[update.equipment]}`)
  if (update.experience) lines.push(`Experience: ${EXPERIENCE_LABELS[update.experience]}`)
  return lines
}
