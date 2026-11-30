/** SHA-256 hex digest for BCA file deduplication. */
export async function sha256Hex(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const hash = await crypto.subtle.digest('SHA-256', buffer)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const BCA_STORAGE_BUCKET = 'bca-uploads'

export function bcaStoragePath(userId: string, fileId: string, ext: string): string {
  const safeExt = ext.replace(/^\./, '')
  return `${userId}/bca/${fileId}.${safeExt}`
}