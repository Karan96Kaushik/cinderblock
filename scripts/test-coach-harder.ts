/**
 * Live check that "harder" and "easier" change a plan the way a coach would, not only by
 * adding or removing sets. Runs the ai-chat prompt and agent against Vertex on made-up plans.
 *
 * Usage: npx tsx scripts/test-coach-harder.ts
 * Reads GOOGLE_VERTEX_SERVICE_ACCOUNT, or falls back to ./google-service-account.json.
 */
import { existsSync, readFileSync } from 'node:fs'
import { buildCoachContext } from '../amplify/functions/ai-chat/prompts'
import { requestCoachReply } from '../amplify/functions/ai-chat/agent'
import type { CoachReply } from '../lib/ai-chat/coach-reply'
import { describeWeek } from '../lib/ai-chat/coach-summary'
import { programToCoachContext } from '../lib/ai-chat/program-context'
import { buildProgramFromOnboarding } from '../lib/onboarding/program'
import { defaultAnswers } from '../lib/onboarding/questions'
import type { OnboardingAnswers } from '../lib/onboarding/types'
import { buildProfileCoachContext, EMPTY_PROFILE, profileFromOnboarding } from '../lib/profile/training-profile'
import type { ProgramDocument } from '../lib/program-json'
import { describeCost, MeteredVertexClient, summariseCosts } from '../lib/vertex/cost'

if (!process.env.GOOGLE_VERTEX_SERVICE_ACCOUNT && existsSync('google-service-account.json')) {
  process.env.GOOGLE_VERTEX_SERVICE_ACCOUNT = readFileSync('google-service-account.json', 'utf8')
}

type Edit = CoachReply['changes'][number]
type Check = (edits: Edit[], program: ProgramDocument) => string | false
const STARTER = 'My plan feels too easy. Make it more challenging without adding more training days.'

const oldOf = (edit: Edit, program: ProgramDocument) =>
  program.workouts[edit.workout]?.exercises.find((e) => e.name === (edit.exercise ?? edit.from))
const topReps = (reps?: string) => Number(reps?.match(/(\d+)\s*$/)?.[1] ?? NaN)
const lowReps = (reps?: string) => Number(reps?.match(/^\s*(\d+)/)?.[1] ?? NaN)
const addsSets = (edit: Edit, program: ProgramDocument) =>
  edit.op === 'set' && (edit.sets ?? 0) > (oldOf(edit, program)?.sets ?? 0)

/** Each returns what is wrong, or false. */
const varied: Check = (edits, program) => {
  const heavier = edits.some((e) => topReps(e.reps) < topReps(oldOf(e, program)?.reps))
  if (!edits.some((e) => e.op === 'swap')) return 'no harder variations'
  if (!heavier) return 'no heavier rep ranges'
  return edits.filter((e) => addsSets(e, program)).length > edits.length / 3 && 'mostly added sets'
}
const wholePlan: Check = (edits, program) =>
  new Set(edits.map((e) => e.workout)).size < Object.keys(program.workouts).length && 'left workouts out'
const never = (what: string, pattern: RegExp): Check => (edits) => {
  const bad = edits.map((e) => e.to ?? (e.op === 'add' ? e.exercise : '') ?? '').find((name) => pattern.test(name))
  return bad ? `${what}: ${bad}` : false
}
const repsFrom = (min: number): Check => (edits) =>
  edits.some((e) => lowReps(e.reps) < min) && `reps below ${min}`
const lessWork: Check = (edits, program) =>
  !edits.some((e) => e.op === 'swap' || e.op === 'remove' || (e.sets ?? 99) < (oldOf(e, program)?.sets ?? 0))
    ? 'nothing got easier'
    : edits.some((e) => addsSets(e, program)) && 'added sets'

const cases: Array<{ name: string; message: string; answers: Partial<OnboardingAnswers>; checks: Check[] }> = [
  ...['Make it harder', STARTER].flatMap((message) => [
    { name: 'some 4d', message, answers: { daysPerWeek: 4, experience: 'some' } as const, checks: [varied, wholePlan, repsFrom(5)] },
    {
      name: 'beginner 3d machines', message,
      answers: { daysPerWeek: 3, experience: 'beginner', equipment: 'machines' } as const,
      checks: [varied, wholePlan, repsFrom(8), never('not a machine or beginner move', /barbell|dumbbell|(?<!assisted )pull-?ups?|(?<!assisted )dips?\b/i)],
    },
    {
      name: 'experienced 5d free weights', message,
      answers: { daysPerWeek: 5, experience: 'experienced', equipment: 'free_weights' } as const,
      checks: [varied, wholePlan, repsFrom(5), never('needs a machine', /machine|cable|leg press|pulldown/i)],
    },
  ]),
  {
    name: 'bad knee', message: 'Make it harder',
    answers: { daysPerWeek: 4, experience: 'some', notes: 'Bad left knee, no lunges or jumping' },
    checks: [varied, never('loads the knee', /lunge|squat|leg press|leg extension|jump|step-?up/i)],
  },
  {
    name: 'bad shoulder', message: STARTER,
    answers: { daysPerWeek: 4, experience: 'some', notes: 'Sore right shoulder, overhead pressing hurts' },
    checks: [varied, never('loads the shoulder', /overhead press|shoulder press|military|push press|\bdips?\b|upright row/i)],
  },
  {
    name: 'says how', message: 'Make it harder by adding more sets', answers: { daysPerWeek: 4, experience: 'some' },
    checks: [(edits, program) => !edits.every((e) => addsSets(e, program)) && 'did more than add sets'],
  },
  {
    name: 'says where', message: 'Make my upper days harder', answers: { daysPerWeek: 4, experience: 'some' },
    checks: [varied, (edits) => edits.some((e) => /lower/i.test(e.workout)) && 'changed lower days'],
  },
  {
    name: 'easier', message: 'My plan feels too hard to recover from. Make it easier while keeping me progressing.',
    answers: { daysPerWeek: 5, experience: 'some' }, checks: [lessWork],
  },
]

const clients = cases.map(() => new MeteredVertexClient({ model: process.env.GOOGLE_VERTEX_MODEL?.trim() || undefined }))
const results = await Promise.all(
  cases.map(async ({ name, message, answers: partial, checks }, i) => {
    const client = clients[i]
    const answers = defaultAnswers(partial)
    const program = buildProgramFromOnboarding(answers)
    const programJson = programToCoachContext(program)
    try {
      const { reply, outcome, retried } = await requestCoachReply({
        client,
        mode: 'discuss',
        userPayload: buildCoachContext({
          actualWeek: describeWeek(program),
          runningSummary: '',
          programJson,
          profile: buildProfileCoachContext({ ...EMPTY_PROFILE, ...profileFromOnboarding(answers) }),
          recentTurns: [],
          newMessage: message,
        }),
        userMessage: message,
        programJson,
      })
      const problems = [
        outcome !== 'applied' && `outcome ${outcome}`,
        ...checks.map((check) => check(reply.changes, program)),
      ].filter(Boolean)
      const lines = reply.changes.map((e) => {
        const old = oldOf(e, program)
        const now = `${e.sets ?? old?.sets ?? '-'}x${e.reps ?? e.duration ?? old?.reps ?? '-'}`
        return `  ${e.op} [${e.workout}] ${e.exercise ?? `${e.from} -> ${e.to}`} ${old ? `${old.sets}x${old.reps ?? old.duration} => ` : ''}${now}`
      })
      console.log(
        `${problems.length ? `FAIL (${problems.join('; ')})` : 'PASS'} ${name}: "${message}"${retried ? ' (retried)' : ''}\n${lines.join('\n')}\n  why: ${reply.detail}\n  ${describeCost(client)}`,
      )
      return problems.length === 0
    } catch (err) {
      console.log(`FAIL ${name}: ${err instanceof Error ? err.message : err}\n  ${describeCost(client)}`)
      return false
    }
  }),
)
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} passed`)
console.log(summariseCosts(clients))
if (passed < results.length) process.exitCode = 1
