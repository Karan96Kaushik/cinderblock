/** Postgres schema for v2 tables — isolated from public jsonb sync tables. */
export const V2_SCHEMA = 'cinderblock_v2' as const

export const V2_PRIVATE_BUCKET = 'cinderblock-v2-private' as const

export type V2StorageKind = 'bca' | 'form-checks'