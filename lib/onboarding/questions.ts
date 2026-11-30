import type {
  BcaHints,
  EquipmentPreference,
  ExperienceLevel,
  OnboardingAnswers,
  Sex,
} from './types'

export type McqOption<T extends string | number> = {
  value: T
  label: string
  description?: string
}

export type OnboardingQuestionId =
  | 'daysPerWeek'
  | 'age'
  | 'sex'
  | 'experience'
  | 'equipment'
  | 'notes'

export type OnboardingQuestion =
  | {
      id: 'daysPerWeek'
      prompt: string
      subtitle?: string
      options: McqOption<OnboardingAnswers['daysPerWeek']>[]
    }
  | {
      id: 'age'
      prompt: string
      subtitle?: string
      kind: 'number'
      min: number
      max: number
    }
  | {
      id: 'sex'
      prompt: string
      subtitle?: string
      options: McqOption<Sex>[]
    }
  | {
      id: 'experience'
      prompt: string
      options: McqOption<ExperienceLevel>[]
    }
  | {
      id: 'equipment'
      prompt: string
      options: McqOption<EquipmentPreference>[]
    }
  | {
      id: 'notes'
      prompt: string
      subtitle?: string
      kind: 'textarea'
      placeholder: string
    }

/** Mirrors Android SetupScreen / SetupLogic question set (6 prompts). */
export const BASE_ONBOARDING_QUESTIONS: OnboardingQuestion[] = [
  {
    id: 'daysPerWeek',
    prompt: 'How many days per week can you train?',
    subtitle: 'We match your split to this schedule.',
    options: [
      { value: 2, label: '2 days', description: 'Full body A / B' },
      { value: 3, label: '3 days', description: 'Full body or push–pull–legs' },
      { value: 4, label: '4 days', description: 'Upper / lower' },
      { value: 5, label: '5 days', description: 'Upper–lower + PPL' },
      { value: 6, label: '6 days', description: 'PPL twice' },
    ],
  },
  {
    id: 'age',
    prompt: 'How old are you?',
    kind: 'number',
    min: 14,
    max: 99,
  },
  {
    id: 'sex',
    prompt: 'Sex assigned at birth',
    subtitle: 'Used only for recovery and volume defaults.',
    options: [
      { value: 'male', label: 'Male' },
      { value: 'female', label: 'Female' },
      { value: 'other', label: 'Prefer not to say' },
    ],
  },
  {
    id: 'experience',
    prompt: 'Training experience',
    options: [
      { value: 'beginner', label: 'Beginner', description: 'New to the gym or < 6 months' },
      { value: 'some', label: 'Some experience', description: '6–24 months consistent' },
      { value: 'experienced', label: 'Experienced', description: '2+ years structured lifting' },
    ],
  },
  {
    id: 'equipment',
    prompt: 'What equipment do you have?',
    options: [
      { value: 'machines', label: 'Mostly machines', description: 'Gym machines, cables' },
      { value: 'free_weights', label: 'Free weights', description: 'Dumbbells, barbells, benches' },
      { value: 'both', label: 'Full gym', description: 'Machines and free weights' },
    ],
  },
  {
    id: 'notes',
    prompt: 'Injuries, preferences, or goals',
    subtitle: 'Optional — we avoid aggravating moves when you mention them.',
    kind: 'textarea',
    placeholder: 'e.g. sore left knee, prefer dumbbells, want fat loss',
  },
]

const BCA_SKIP_IDS = new Set<OnboardingQuestionId>(['age', 'sex'])

export function questionsForFlow(bca?: BcaHints | null): OnboardingQuestion[] {
  const hasAge = typeof bca?.age === 'number'
  const hasSex = !!bca?.sex
  if (!hasAge && !hasSex) return BASE_ONBOARDING_QUESTIONS

  return BASE_ONBOARDING_QUESTIONS.filter((q) => {
    if (hasAge && q.id === 'age') return false
    if (hasSex && q.id === 'sex') return false
    return true
  })
}

export function defaultAnswers(partial?: Partial<OnboardingAnswers>): OnboardingAnswers {
  return {
    daysPerWeek: 4,
    experience: 'some',
    equipment: 'both',
    notes: '',
    ...partial,
  }
}

export function mergeBcaIntoAnswers(
  answers: OnboardingAnswers,
  bca?: BcaHints,
): OnboardingAnswers {
  if (!bca) return answers
  return {
    ...answers,
    age: answers.age ?? bca.age,
    sex: answers.sex ?? bca.sex,
  }
}