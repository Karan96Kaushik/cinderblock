import type { MovementPattern } from './types'

export type SplitDaySlot = {
  slotId: string
  pattern: MovementPattern
  label: string
  /** Catalogue swapGroups this slot is for. Without it, the slot takes a compound, never an accessory. */
  groups?: string[]
  /** Pattern to use when nothing fits the first one, e.g. a row when pull-ups are too hard. */
  fallback?: MovementPattern
}

export type SplitTemplate = {
  key: string
  label: string
  /** Which workout day we show in the live preview (first primary lift day). */
  previewDayId: string
  previewDayLabel: string
  slots: SplitDaySlot[]
  workoutKeys: string[]
  scheduleForDays: Record<number, string[]>
}

const FULL_BODY_SLOTS: SplitDaySlot[] = [
  { slotId: 'sq-1', pattern: 'squat', label: 'Squat pattern' },
  { slotId: 'hp-1', pattern: 'h-push', label: 'Horizontal push' },
  { slotId: 'vp-1', pattern: 'v-pull', label: 'Vertical pull', fallback: 'h-pull' },
  { slotId: 'hg-1', pattern: 'hinge', label: 'Hinge' },
  { slotId: 'vp-2', pattern: 'v-push', label: 'Vertical push' },
  { slotId: 'lu-1', pattern: 'lunge', label: 'Single-leg' },
  { slotId: 'co-1', pattern: 'core', label: 'Core' },
  { slotId: 'cd-1', pattern: 'conditioning', label: 'Finisher' },
]

const UPPER_SLOTS: SplitDaySlot[] = [
  { slotId: 'hp-1', pattern: 'h-push', label: 'Horizontal push' },
  { slotId: 'hp-2', pattern: 'h-pull', label: 'Horizontal pull' },
  { slotId: 'vp-1', pattern: 'v-push', label: 'Vertical push' },
  { slotId: 'vp-2', pattern: 'v-pull', label: 'Vertical pull', fallback: 'h-pull' },
  { slotId: 'ar-1', pattern: 'h-pull', label: 'Rear delts', groups: ['rear_delt'] },
  { slotId: 'co-1', pattern: 'core', label: 'Core' },
]

const LOWER_SLOTS: SplitDaySlot[] = [
  { slotId: 'sq-1', pattern: 'squat', label: 'Squat' },
  { slotId: 'hg-1', pattern: 'hinge', label: 'Hinge' },
  { slotId: 'lu-1', pattern: 'lunge', label: 'Lunge / split squat' },
  { slotId: 'hc-1', pattern: 'hinge', label: 'Leg curl', groups: ['ham_iso'] },
  { slotId: 'co-1', pattern: 'core', label: 'Core' },
  { slotId: 'cd-1', pattern: 'conditioning', label: 'Conditioning' },
  { slotId: 'ca-1', pattern: 'carry', label: 'Carries / calves' },
]

const PPL_PUSH: SplitDaySlot[] = [
  { slotId: 'hp-1', pattern: 'h-push', label: 'Chest press' },
  { slotId: 'vp-1', pattern: 'v-push', label: 'Shoulder press' },
  { slotId: 'hp-2', pattern: 'h-push', label: 'Incline / fly', groups: ['incline_press', 'chest_fly'] },
  { slotId: 'vp-2', pattern: 'v-push', label: 'Lateral raise', groups: ['lateral_raise'] },
  { slotId: 'ar-1', pattern: 'h-push', label: 'Triceps', groups: ['triceps'] },
  { slotId: 'co-1', pattern: 'core', label: 'Core' },
]

const PPL_PULL: SplitDaySlot[] = [
  { slotId: 'vp-2', pattern: 'v-pull', label: 'Lat vertical pull', fallback: 'h-pull' },
  { slotId: 'hp-3', pattern: 'h-pull', label: 'Row' },
  { slotId: 'hp-4', pattern: 'h-pull', label: 'Rear delts', groups: ['rear_delt'] },
  { slotId: 'ar-2', pattern: 'h-pull', label: 'Biceps', groups: ['biceps'] },
  { slotId: 'co-1', pattern: 'core', label: 'Core' },
]

const PPL_LEGS: SplitDaySlot[] = [
  { slotId: 'sq-1', pattern: 'squat', label: 'Squat' },
  { slotId: 'hg-1', pattern: 'hinge', label: 'RDL / hinge' },
  { slotId: 'lu-1', pattern: 'lunge', label: 'Split squat' },
  { slotId: 'hc-1', pattern: 'hinge', label: 'Leg curl', groups: ['ham_iso'] },
  { slotId: 'ca-1', pattern: 'carry', label: 'Calves' },
  { slotId: 'co-1', pattern: 'core', label: 'Core' },
  { slotId: 'cd-1', pattern: 'conditioning', label: 'Finisher' },
]

function restSchedule(trainingDays: string[]): string[] {
  const week = ['Rest', 'Rest', 'Rest', 'Rest', 'Rest', 'Rest', 'Rest']
  const indices =
    trainingDays.length === 2
      ? [0, 3]
      : trainingDays.length === 3
        ? [0, 2, 4]
        : trainingDays.length === 4
          ? [0, 1, 3, 4]
          : trainingDays.length === 5
            ? [0, 1, 2, 4, 5]
            : [0, 1, 2, 3, 4, 5]

  trainingDays.forEach((label, i) => {
    week[indices[i] ?? i] = label
  })
  return week
}

/** Training-day labels in workoutKeys order (rest days omitted). */
export function trainingDayPlan(
  split: SplitTemplate,
  daysPerWeek: number,
): { key: string; label: string }[] {
  const week = split.scheduleForDays[daysPerWeek] ?? []
  const labels = week.filter((label) => !/^rest$/i.test(label.trim()))
  return split.workoutKeys.map((key, index) => ({
    key,
    label: labels[index] ?? key,
  }))
}

export function getSplitTemplate(daysPerWeek: number, usePpl: boolean): SplitTemplate {
  if (daysPerWeek <= 2) {
    const workouts = ['fullBodyA', 'fullBodyB']
    return {
      key: 'full-body-ab',
      label: 'Full body A / B',
      previewDayId: 'fullBodyA',
      previewDayLabel: 'Full body A',
      slots: FULL_BODY_SLOTS,
      workoutKeys: workouts,
      scheduleForDays: {
        2: restSchedule(['Full body A', 'Full body B']),
      },
    }
  }

  if (daysPerWeek === 3 && !usePpl) {
    return {
      key: 'full-body-3',
      label: 'Full body × 3',
      previewDayId: 'fullBodyA',
      previewDayLabel: 'Full body A',
      slots: FULL_BODY_SLOTS,
      workoutKeys: ['fullBodyA', 'fullBodyB', 'fullBodyC'],
      scheduleForDays: {
        3: restSchedule(['Full body A', 'Full body B', 'Full body C']),
      },
    }
  }

  if (daysPerWeek === 4) {
    return {
      key: 'upper-lower',
      label: 'Upper / lower',
      previewDayId: 'upperA',
      previewDayLabel: 'Upper A',
      slots: UPPER_SLOTS,
      workoutKeys: ['upperA', 'lowerA', 'upperB', 'lowerB'],
      scheduleForDays: {
        4: restSchedule(['Upper A', 'Lower A', 'Upper B', 'Lower B']),
      },
    }
  }

  if (daysPerWeek === 5) {
    return {
      key: 'ul-ppl',
      label: 'Upper–lower + PPL',
      previewDayId: 'upperA',
      previewDayLabel: 'Upper A',
      slots: UPPER_SLOTS,
      workoutKeys: ['upperA', 'lowerA', 'push', 'pull', 'legs'],
      scheduleForDays: {
        5: restSchedule(['Upper A', 'Lower A', 'Push', 'Pull', 'Legs']),
      },
    }
  }

  if (daysPerWeek >= 6) {
    return {
      key: 'ppl-2x',
      label: 'Push / pull / legs × 2',
      previewDayId: 'push',
      previewDayLabel: 'Push A',
      slots: PPL_PUSH,
      workoutKeys: ['push', 'pull', 'legs', 'pushB', 'pullB', 'legsB'],
      scheduleForDays: {
        6: restSchedule(['Push A', 'Pull A', 'Legs A', 'Push B', 'Pull B', 'Legs B']),
      },
    }
  }

  return {
    key: 'ppl',
    label: 'Push / pull / legs',
    previewDayId: 'push',
    previewDayLabel: 'Push',
    slots: PPL_PUSH,
    workoutKeys: ['push', 'pull', 'legs'],
    scheduleForDays: {
      3: restSchedule(['Push', 'Pull', 'Legs']),
    },
  }
}

export function slotsForWorkoutKey(key: string): SplitDaySlot[] {
  if (key.startsWith('fullBody')) return FULL_BODY_SLOTS
  if (key.startsWith('upper')) return UPPER_SLOTS
  if (key.startsWith('lower')) return LOWER_SLOTS
  if (key.startsWith('push')) return PPL_PUSH
  if (key.startsWith('pull')) return PPL_PULL
  if (key.startsWith('legs')) return PPL_LEGS
  return FULL_BODY_SLOTS
}