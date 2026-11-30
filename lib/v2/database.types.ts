export type BodyScanSource = 'upload' | 'printout_history' | 'manual'
export type BodySegment = 'RA' | 'LA' | 'TR' | 'RL' | 'LL'
export type FoodLogSource = 'photo' | 'text' | 'barcode' | 'manual'
export type PlanChangeOp = 'swap' | 'set' | 'add' | 'remove' | 'schedule'

export type V2ProfileRow = {
  user_id: string
  display_name: string | null
  sex: 'M' | 'F' | 'other' | null
  birth_year: number | null
  height_cm: number | null
  experience: 'beginner' | 'some' | 'experienced' | null
  equipment: string[]
  training_days_per_week: number | null
  onboarding_completed_at: string | null
  notes: string | null
  metadata: Record<string, unknown>
  created_at: string
  updated_at: string
}

export type V2BodyScanRow = {
  id: string
  user_id: string
  device_brand: string | null
  device_model: string | null
  scanned_at: string
  source: BodyScanSource
  raw_file_path: string | null
  file_sha256: string | null
  extraction_confidence: number | null
  needs_review: boolean
  reviewed_at: string | null
  weight_kg: number | null
  smm_kg: number | null
  bfm_kg: number | null
  pbf_pct: number | null
  ffm_kg: number | null
  tbw_l: number | null
  bmr_kcal: number | null
  visceral_fat_level: number | null
  phase_angle_deg: number | null
  score: number | null
  data: Record<string, unknown>
  created_at: string
}

export type V2BodyScanSegmentRow = {
  scan_id: string
  segment: BodySegment
  lean_kg: number | null
  lean_pct_ideal: number | null
  fat_kg: number | null
  fat_pct_ideal: number | null
}

export type V2NutritionTargetsRow = {
  user_id: string
  goal: 'fat_loss' | 'recomp' | 'muscle_gain' | 'maintain' | null
  target_weight_kg: number | null
  tdee_kcal: number | null
  target_kcal: number | null
  protein_g: number | null
  carbs_g: number | null
  fat_g: number | null
  derived_from_scan_id: string | null
  notes: string | null
  updated_at: string
}

export type V2FoodLogRow = {
  id: string
  user_id: string
  eaten_at: string
  meal: string | null
  source: FoodLogSource
  items: unknown[]
  totals: Record<string, unknown>
  photo_path: string | null
  created_at: string
}

export type V2FormCheckRow = {
  id: string
  user_id: string
  exercise_name: string
  logged_date: string | null
  set_ref: string | null
  video_path: string
  pose_summary: Record<string, unknown> | null
  result: Record<string, unknown> | null
  model: string | null
  created_at: string
  expires_at: string | null
}

export type V2CoachMessageRow = {
  id: string
  user_id: string
  program_id: string | null
  role: 'user' | 'assistant' | 'system'
  content: Record<string, unknown>
  model: string | null
  created_at: string
}

export type V2PlanChangeRow = {
  id: string
  user_id: string
  coach_message_id: string | null
  program_id: string | null
  op: PlanChangeOp
  payload: Record<string, unknown>
  applied_at: string | null
  rejected_at: string | null
  created_at: string
}

/** Minimal Database shape for supabase-js `.schema('cinderblock_v2')`. */
export type V2Database = {
  cinderblock_v2: {
    Tables: {
      profiles: { Row: V2ProfileRow; Insert: Partial<V2ProfileRow> & { user_id: string }; Update: Partial<V2ProfileRow> }
      body_scans: { Row: V2BodyScanRow; Insert: Partial<V2BodyScanRow> & { user_id: string; scanned_at: string }; Update: Partial<V2BodyScanRow> }
      body_scan_segments: { Row: V2BodyScanSegmentRow; Insert: V2BodyScanSegmentRow; Update: Partial<V2BodyScanSegmentRow> }
      nutrition_targets: { Row: V2NutritionTargetsRow; Insert: Partial<V2NutritionTargetsRow> & { user_id: string }; Update: Partial<V2NutritionTargetsRow> }
      food_logs: { Row: V2FoodLogRow; Insert: Partial<V2FoodLogRow> & { user_id: string; eaten_at: string }; Update: Partial<V2FoodLogRow> }
      form_checks: { Row: V2FormCheckRow; Insert: Partial<V2FormCheckRow> & { user_id: string; exercise_name: string; video_path: string }; Update: Partial<V2FormCheckRow> }
      coach_messages: { Row: V2CoachMessageRow; Insert: Partial<V2CoachMessageRow> & { user_id: string; role: V2CoachMessageRow['role']; content: Record<string, unknown> }; Update: Partial<V2CoachMessageRow> }
      plan_changes: { Row: V2PlanChangeRow; Insert: Partial<V2PlanChangeRow> & { user_id: string; op: PlanChangeOp; payload: Record<string, unknown> }; Update: Partial<V2PlanChangeRow> }
    }
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: Record<string, never>
  }
}
