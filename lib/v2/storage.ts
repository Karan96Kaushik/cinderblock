import { supabase } from '@/utils/supabase'
import { V2_PRIVATE_BUCKET, type V2StorageKind } from './constants'

export function buildV2StoragePath(args: {
  userId: string
  kind: V2StorageKind
  entityId: string
  fileName: string
}): string {
  const safeName = args.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')
  return `${args.userId}/${args.kind}/${args.entityId}/${safeName}`
}

/**
 * Preferred upload path for large BCA / form videos (avoids Lambda 6 MB limit).
 * Uses createSignedUploadUrl when available; falls back to direct authenticated upload.
 */
export async function uploadToV2PrivateBucket(
  path: string,
  body: Blob | ArrayBuffer | File,
  options?: { contentType?: string; upsert?: boolean },
): Promise<{ path: string }> {
  const contentType = options?.contentType ?? (body instanceof File ? body.type : 'application/octet-stream')

  const signed = await supabase.storage.from(V2_PRIVATE_BUCKET).createSignedUploadUrl(path)
  if (!signed.error && signed.data?.signedUrl) {
    const put = await fetch(signed.data.signedUrl, {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body,
    })
    if (!put.ok) {
      throw new Error(`signed upload failed (${put.status})`)
    }
    return { path }
  }

  const { error } = await supabase.storage.from(V2_PRIVATE_BUCKET).upload(path, body, {
    contentType,
    upsert: options?.upsert ?? false,
  })
  if (error) throw error
  return { path }
}

export async function createV2PrivateReadUrl(path: string, expiresInSeconds = 3600): Promise<string> {
  const { data, error } = await supabase.storage
    .from(V2_PRIVATE_BUCKET)
    .createSignedUrl(path, expiresInSeconds)
  if (error) throw error
  if (!data?.signedUrl) throw new Error('missing signedUrl')
  return data.signedUrl
}