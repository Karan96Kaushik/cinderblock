import { useState, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { SettingsGroup } from '@/components/settings/rows'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/hooks/use-auth'
import { useTrainingProfile } from '@/hooks/use-training-profile'
import { Haptic } from '@/lib/haptics'
import {
  EQUIPMENT_LABELS,
  EQUIPMENT_OPTIONS,
  EXPERIENCE_LABELS,
  EXPERIENCE_LEVELS,
  PROFILE_NOTES_MAX,
  toWeekdays,
  WEEKDAY_LABELS,
  WEEKDAYS,
  type TrainingProfile,
} from '@/lib/profile/training-profile'
import { cn } from '@/lib/utils'

const SEX_OPTIONS = [
  { value: 'M', label: 'Male' },
  { value: 'F', label: 'Female' },
  { value: 'other', label: 'Prefer not to say' },
] as const

function Choice({
  label,
  ariaLabel,
  pressed,
  onClick,
}: {
  label: string
  ariaLabel?: string
  pressed: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={ariaLabel}
      onClick={onClick}
      data-haptic="selection"
      className={cn(
        'min-h-11 min-w-11 px-3 rounded-lg border font-sans text-sm transition-colors',
        pressed
          ? 'border-neon-orange bg-neon-orange/10 text-neon-orange'
          : 'border-border text-foreground hover:border-neon-orange/40',
      )}
    >
      {label}
    </button>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <SettingsGroup label={label}>
      <div role="group" aria-label={label} className="p-3 flex flex-wrap gap-2">
        {children}
      </div>
    </SettingsGroup>
  )
}

function parseBirthYear(text: string): number | null | 'invalid' {
  if (!text.trim()) return null
  const year = Number(text)
  return Number.isInteger(year) && year >= 1900 && year <= new Date().getFullYear() ? year : 'invalid'
}

/** Only what was edited here, so a change saved elsewhere in the meantime survives. */
function changedFields(before: TrainingProfile, after: TrainingProfile): Partial<TrainingProfile> {
  return Object.fromEntries(
    Object.entries(after).filter(
      ([key, value]) => String(value) !== String(before[key as keyof TrainingProfile]),
    ),
  )
}

function ProfileForm({
  profile,
  onSave,
}: {
  profile: TrainingProfile
  onSave: (patch: Partial<TrainingProfile>) => Promise<void>
}) {
  const [form, setForm] = useState(profile)
  const [birthYear, setBirthYear] = useState(profile.birthYear ? String(profile.birthYear) : '')
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState<string | null>(null)

  const set = (patch: Partial<TrainingProfile>) => {
    setForm((current) => ({ ...current, ...patch }))
    setStatus('idle')
  }

  const save = async () => {
    const year = parseBirthYear(birthYear)
    if (year === 'invalid') {
      setError('Enter your birth year as four digits, for example 1990.')
      return
    }
    setError(null)
    setStatus('saving')
    try {
      await onSave(changedFields(profile, { ...form, birthYear: year }))
      // Edits made while saving are not in it, so leave the button ready for them.
      setStatus((current) => (current === 'saving' ? 'saved' : current))
      Haptic.success()
    } catch {
      setStatus('idle')
      setError('Your profile could not be saved. Check your connection and try again.')
    }
  }

  return (
    <>
      <p className="px-1 font-sans text-sm text-muted-foreground">
        Your coach sees this in every chat. Changing it does not change your current plan.
      </p>

      <Field label="Days per week">
        {[1, 2, 3, 4, 5, 6, 7].map((days) => (
          <Choice
            key={days}
            label={String(days)}
            pressed={form.daysPerWeek === days}
            onClick={() => set({ daysPerWeek: form.daysPerWeek === days ? null : days })}
          />
        ))}
      </Field>

      <Field label="Preferred days">
        {WEEKDAYS.map((day) => {
          const picked = form.preferredDays.includes(day)
          return (
            <Choice
              key={day}
              label={WEEKDAY_LABELS[day].slice(0, 3)}
              ariaLabel={WEEKDAY_LABELS[day]}
              pressed={picked}
              onClick={() =>
                set({
                  preferredDays: picked
                    ? form.preferredDays.filter((item) => item !== day)
                    : toWeekdays([...form.preferredDays, day]),
                })
              }
            />
          )
        })}
      </Field>

      <Field label="Equipment">
        {EQUIPMENT_OPTIONS.map((option) => (
          <Choice
            key={option}
            label={EQUIPMENT_LABELS[option]}
            pressed={form.equipment === option}
            onClick={() => set({ equipment: form.equipment === option ? null : option })}
          />
        ))}
      </Field>

      <Field label="Experience">
        {EXPERIENCE_LEVELS.map((option) => (
          <Choice
            key={option}
            label={EXPERIENCE_LABELS[option]}
            pressed={form.experience === option}
            onClick={() => set({ experience: form.experience === option ? null : option })}
          />
        ))}
      </Field>

      <Field label="Injuries, preferences and goals">
        <Textarea
          value={form.notes}
          maxLength={PROFILE_NOTES_MAX}
          onChange={(event) => set({ notes: event.target.value })}
          aria-label="Injuries, preferences and goals"
          placeholder={'One per line, e.g.\nSore left knee\nPrefer dumbbells'}
          className="min-h-28"
        />
      </Field>

      <Field label="Sex assigned at birth">
        {SEX_OPTIONS.map((option) => (
          <Choice
            key={option.value}
            label={option.label}
            pressed={form.sex === option.value}
            onClick={() => set({ sex: form.sex === option.value ? null : option.value })}
          />
        ))}
      </Field>

      <Field label="Birth year">
        <Input
          value={birthYear}
          inputMode="numeric"
          maxLength={4}
          onChange={(event) => {
            setBirthYear(event.target.value)
            setStatus('idle')
          }}
          aria-label="Birth year"
          placeholder="e.g. 1990"
        />
      </Field>

      {error && (
        <p role="alert" className="px-1 font-sans text-sm text-destructive">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={status === 'saving'}
        onClick={() => void save()}
        className="w-full min-h-12 rounded-lg bg-neon-orange text-primary-foreground font-sans text-sm font-bold disabled:opacity-60"
      >
        {status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : 'Save profile'}
      </button>
    </>
  )
}

export function ProfileScreen() {
  const { isLoading } = useAuth()
  const { userId, profile, failed, retry, save } = useTrainingProfile()

  let body = (
    <div className="py-10 flex justify-center">
      <Loader2 className="w-5 h-5 animate-spin text-neon-orange" aria-label="Loading profile" />
    </div>
  )
  if (!isLoading && !userId) {
    body = (
      <p className="px-1 font-sans text-sm text-muted-foreground">
        Sign in to save a training profile for your coach.
      </p>
    )
  } else if (failed) {
    // An empty form here could overwrite a profile that simply failed to load.
    body = (
      <div className="px-1 space-y-3">
        <p role="alert" className="font-sans text-sm text-foreground">
          Your profile could not be loaded. Check your connection and try again.
        </p>
        <button
          type="button"
          onClick={retry}
          className="min-h-11 px-4 rounded-lg border border-border font-sans text-sm text-foreground hover:border-neon-orange/40"
        >
          Try again
        </button>
      </div>
    )
  } else if (profile) {
    body = <ProfileForm profile={profile} onSave={save} />
  }

  return <div className="max-w-2xl mx-auto px-4 pt-4 pb-28 space-y-4">{body}</div>
}
