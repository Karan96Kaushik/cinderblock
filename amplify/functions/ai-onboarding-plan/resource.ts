import { defineFunction, secret } from '@aws-amplify/backend'
import { normalizeSupabaseUrl } from '../_shared/supabaseUrl'

/**
 * Onboarding plan coach.
 * - stage "revise": Flash model adjusts the draft after each answer (fast, low reasoning).
 * - stage "review": Pro model audits the finished draft once.
 * Override models with GOOGLE_VERTEX_FLASH_MODEL / GOOGLE_VERTEX_PRO_MODEL.
 */
export const aiOnboardingPlan = defineFunction({
  name: 'ai-onboarding-plan',
  entry: './handler.ts',
  // The Pro review took up to 175 s when measured. Keep REVIEW_TIMEOUT_MS in
  // hooks/use-onboarding-coach.ts just above this.
  timeoutSeconds: 240,
  memoryMB: 512,
  environment: {
    VITE_SUPABASE_URL: normalizeSupabaseUrl(process.env.VITE_SUPABASE_URL),
    VITE_SUPABASE_SECRET_KEY: secret('VITE_SUPABASE_SECRET_KEY'),
    GOOGLE_VERTEX_SERVICE_ACCOUNT: secret('GOOGLE_VERTEX_SERVICE_ACCOUNT'),
    GOOGLE_VERTEX_MODEL: process.env.GOOGLE_VERTEX_MODEL ?? '',
    GOOGLE_VERTEX_FLASH_MODEL: process.env.GOOGLE_VERTEX_FLASH_MODEL ?? '',
    GOOGLE_VERTEX_PRO_MODEL: process.env.GOOGLE_VERTEX_PRO_MODEL ?? '',
  },
})
