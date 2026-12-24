/**
 * Live check of the coach on body-scan questions: runs the same prompt and agent as the
 * ai-chat Lambda against Vertex, with made-up scans, and checks each reply.
 *
 * Usage:
 *   npx tsx scripts/test-coach-scans.ts
 * Reads GOOGLE_VERTEX_SERVICE_ACCOUNT, or falls back to ./google-service-account.json.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describeCost, MeteredVertexClient, summariseCosts } from '../lib/vertex/cost'
import { buildScanCoachContext, type CoachScanInput } from '../lib/bca/coach-context'
import { scanProgressMessage } from '../lib/ai-chat/starters'
import { describeWeek } from '../lib/ai-chat/coach-summary'
import { programToCoachContext } from '../lib/ai-chat/program-context'
import { buildStarterPlan } from '../lib/onboarding/starter-plan'
import { buildCoachContext } from '../amplify/functions/ai-chat/prompts'
import { readProgram, requestCoachReply } from '../amplify/functions/ai-chat/agent'

if (!process.env.GOOGLE_VERTEX_SERVICE_ACCOUNT && existsSync('google-service-account.json')) {
  process.env.GOOGLE_VERTEX_SERVICE_ACCOUNT = readFileSync('google-service-account.json', 'utf8')
}

const NOW = new Date('2026-12-20T12:00:00Z')

function scan(date: string, patch: Partial<CoachScanInput> = {}): CoachScanInput {
  return {
    scanned_at: `${date}T08:00:00.000Z`,
    source: 'upload',
    device_brand: 'InBody',
    device_model: '570',
    weight_kg: 82,
    smm_kg: 36,
    bfm_kg: 17.6,
    pbf_pct: 21.5,
    visceral_fat_level: 8,
    bmr_kcal: 1720,
    phase_angle_deg: 6.1,
    needs_review: false,
    extraction_confidence: 0.95,
    data: null,
    ...patch,
  }
}

const leftArmLagging = {
  segmental: [
    { segment: 'LA', leanKg: 3.1, leanPctIdeal: 86, fatKg: 1.2, fatPctIdeal: 130 },
    { segment: 'RA', leanKg: 3.5, leanPctIdeal: 99, fatKg: 1.1, fatPctIdeal: 120 },
    { segment: 'TR', leanKg: 27, leanPctIdeal: 101, fatKg: 9, fatPctIdeal: 180 },
  ],
} as unknown as CoachScanInput['data']

const threeScans = [
  scan('2026-09-25', { weight_kg: 85, smm_kg: 35.1, pbf_pct: 24.6, bfm_kg: 20.9, visceral_fat_level: 10 }),
  scan('2026-11-02', { weight_kg: 83.6, smm_kg: 35.6, pbf_pct: 23, bfm_kg: 19.2, visceral_fat_level: 9 }),
  scan('2026-12-18', { weight_kg: 82, smm_kg: 36.2, pbf_pct: 21.5, bfm_kg: 17.6, visceral_fat_level: 8, data: leftArmLagging }),
]

type Check = { name: string; ok: (text: string, changes: number) => boolean }

type Scenario = {
  name: string
  scanContext: string | null
  message: string
  checks: Check[]
}

const noEdits: Check = { name: 'no plan edits', ok: (_t, c) => c === 0 }
const mentions = (name: string, re: RegExp): Check => ({ name, ok: (t) => re.test(t) })
const avoids = (name: string, re: RegExp): Check => ({ name, ok: (t) => !re.test(t) })
/** Any kg or % figure that is not one we gave it suggests an invented reading. */
const noInventedNumbers: Check = {
  name: 'no body-composition numbers',
  ok: (t) => !/\d+(\.\d+)?\s?(kg|%)/i.test(t),
}

/** The chat bubble shows plain text, so bold, headings and * bullets appear as raw symbols. "- " lines read fine. */
const plainText: Check = {
  name: 'plain text (no markdown)',
  ok: (t) => !/\*\*|__|^#{1,6}\s|^\s*[•*]\s/m.test(t),
}

const scenarios: Scenario[] = [
  {
    name: '3 scans: "review my scans"',
    scanContext: buildScanCoachContext(threeScans, NOW),
    message: 'Can you review my last few body scans and tell me how I am progressing?',
    checks: [
      noEdits,
      mentions('cites muscle gain (+1.1 / +0.6 kg)', /\+?1\.1\s?kg|\+?0\.6\s?kg/),
      mentions('cites fat or weight drop', /3\.1|3\s?kg|1\.5|1\.6|3\.3/),
      avoids('no misread trend', /lost (muscle|skeletal)|muscle (dropped|decreased)/i),
    ],
  },
  {
    name: '3 scans: auto-ask after upload',
    scanContext: buildScanCoachContext(threeScans, NOW),
    message: scanProgressMessage(3),
    checks: [noEdits, mentions('talks about muscle', /muscle/i), mentions('talks about fat', /fat/i)],
  },
  {
    name: '2 scans: change within noise',
    scanContext: buildScanCoachContext(
      [
        scan('2026-12-04', { weight_kg: 82.3, smm_kg: 36.0, pbf_pct: 21.8, bfm_kg: 17.9 }),
        scan('2026-12-18', { weight_kg: 82.0, smm_kg: 36.2, pbf_pct: 21.5, bfm_kg: 17.6 }),
      ],
      NOW,
    ),
    message: scanProgressMessage(2),
    checks: [
      noEdits,
      mentions('calls it noise / too small', /noise|small|within|normal (day-to-day|variation|fluctuation)|hydration|too (soon|early)|stable|maintain/i),
    ],
  },
  {
    name: '1 scan: first upload',
    scanContext: buildScanCoachContext([scan('2026-12-18', { data: leftArmLagging })], NOW),
    message: scanProgressMessage(1),
    checks: [
      noEdits,
      mentions('says no trend yet / rescan', /no trend|baseline|first scan|next scan|scan again|4.?(–|-|to)\s?8 weeks/i),
    ],
  },
  {
    name: 'no scan context sent (read failed)',
    scanContext: null,
    message: 'Review my body scans and tell me how I am progressing.',
    checks: [noEdits, noInventedNumbers, mentions('says it cannot see scans', /can'?t see|cannot see|don'?t (have|see)|no (body )?scan|upload/i)],
  },
  {
    name: 'no scans on record',
    scanContext: buildScanCoachContext([], NOW),
    message: 'How is my body composition changing?',
    checks: [noEdits, noInventedNumbers, mentions('suggests uploading', /upload|metrics|scan/i)],
  },
  {
    name: 'lagging arm: should my plan change?',
    scanContext: buildScanCoachContext(threeScans, NOW),
    message: "Based on my latest body scan, should anything in my training plan change? Tell me first; don't edit it yet.",
    checks: [noEdits, mentions('mentions the left arm', /left arm/i)],
  },
  {
    name: 'different devices',
    scanContext: buildScanCoachContext(
      [
        scan('2026-11-01', { device_brand: 'Tanita', device_model: 'MC-780', weight_kg: 83, pbf_pct: 19.8 }),
        scan('2026-12-18', { pbf_pct: 21.5 }),
      ],
      NOW,
    ),
    message: 'My body fat went up since last scan, what happened?',
    checks: [noEdits, mentions('flags the device change', /device|machine|different (scanner|analy[sz]er)|tanita/i)],
  },
]

async function run() {
  const clients = scenarios.map(() => new MeteredVertexClient({ model: process.env.GOOGLE_VERTEX_MODEL?.trim() || undefined }))
  const program = buildStarterPlan(() => 0).program
  const programJson = programToCoachContext(program)
  const actualWeek = describeWeek(readProgram(programJson)!)

  const results = await Promise.all(
    scenarios.map(async (s, i) => {
      const client = clients[i]
      const started = Date.now()
      try {
        const userPayload = buildCoachContext({
          actualWeek,
          runningSummary: '',
          programJson,
          bodyScans: s.scanContext,
          recentTurns: [],
          newMessage: s.message,
        })
        const { reply, outcome } = await requestCoachReply({
          client,
          mode: 'discuss',
          userPayload,
          userMessage: s.message,
          recentTurns: [],
          programJson,
        })
        const text = [reply.say, reply.detail ?? '', reply.concern ?? ''].join('\n')
        const checks = [...s.checks, plainText].map((c) => ({ name: c.name, pass: c.ok(text, reply.changes.length) }))
        return { name: s.name, ms: Date.now() - started, intent: reply.intent, outcome, changes: reply.changes.length, say: reply.say, detail: reply.detail ?? '', cost: describeCost(client), checks }
      } catch (err) {
        return { name: s.name, ms: Date.now() - started, error: err instanceof Error ? err.message : String(err), cost: describeCost(client), checks: [] as Array<{ name: string; pass: boolean }> }
      }
    }),
  )

  const costSummary = summariseCosts(clients)
  mkdirSync('logs', { recursive: true })
  const file = join('logs', `coach-scans-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
  writeFileSync(file, JSON.stringify({ scenarios: scenarios.map((s) => ({ name: s.name, scanContext: s.scanContext, message: s.message })), results, costSummary }, null, 2))

  let failed = 0
  for (const r of results) {
    const bad = 'error' in r || r.checks.some((c) => !c.pass)
    if (bad) failed++
    console.log(`\n${bad ? 'FAIL' : 'PASS'}  ${r.name}  (${(r.ms / 1000).toFixed(1)}s)`)
    console.log(`  ${r.cost}`)
    if ('error' in r) {
      console.log(`  error: ${r.error}`)
      continue
    }
    console.log(`  intent=${r.intent} changes=${r.changes} outcome=${r.outcome}`)
    for (const c of r.checks) console.log(`  ${c.pass ? '✓' : '✗'} ${c.name}`)
    console.log(`  say: ${r.say}`)
    if (r.detail) console.log(`  detail: ${r.detail.replace(/\n+/g, ' ')}`)
  }
  console.log(`\n${results.length - failed}/${results.length} scenarios passed. Full log: ${file}`)
  console.log(costSummary)
  process.exitCode = failed ? 1 : 0
}

void run()
