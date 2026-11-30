import { useEffect, useRef, useState } from 'react'
import { Loader2, ScanBarcode } from 'lucide-react'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { createBarcodeScanner } from '@/lib/nutrition/barcode-scan'
import { lookupBarcode } from '@/lib/nutrition/open-food-facts'
import type { FoodLogItem } from '@/lib/nutrition/types'

type BarcodeScannerSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onFound: (item: FoodLogItem) => void
}

export function BarcodeScannerSheet({ open, onOpenChange, onFound }: BarcodeScannerSheetProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState<string>('Tap start to open the camera')
  const [busy, setBusy] = useState(false)
  const stopRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!open) {
      stopRef.current?.()
      stopRef.current = null
      return
    }
    return () => {
      stopRef.current?.()
      stopRef.current = null
    }
  }, [open])

  const startScan = async () => {
    const video = videoRef.current
    if (!video) return
    setBusy(true)
    setStatus('Starting camera…')
    try {
      const session = await createBarcodeScanner(video, {
        onDetected: async (code) => {
          setStatus(`Looking up ${code}…`)
          const item = await lookupBarcode(code)
          if (item) {
            stopRef.current?.()
            stopRef.current = null
            onFound(item)
            onOpenChange(false)
          } else {
            setStatus('Product not in Open Food Facts. Try manual entry.')
          }
        },
        onError: (msg) => setStatus(msg),
      })
      stopRef.current = session.stop
      setStatus('Aim at a barcode')
    } catch {
      setStatus('Camera permission denied or unavailable.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-3xl pb-8">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <ScanBarcode className="w-5 h-5" /> Scan barcode
          </SheetTitle>
        </SheetHeader>
        <div className="mt-4 space-y-3">
          <video ref={videoRef} className="w-full aspect-video rounded-xl bg-black object-cover" muted playsInline />
          <p className="text-sm text-muted-foreground text-center">{status}</p>
          <Button type="button" className="w-full" disabled={busy} onClick={() => void startScan()}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Start camera'}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}