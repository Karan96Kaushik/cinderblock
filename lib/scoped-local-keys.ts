/** Base localStorage keys whose values must not leak across accounts. */
export const ACTIVE_PROGRAM_STORAGE_KEY = 'cinderblock_active_program'
export const ACTIVE_PROGRAM_ID_STORAGE_KEY = 'cinderblock_active_program_id'
export const DEFAULT_RUNNING_PLAN_STORAGE_KEY = 'cinderblock_default_running_plan'
export const RUN_LOG_STORAGE_KEY = 'cinderblock_run_log'
export const ACTIVE_RUN_STORAGE_KEY = 'cinderblock_active_run'
export const GYM_LOG_STORAGE_KEY = 'cinderblock_gym_log'
export const BODY_METRICS_STORAGE_KEY = 'cinderblock_body_metrics'

export const SCOPED_LOCAL_BASE_KEYS = [
  ACTIVE_PROGRAM_STORAGE_KEY,
  ACTIVE_PROGRAM_ID_STORAGE_KEY,
  DEFAULT_RUNNING_PLAN_STORAGE_KEY,
  RUN_LOG_STORAGE_KEY,
  ACTIVE_RUN_STORAGE_KEY,
  GYM_LOG_STORAGE_KEY,
  BODY_METRICS_STORAGE_KEY,
] as const
