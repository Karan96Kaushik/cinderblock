import { supabase } from '@/utils/supabase'
import { V2_SCHEMA } from './constants'
import type { V2BodyScanRow, V2ProfileRow } from './database.types'

/**
 * Supabase client scoped to the v2 schema.
 * Requires `cinderblock_v2` exposed in Project Settings → API.
 */
export function v2From<T extends string>(table: T) {
  return supabase.schema(V2_SCHEMA).from(table)
}

/** Latest profile row for the signed-in user (stub-friendly). */
export async function fetchV2Profile(userId: string): Promise<V2ProfileRow | null> {
  const { data, error } = await v2From('profiles').select('*').eq('user_id', userId).maybeSingle()
  if (error) throw error
  return data as V2ProfileRow | null
}

/** List body scans newest first. */
export async function fetchV2BodyScans(userId: string, limit = 20): Promise<V2BodyScanRow[]> {
  const { data, error } = await v2From('body_scans')
    .select('*')
    .eq('user_id', userId)
    .order('scanned_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return (data ?? []) as V2BodyScanRow[]
}

export async function upsertV2Profile(row: Partial<V2ProfileRow> & { user_id: string }): Promise<V2ProfileRow> {
  const { data, error } = await v2From('profiles').upsert(row).select('*').single()
  if (error) throw error
  return data as V2ProfileRow
}