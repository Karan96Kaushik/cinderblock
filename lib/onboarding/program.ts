import { createProgramTemplate } from '@/lib/program-json/template'
import type { ProgramDocument } from '@/lib/program-json'
import { applyPlanGuidance, needsCaution } from '../coach-skills/plan-guidance'
import { getSplitTemplate } from './splits'
import { resolveTrainingDays, buildAthleteProfile } from './resolver'
import type { BcaHints, OnboardingAnswers, ResolvedSlot } from './types'

function slotToExercise(slot: ResolvedSlot) {
  return {
    name: slot.exercise.name,
    sets: slot.sets,
    reps: slot.exercise.reps,
    duration: slot.exercise.duration,
    muscles: [...slot.exercise.muscles],
    notes: [...slot.exercise.notes],
  }
}

export function buildProgramFromOnboarding(
  answers: OnboardingAnswers,
  bca?: BcaHints,
): ProgramDocument {
  const profile = buildAthleteProfile(answers, bca)
  const usePpl = profile.daysPerWeek >= 3 && (profile.experience !== 'beginner' || profile.daysPerWeek >= 5)
  const split = getSplitTemplate(profile.daysPerWeek, usePpl)
  const scheduleDays = split.scheduleForDays[profile.daysPerWeek] ?? [
    'Training',
    'Rest',
    'Rest',
    'Rest',
    'Rest',
    'Rest',
    'Rest',
  ]

  const trainingDays = resolveTrainingDays(answers, bca)
  const workouts: ProgramDocument['workouts'] = {}
  for (const day of trainingDays) {
    workouts[day.dayKey] = {
      name: day.dayLabel,
      exercises: day.slots.map(slotToExercise),
    }
  }

  const goals: string[] = []
  const notes = profile.notes.trim()
  if (notes) goals.push(notes)
  if (profile.goal === 'fat_loss') goals.push('Reduce body fat while keeping strength')
  else if (profile.goal === 'muscle_gain') goals.push('Build muscle and strength')
  else if (profile.goal === 'recomp') goals.push('Recomposition: lean mass up, fat down')
  else goals.push('Build consistent gym habit', 'Progressive overload')

  const globalNotes = [
    'Warm up 5–10 minutes before lifting.',
    'Rest 2–3 min between compounds, 60–90 s on isolation.',
  ]
  if (notes) globalNotes.push(`Injuries, preferences, or goals: ${notes}`)
  if (profile.injuryFlags.length) {
    globalNotes.push(`Train around: ${profile.injuryFlags.join(', ')} — stop if pain spikes.`)
  }

  const program = createProgramTemplate({
    name: `Custom ${split.label} (${profile.daysPerWeek}d)`,
    version: '1.0',
    goal: goals,
    schedule: {
      day1: scheduleDays[0] ?? 'Rest',
      day2: scheduleDays[1] ?? 'Rest',
      day3: scheduleDays[2] ?? 'Rest',
      day4: scheduleDays[3] ?? 'Rest',
      day5: scheduleDays[4] ?? 'Rest',
      day6: scheduleDays[5] ?? 'Rest',
      day7: scheduleDays[6] ?? 'Rest',
    },
    globalNotes,
    workouts,
    successMetrics: ['Hit scheduled days', 'Log sets and reps each session'],
  })
  return applyPlanGuidance(
    program,
    needsCaution({ ...profile, injured: profile.injuryFlags.length > 0 }),
  )
}