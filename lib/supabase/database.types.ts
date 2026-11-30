import type { AppSettings } from '@/lib/settings'
import type { ActivePlanPayload } from '@/lib/active-plan'
import type { TrainingLogsBackup } from '@/lib/training-backup'
import type { ProgramDocument } from '@/lib/program-json'

import type { BcaDocument } from '@/lib/bca/schema'
import type { V2Database } from '@/lib/v2/database.types'


export type UserSettingsRow = {
  user_id: string
  settings: AppSettings
  updated_at: string
}

export type UserActivePlanRow = {
  user_id: string
  plan: ActivePlanPayload
  updated_at: string
}

export type UserBackupRow = {
  id: string
  user_id: string
  device_id: string
  payload: TrainingLogsBackup
  label: string | null
  created_at: string
}

export type UserTrainingLogRow = {
  user_id: string
  device_id: string
  payload: TrainingLogsBackup
  updated_at: string
}

export type AiChatReportRow = {
  id: string
  user_id: string | null
  created_at: string
  chat_history: unknown
  plaintext_draft: string | null
  running_summary: string | null
  json_attempts: unknown
  validator_errors: unknown
  schema_version: string | null
}

export type UserProgramVersionRow = {
  id: string
  user_id: string
  program_id: string
  version: string
  program: ProgramDocument
  source: string
  note: string | null
  created_at: string
}

export type BodyScanSource = 'upload' | 'printout_history' | 'manual'
export type BodySegmentCode = 'RA' | 'LA' | 'TR' | 'RL' | 'LL'

export type BodyScanRow = {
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
  data: BcaDocument
  created_at: string
  updated_at: string
}

export type BodyScanSegmentRow = {
  scan_id: string
  segment: BodySegmentCode
  lean_kg: number | null
  lean_pct_ideal: number | null
  fat_kg: number | null
  fat_pct_ideal: number | null
}

export type Database = {
  public: {
    Tables: {
      user_settings: {
        Row: UserSettingsRow
        Insert: {
          user_id: string
          settings: AppSettings
          updated_at?: string
        }
        Update: {
          settings?: AppSettings
          updated_at?: string
        }
        Relationships: []
      }
      user_active_plan: {
        Row: UserActivePlanRow
        Insert: {
          user_id: string
          plan: ActivePlanPayload
          updated_at?: string
        }
        Update: {
          plan?: ActivePlanPayload
          updated_at?: string
        }
        Relationships: []
      }
      user_backups: {
        Row: UserBackupRow
        Insert: {
          id?: string
          user_id: string
          device_id: string
          payload: TrainingLogsBackup
          label?: string | null
          created_at?: string
        }
        Update: {
          payload?: TrainingLogsBackup
          label?: string | null
          device_id?: string
        }
        Relationships: []
      }
      user_training_logs: {
        Row: UserTrainingLogRow
        Insert: {
          user_id: string
          device_id: string
          payload: TrainingLogsBackup
          updated_at?: string
        }
        Update: {
          payload?: TrainingLogsBackup
          updated_at?: string
        }
        Relationships: []
      }
      ai_chat_reports: {
        Row: AiChatReportRow
        Insert: {
          id?: string
          user_id?: string | null
          created_at?: string
          chat_history?: unknown
          plaintext_draft?: string | null
          running_summary?: string | null
          json_attempts?: unknown
          validator_errors?: unknown
          schema_version?: string | null
        }
        Update: {
          chat_history?: unknown
          plaintext_draft?: string | null
          running_summary?: string | null
          json_attempts?: unknown
          validator_errors?: unknown
          schema_version?: string | null
        }
        Relationships: []
      }
      user_program_versions: {
        Row: UserProgramVersionRow
        Insert: {
          id?: string
          user_id: string
          program_id: string
          version: string
          program: ProgramDocument
          source?: string
          note?: string | null
          created_at?: string
        }
        Update: {
          note?: string | null
        }
        Relationships: []
      }
      body_scans: {
        Row: BodyScanRow
        Insert: {
          id?: string
          user_id: string
          device_brand?: string | null
          device_model?: string | null
          scanned_at: string
          source?: BodyScanSource
          raw_file_path?: string | null
          file_sha256?: string | null
          extraction_confidence?: number | null
          needs_review?: boolean
          reviewed_at?: string | null
          weight_kg?: number | null
          smm_kg?: number | null
          bfm_kg?: number | null
          pbf_pct?: number | null
          ffm_kg?: number | null
          tbw_l?: number | null
          bmr_kcal?: number | null
          visceral_fat_level?: number | null
          phase_angle_deg?: number | null
          score?: number | null
          data?: BcaDocument
          created_at?: string
          updated_at?: string
        }
        Update: Partial<BodyScanRow>
        Relationships: []
      }
      body_scan_segments: {
        Row: BodyScanSegmentRow
        Insert: BodyScanSegmentRow
        Update: Partial<BodyScanSegmentRow>
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
  cinderblock_v2: V2Database['cinderblock_v2']
}
