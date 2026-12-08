/** True for Supabase/PostgREST denials such as 42501 permission denied for table. */
export function isPermissionDeniedError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '')
  return /42501|permission denied|\b403\b|row-level security|rls policy/i.test(message)
}
