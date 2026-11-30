type DetectedBarcode = { rawValue: string }

export type BarcodeScanCallbacks = {
  onDetected: (code: string) => void
  onError?: (message: string) => void
}

export async function createBarcodeScanner(
  video: HTMLVideoElement,
  callbacks: BarcodeScanCallbacks,
): Promise<{ stop: () => void }> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'environment' },
    audio: false,
  })
  video.srcObject = stream
  video.setAttribute('playsinline', 'true')
  await video.play()

  let stopped = false
  let lastCode = ''
  let lastAt = 0

  const emit = (code: string) => {
    const now = Date.now()
    if (code === lastCode && now - lastAt < 1500) return
    lastCode = code
    lastAt = now
    callbacks.onDetected(code)
  }

  const detector = await createDetector()
  if (detector) {
    const tick = async () => {
      if (stopped) return
      try {
        const codes = (await detector.detect(video)) as DetectedBarcode[]
        const hit = codes.find((c) => c.rawValue?.trim())
        if (hit?.rawValue) emit(hit.rawValue.trim())
      } catch {
        // frame may be empty while camera warms up
      }
      if (!stopped) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    return {
      stop: () => {
        stopped = true
        stream.getTracks().forEach((t) => t.stop())
      },
    }
  }

  const { readBarcodesFromImageData } = await import('zxing-wasm/reader')
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const tick = () => {
    if (stopped || !ctx) return
    const w = video.videoWidth
    const h = video.videoHeight
    if (w > 0 && h > 0) {
      canvas.width = w
      canvas.height = h
      ctx.drawImage(video, 0, 0, w, h)
      const imageData = ctx.getImageData(0, 0, w, h)
      void readBarcodesFromImageData(imageData, {
        tryHarder: true,
        formats: ['EAN-13', 'EAN-8', 'UPC-A', 'UPC-E', 'Code128', 'QRCode'],
      })
        .then((results) => {
          const hit = results.find((r) => r.text?.trim())
          if (hit?.text) emit(hit.text.trim())
        })
        .catch(() => undefined)
    }
    if (!stopped) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)

  return {
    stop: () => {
      stopped = true
      stream.getTracks().forEach((t) => t.stop())
    },
  }
}

async function createDetector(): Promise<{ detect: (source: ImageBitmapSource) => Promise<DetectedBarcode[]> } | null> {
  if (typeof BarcodeDetector !== 'undefined') {
    try {
      const supported = await BarcodeDetector.getSupportedFormats()
      if (supported.length > 0) {
        return new BarcodeDetector({ formats: supported })
      }
    } catch {
      return null
    }
  }
  try {
    const { BarcodeDetector: Polyfill } = await import('barcode-detector/ponyfill')
    return new Polyfill({
      formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'qr_code'],
    })
  } catch {
    return null
  }
}