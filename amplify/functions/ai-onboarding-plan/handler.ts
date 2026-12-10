import type { APIGatewayProxyResultV2, Context, LambdaFunctionURLEvent } from 'aws-lambda'
import { requestStructuredJson } from '../../../lib/cerebras'
import { createVertexClient, vertexConfigError } from '../../../lib/vertex/client'
import { ProgramJsonManager, validateProgramDocument, type ProgramIssue } from '../../../lib/program-json'
import type { ProgramDocument } from '../../../lib/program-json/types'
import {
  buildOnboardingCoachPrompt,
  ONBOARDING_COACH_MAX_PLAN_CHARS,
  ONBOARDING_REVIEW_CONTEXT,
  ONBOARDING_REVISE_CONTEXT,
  onboardingCoachSchema,
  type OnboardingCoachRequest,
  type OnboardingCoachStage,
} from '../../../lib/onboarding/coach-protocol'
import { applyCoachPatch, type CoachPatchOutput } from '../../../lib/onboarding/coach-patch'
import { json, jsonHeaders, parseJsonBody } from '../_shared/http'
import { createLogger } from '../_shared/logger'
import { checkRateLimit } from '../_shared/rateLimit'
import { verifySupabaseAuth } from '../_shared/verifySupabaseAuth'

const log = createLogger('ai-onboarding-plan')

const DEFAULT_FLASH_MODEL = 'gemini-3.6-flash'
const DEFAULT_PRO_MODEL = 'gemini-3.1-pro-preview'

type CoachOutput = CoachPatchOutput

function env(name: string): string {
  const value = process.env[name]?.trim() ?? ''
  return value && value !== '<value will be resolved during runtime>' ? value : ''
}

function modelFor(stage: OnboardingCoachStage): string {
  if (stage === 'review') return env('GOOGLE_VERTEX_PRO_MODEL') || DEFAULT_PRO_MODEL
  return env('GOOGLE_VERTEX_FLASH_MODEL') || env('GOOGLE_VERTEX_MODEL') || DEFAULT_FLASH_MODEL
}

function parseStage(value: unknown): OnboardingCoachStage | null {
  return value === 'revise' || value === 'review' ? value : null
}

function issuesToPrompt(issues: ProgramIssue[]): string {
  return issues
    .slice(0, 12)
    .map((issue) => `${issue.path}: ${issue.message}`)
    .join('; ')
}

type Validated = { plan?: ProgramDocument; issues: ProgramIssue[]; skipped: string[]; changed: boolean }

/** Applies the coach's edits to the draft, then validates the whole result. */
function validateOutput(draft: ProgramDocument, output: CoachOutput): Validated {
  const patched = applyCoachPatch(draft, output.edits)
  const meta = { skipped: patched.skipped, changed: patched.changed }
  const manager = ProgramJsonManager.createFromTemplate(patched.plan)
  const validation = manager.validate()
  if (!validation.ok) return { issues: validation.issues, ...meta }
  const errors = manager.diagnose().filter((issue) => issue.severity === 'error')
  if (errors.length) return { issues: errors, ...meta }
  return { plan: manager.get(), issues: [], ...meta }
}

function cleanList(values: unknown, max: number): string[] {
  if (!Array.isArray(values)) return []
  return values
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .map((value) => value.trim().slice(0, 140))
    .slice(0, max)
}

function cleanNames(values: unknown, max: number): string[] {
  if (!Array.isArray(values)) return []
  return values
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim().slice(0, 80))
    .slice(0, max)
}

function cleanEdits(value: unknown): OnboardingCoachRequest['exerciseEdits'] {
  if (!value || typeof value !== 'object') return null
  const raw = value as { removed?: unknown; replaced?: unknown }
  const replaced = Array.isArray(raw.replaced)
    ? raw.replaced
        .filter((r): r is { from: string; to: string } =>
          Boolean(r) && typeof (r as { from?: unknown }).from === 'string' && typeof (r as { to?: unknown }).to === 'string',
        )
        .map((r) => ({ from: r.from.trim().slice(0, 80), to: r.to.trim().slice(0, 80) }))
        .slice(0, 30)
    : []
  const removed = cleanNames(raw.removed, 30)
  return removed.length || replaced.length ? { removed, replaced } : null
}

async function runCoach(
  request: OnboardingCoachRequest,
  model: string,
  repairErrors?: string,
): Promise<CoachOutput> {
  const client = createVertexClient({ model })
  const repair = repairErrors
    ? `\n\nYour previous edits produced an invalid plan: ${repairErrors}. Return a corrected set of edits against the same draft, JSON only.`
    : ''
  const result = await requestStructuredJson<CoachOutput>({
    prompt: `${buildOnboardingCoachPrompt(request)}${repair}`,
    context: request.stage === 'review' ? ONBOARDING_REVIEW_CONTEXT : ONBOARDING_REVISE_CONTEXT,
    schemaName: 'onboarding_plan',
    schema: onboardingCoachSchema as unknown as Record<string, unknown>,
    client,
    // Revisions must feel instant; the Pro review is allowed to think.
    reasoningEffort: request.stage === 'review' ? 'high' : 'low',
    temperature: request.stage === 'review' ? 0.2 : 0.4,
  })
  return result.data
}

export const handler = async (
  event: LambdaFunctionURLEvent,
  context: Context,
): Promise<APIGatewayProxyResultV2> => {
  const startedAt = Date.now()
  const base = {
    requestId: context.awsRequestId,
    method: event.requestContext.http.method.toUpperCase(),
    path: event.rawPath || '/',
  }

  try {
    if (base.method === 'OPTIONS') return { statusCode: 204, headers: jsonHeaders }
    if (base.method !== 'POST') return json(405, { ok: false, error: 'Method not allowed' })

    const authResult = await verifySupabaseAuth(event)
    if (!authResult.ok) {
      return json(authResult.failure.statusCode, { ok: false, error: authResult.failure.error })
    }
    const { user } = authResult.auth

    const body = parseJsonBody<Partial<OnboardingCoachRequest>>(event)
    const stage = parseStage(body?.stage)
    if (!stage) return json(400, { ok: false, error: 'stage must be "revise" or "review"' })

    const rate = checkRateLimit(`onboarding-${stage}:${user.id}`, {
      limit: stage === 'review' ? 10 : 80,
      windowMs: 60 * 60 * 1000,
    })
    if (!rate.allowed) {
      return json(429, {
        ok: false,
        reason: 'rate_limited',
        error: `Rate limit exceeded. Retry in ${rate.retryAfterSeconds}s.`,
      })
    }

    const current = validateProgramDocument(body?.plan)
    if (!current.ok) return json(400, { ok: false, error: 'plan is not a valid program document' })
    if (JSON.stringify(current.data).length > ONBOARDING_COACH_MAX_PLAN_CHARS) {
      return json(413, { ok: false, error: 'plan is too large' })
    }

    const vertexError = vertexConfigError()
    if (vertexError) return json(500, { ok: false, error: vertexError })

    const request: OnboardingCoachRequest = {
      stage,
      answers: body?.answers && typeof body.answers === 'object' ? body.answers : {},
      lastAnswered: body?.lastAnswered ?? null,
      bca: body?.bca && typeof body.bca === 'object' ? body.bca : null,
      exerciseEdits: cleanEdits(body?.exerciseEdits),
      plan: current.data,
    }
    const model = modelFor(stage)

    let output: CoachOutput
    try {
      output = await runCoach(request, model)
    } catch (err) {
      log.errorWithCause('vertex.failed', err, { ...base, userId: user.id, stage, model })
      return json(502, {
        ok: false,
        reason: 'vertex_error',
        error: err instanceof Error ? err.message : 'Vertex request failed',
      })
    }

    let validated = validateOutput(request.plan, output)
    // Revise favours speed: one shot, the client keeps its draft on failure.
    // Review gets one repair attempt because it is the plan the athlete keeps.
    if (!validated.plan && stage === 'review') {
      try {
        output = await runCoach(request, model, issuesToPrompt(validated.issues))
        validated = validateOutput(request.plan, output)
      } catch (err) {
        log.errorWithCause('vertex.repair_failed', err, { ...base, userId: user.id, stage, model })
      }
    }

    if (!validated.plan) {
      log.warn('validation.failed', {
        ...base,
        userId: user.id,
        stage,
        issueCount: validated.issues.length,
        skipped: validated.skipped,
      })
      return json(200, {
        ok: false,
        reason: 'validation_failed',
        error: issuesToPrompt(validated.issues) || 'Generated plan failed validation',
      })
    }

    log.info('request.done', {
      ...base,
      userId: user.id,
      stage,
      model,
      durationMs: Date.now() - startedAt,
      changed: validated.changed,
      skipped: validated.skipped,
    })

    return json(200, {
      ok: true,
      plan: validated.plan,
      headline: (output.headline ?? '').trim().slice(0, 160),
      changes: cleanList(output.changes, 6),
      model,
    })
  } catch (err) {
    log.errorWithCause('request.unhandled', err, { ...base, durationMs: Date.now() - startedAt })
    return json(500, {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected server error',
    })
  }
}
