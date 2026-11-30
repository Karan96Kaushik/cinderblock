const MAX_LONG_EDGE_PX = 2000
const JPEG_QUALITY = 0.82

export type PreparedBcaFile = {
  blob: Blob
  mimeType: string
  fileName: string
}

function isPdf(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
}

/**
 * Downscale photos to ~2000px long edge JPEG; pass PDFs through unchanged.
 */
export async function prepareBcaUpload(file: File): Promise<PreparedBcaFile> {
  if (isPdf(file)) {
    return { blob: file, mimeType: 'application/pdf', fileName: file.name }
  }

  if (!file.type.startsWith('image/')) {
    throw new Error('Upload a photo (JPEG/PNG/WebP) or PDF body-composition report.')
  }

  const bitmap = await createImageBitmap(file)
  const longEdge = Math.max(bitmap.width, bitmap.height)
  const scale = longEdge > MAX_LONG_EDGE_PX ? MAX_LONG_EDGE_PX / longEdge : 1
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not prepare image')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image encode failed'))),
      'image/jpeg',
      JPEG_QUALITY,
    )
  })

  const base = file.name.replace(/\.[^.]+$/, '') || 'bca-scan'
  return { blob, mimeType: 'image/jpeg', fileName: `${base}.jpg` }
}