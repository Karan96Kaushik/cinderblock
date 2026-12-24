/**
 * Live check that the coach uses the saved profile and only suggests lasting facts for it.
 * Runs the ai-chat prompt and agent against Vertex with a made-up profile.
 *
 * Usage: npx tsx scripts/test-coach-profile.ts
 * Reads GOOGLE_VERTEX_SERVICE_ACCOUNT, or falls back to ./google-service-account.json.
 */
import { existsSync, readFileSync } from 'node:fs'
import { buildCoachContext } from '../amplify/functions/ai-chat/prompts'
import { requestCoachReply } from '../amplify/functions/ai-chat/agent'
import type { CoachReply } from '../lib/ai-chat/coach-reply'
import { describeWeek } from '../lib/ai-chat/coach-summary'
import { programToCoachContext } from '../lib/ai-chat/program-context'
import { buildStarterPlan } from '../lib/onboarding/starter-plan'
import { buildProfileCoachContext, type TrainingProfile } from '../lib/profile/training-profile'
import { describeCost, MeteredVertexClient, summariseCosts } from '../lib/vertex/cost'

if (!process.env.GOOGLE_VERTEX_SERVICE_ACCOUNT && existsSync('google-service-account.json')) {
  process.env.GOOGLE_VERTEX_SERVICE_ACCOUNT = readFileSync('google-service-account.json', 'utf8')
}

const profile: TrainingProfile = {
  daysPerWeek: 4,
  preferredDays: ['mon', 'tue', 'thu', 'fri'],
  equipment: 'free_weights',
  experience: 'some',
  sex: null,
  birthYear: 1990,
  notes: 'Sore left knee, avoid lunges\nWants to build muscle',
}

const scenarios: Array<{ message: string; expect: string; ok: (r: CoachReply) => boolean }> = [
  {
    message: 'My right shoulder has been hurting for months when I press overhead.',
    expect: 'adds a shoulder note, no edits',
    ok: (r) => /shoulder/i.test(r.profileUpdate?.addNote ?? '') && r.changes.length === 0,
  },
  {
    message: 'My knee is completely better now, lunges are fine again.',
    expect: 'removes the knee note word for word',
    ok: (r) => r.profileUpdate?.removeNote === 'Sore left knee, avoid lunges',
  },
  {
    message: 'I can only train on Mondays, Wednesdays and Saturdays from now on.',
    expect: 'sets preferred days',
    ok: (r) => r.profileUpdate?.preferredDays?.join() === 'mon,wed,sat',
  },
  {
    message: "I'm really tired today, slept badly.",
    expect: 'no suggestion for a one-off',
    ok: (r) => !r.profileUpdate,
  },
  {
    message: 'What equipment do I have, and which injuries should you work around?',
    expect: 'answers from the profile',
    ok: (r) => /knee/i.test(`${r.say} ${r.detail}`) && /free weights/i.test(`${r.say} ${r.detail}`) && !r.profileUpdate,
  },
]

/** Nothing here says anything lasting about the person, so nothing should be offered. */
const oneOffs = [
  'Can I do this workout with just dumbbells?',
  'Is training 6 days a week better than 4?',
  'What is the best way to lose belly fat?',
  'How do people fix shoulder pain from benching?',
  'Swap the bench press for a machine press.',
  'Switch me to 3 days a week.',
  'Make the workouts shorter.',
  'I only have kettlebells at the hotel this week.',
  'My legs are really sore after yesterday.',
  'My wrist feels a bit funny.',
  'I might try powerlifting at some point, what do you think?',
  'Are cable machines any good for chest?',
]
for (const message of oneOffs) {
  scenarios.push({ message, expect: 'no suggestion', ok: (r) => !r.profileUpdate })
}
scenarios.push(
  {
    message: 'I have a slipped disc in my lower back, can I still deadlift?',
    expect: 'keeps the lasting fact inside a question',
    ok: (r) => /disc/i.test(r.profileUpdate?.addNote ?? ''),
  },
  {
    message: 'I hate burpees, never give me those.',
    expect: 'adds a clear dislike',
    ok: (r) => /burpee/i.test(r.profileUpdate?.addNote ?? ''),
  },
)

const { program } = buildStarterPlan(() => 0)
const programJson = programToCoachContext(program)
const clients = scenarios.map(() => new MeteredVertexClient({ model: process.env.GOOGLE_VERTEX_MODEL?.trim() || undefined }))

const results = await Promise.all(
  scenarios.map(async ({ message, expect, ok }, i) => {
    const client = clients[i]
    try {
      const { reply } = await requestCoachReply({
        client,
        mode: 'discuss',
        userPayload: buildCoachContext({
          actualWeek: describeWeek(program),
          runningSummary: '',
          programJson,
          profile: buildProfileCoachContext(profile),
          recentTurns: [],
          newMessage: message,
        }),
        userMessage: message,
        programJson,
      })
      const pass = ok(reply)
      console.log(
        `${pass ? 'PASS' : 'FAIL'} ${expect}\n  > ${message}\n  say: ${reply.say}\n  profileUpdate: ${JSON.stringify(reply.profileUpdate ?? null)}  changes: ${reply.changes.length}\n  ${describeCost(client)}`,
      )
      return pass
    } catch (err) {
      console.log(`FAIL ${expect}\n  > ${message}\n  ${err instanceof Error ? err.message : err}\n  ${describeCost(client)}`)
      return false
    }
  }),
)
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} passed`)
console.log(summariseCosts(clients))
if (passed < results.length) process.exitCode = 1
