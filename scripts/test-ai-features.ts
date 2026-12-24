/**
 * Live check and cost estimate for the AI features other than coach chat: food logging, body-scan
 * reading, the onboarding coach, the scope judge and plan extraction. Runs the real Lambda handlers.
 * The meal picture and body scan in scripts/fixtures are made up.
 *
 * Usage: npx tsx scripts/test-ai-features.ts [part of a case name]
 * The final reviews take up to two minutes; the rest finish in about 20 seconds.
 * Reads GOOGLE_VERTEX_SERVICE_ACCOUNT, or falls back to ./google-service-account.json.
 */
import { existsSync, readFileSync } from 'node:fs'
import { callHandler, type HandlerResult } from './ai-handler-harness'
import { handler as extractJson } from '../amplify/functions/ai-extract-json/handler'
import { handler as foodLog } from '../amplify/functions/ai-food-log/handler'
import { handler as onboardingPlan } from '../amplify/functions/ai-onboarding-plan/handler'
import { handler as parseBca } from '../amplify/functions/ai-parse-bca/handler'
import { handler as scopeJudge } from '../amplify/functions/ai-scope-judge/handler'
import { programToPlaintext } from '../lib/ai-chat/plaintext-plan'
import type { BcaDocument } from '../lib/bca/schema'
import type { FoodIdentifyResponse } from '../lib/nutrition/schema'
import type { OnboardingCoachRequest } from '../lib/onboarding/coach-protocol'
import { buildProgramFromOnboarding } from '../lib/onboarding/program'
import { defaultAnswers } from '../lib/onboarding/questions'
import { buildStarterPlan } from '../lib/onboarding/starter-plan'
import type { ProgramDocument } from '../lib/program-json'
import { describeCost, summariseCosts } from '../lib/vertex/cost'

if (!process.env.GOOGLE_VERTEX_SERVICE_ACCOUNT && existsSync('google-service-account.json')) {
  process.env.GOOGLE_VERTEX_SERVICE_ACCOUNT = readFileSync('google-service-account.json', 'utf8')
}

type Body = HandlerResult['body']
type Case = {
  feature: string
  name: string
  handler: Parameters<typeof callHandler>[0]
  request: unknown
  ok: (body: Body) => boolean
}

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url)).toString('base64')

const foods = (...names: RegExp[]) => (body: Body) => {
  const items = (body.result as FoodIdentifyResponse).items
  return names.every((name) => items.some((item) => name.test(item.name) && item.qty_g > 0))
}
const readsScan = (body: Body) => {
  const { composition, obesity } = body.document as BcaDocument
  return composition.weightKg.value === 82 && composition.skeletalMuscleMassKg.value === 36.2 && obesity.pbfPct === 21.5
}
const trainingDays = (body: Body) =>
  Object.values((body.plan as ProgramDocument).schedule).filter((day) => day !== 'Rest').length

const starter = buildStarterPlan(() => 0).program
const kneeAnswers = defaultAnswers({ daysPerWeek: 4, age: 34, sex: 'male', notes: 'Sore left knee, want to build muscle' })
const beginnerAnswers = defaultAnswers({ daysPerWeek: 3, age: 52, sex: 'female', experience: 'beginner', equipment: 'machines' })
const onboarding = (request: OnboardingCoachRequest) => request

const program = buildProgramFromOnboarding(defaultAnswers())
const plan = programToPlaintext(program)
const edited = structuredClone(program)
const [firstWorkout] = Object.values(edited.workouts)
const [firstExercise] = firstWorkout.exercises
firstExercise.reps = '5-7'
const requestedEdit = programToPlaintext(edited)
const judge = (proposedPlan: string) => ({
  mode: 'edit',
  stage: 'apply',
  runningSummary: '',
  recentTurns: [{ role: 'user', content: `Change ${firstExercise.name} in ${firstWorkout.name} to 5-7 reps.` }],
  previousPlan: plan,
  proposedPlan,
})

const allCases: Case[] = [
  { feature: 'Food log: text', name: 'Indian lunch', handler: foodLog, request: { mode: 'text', text: '2 rotis, a bowl of dal and some rice' }, ok: foods(/roti|chapati/i, /dal/i, /rice/i) },
  { feature: 'Food log: text', name: 'breakfast', handler: foodLog, request: { mode: 'text', text: '3 scrambled eggs on 2 slices of toast with a coffee' }, ok: foods(/egg/i, /toast|bread/i) },
  { feature: 'Food log: photo', name: 'plate of food', handler: foodLog, request: { mode: 'photo', imageBase64: fixture('meal.jpg'), imageMime: 'image/jpeg' }, ok: foods(/rice/i) },
  { feature: 'Body scan', name: 'photo', handler: parseBca, request: { fileBase64: fixture('body-scan.jpg'), mimeType: 'image/jpeg' }, ok: readsScan },
  { feature: 'Body scan', name: 'PDF', handler: parseBca, request: { fileBase64: fixture('body-scan.pdf'), mimeType: 'application/pdf' }, ok: readsScan },
  {
    feature: 'Onboarding: after each answer', name: 'days per week', handler: onboardingPlan,
    request: onboarding({ stage: 'revise', answers: { daysPerWeek: 3 }, lastAnswered: 'daysPerWeek', plan: starter }),
    ok: (body) => trainingDays(body) === 3,
  },
  {
    feature: 'Onboarding: after each answer', name: 'injury note', handler: onboardingPlan,
    request: onboarding({ stage: 'revise', answers: kneeAnswers, lastAnswered: 'notes', plan: starter }),
    ok: (body) => trainingDays(body) === 4,
  },
  {
    feature: 'Onboarding: final review', name: 'sore knee, 4 days', handler: onboardingPlan,
    request: onboarding({ stage: 'review', answers: kneeAnswers, plan: buildProgramFromOnboarding(kneeAnswers) }),
    ok: (body) => trainingDays(body) === 4,
  },
  {
    feature: 'Onboarding: final review', name: 'beginner, 3 days', handler: onboardingPlan,
    request: onboarding({ stage: 'review', answers: beginnerAnswers, plan: buildProgramFromOnboarding(beginnerAnswers) }),
    ok: (body) => trainingDays(body) === 3,
  },
  { feature: 'Scope judge (not called by the app)', name: 'requested edit', handler: scopeJudge, request: judge(requestedEdit), ok: (body) => body.verdict === 'accept' },
  {
    feature: 'Scope judge (not called by the app)', name: 'unrequested extras', handler: scopeJudge,
    request: judge(`${requestedEdit}\n\nExtra workout: Saturday Arms\n- Barbell Curl 4x8-12\n- Skull Crusher 4x8-12`),
    ok: (body) => body.verdict === 'reject',
  },
  { feature: 'Plan extraction (not called by the app)', name: '4-day plan', handler: extractJson, request: { plaintextDraft: plan }, ok: (body) => trainingDays(body) === 4 },
]

const only = process.argv[2]?.toLowerCase() ?? ''
const cases = allCases.filter((c) => `${c.feature}: ${c.name}`.toLowerCase().includes(only))
if (!cases.length) throw new Error(`No case matches "${only}"`)

// The handlers log every request; keep warnings and errors but not the routine lines.
const print = console.log
console.log = () => {}

const results = await Promise.all(
  cases.map(async ({ feature, name, handler, request, ok }) => {
    const { status, body, cost, ms } = await callHandler(handler, request)
    let pass = false
    try {
      pass = status === 200 && body.ok === true && ok(body)
    } catch {
      // A reply without the expected fields is a failure.
    }
    print(`${pass ? 'PASS' : 'FAIL'} ${feature}: ${name} (${(ms / 1000).toFixed(1)}s)\n  ${describeCost(cost)}`)
    if (!pass) print(`  HTTP ${status}: ${JSON.stringify(body).slice(0, 600)}`)
    return { feature, pass, cost }
  }),
)

for (const feature of new Set(cases.map((c) => c.feature))) {
  print(`\n${feature}\n${summariseCosts(results.filter((r) => r.feature === feature).map((r) => r.cost))}`)
}
const passed = results.filter((r) => r.pass).length
print(`\n${passed}/${results.length} passed`)
process.exitCode = passed < results.length ? 1 : 0
