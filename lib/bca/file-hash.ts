/** SHA-256 hex digest for BCA file deduplication. */
export async function sha256Hex(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const hash = await crypto.subtle.digest('SHA-256', buffer)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Raw base64 (no data-URL prefix) for the parse Lambda when storage upload is unavailable. */
export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export const BCA_STORAGE_BUCKET = 'bca-uploads'

export function bcaStoragePath(userId: string, fileId: string, ext: string): string {
  const safeExt = ext.replace(/^\./, '')
  return `${userId}/bca/${fileId}.${safeExt}`
}