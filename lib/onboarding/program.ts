import { createProgramTemplate } from '@/lib/program-json/template'
import type { ProgramDocument } from '@/lib/program-json'
import { getSplitTemplate } from './splits'
import { resolveAllWorkoutSlots, buildAthleteProfile } from './resolver'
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

function workoutTitle(key: string): string {
  const labels: Record<string, string> = {
    fullBodyA: 'Full body A',
    fullBodyB: 'Full body B',
    fullBodyC: 'Full body C',
    upperA: 'Upper A',
    upperB: 'Upper B',
    lowerA: 'Lower A',
    lowerB: 'Lower B',
    push: 'Push',
    pushB: 'Push B',
    pull: 'Pull',
    pullB: 'Pull B',
    legs: 'Legs',
    legsB: 'Legs B',
  }
  return labels[key] ?? key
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

  const allSlots = resolveAllWorkoutSlots(answers, bca)
  const workouts: ProgramDocument['workouts'] = {}
  for (const [key, slots] of Object.entries(allSlots)) {
    workouts[key] = {
      name: workoutTitle(key),
      exercises: slots.map(slotToExercise),
    }
  }

  const goals: string[] = []
  if (profile.goal === 'fat_loss') goals.push('Reduce body fat while keeping strength')
  else if (profile.goal === 'muscle_gain') goals.push('Build muscle and strength')
  else if (profile.goal === 'recomp') goals.push('Recomposition: lean mass up, fat down')
  else goals.push('Build consistent gym habit', 'Progressive overload')

  const globalNotes = [
    'Warm up 5–10 minutes before lifting.',
    'Leave 1–2 reps in reserve on compounds unless noted.',
    'Rest 2–3 min between compounds, 60–90 s on isolation.',
  ]
  if (profile.injuryFlags.length) {
    globalNotes.push(`Train around: ${profile.injuryFlags.join(', ')} — stop if pain spikes.`)
  }

  const exampleExercise = Object.values(workouts)[0]?.exercises[0]?.name ?? 'Main lift'

  return createProgramTemplate({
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
    progression: {
      method: 'Double progression',
      example: {
        exercise: exampleExercise,
        week1: ['Sets at lower rep range'],
        week2: ['Sets at top of rep range'],
        week3: ['Add smallest load increase'],
        nextStep: 'Repeat double progression',
      },
    },
    weeks: {
      'week1-2': ['Learn movements', 'Leave 2 RIR'],
      'week3-6': ['Push top of rep ranges', 'Add load when all sets clear'],
    },
    workouts,
    successMetrics: ['Hit scheduled days', 'Log sets and reps each session'],
  })
}