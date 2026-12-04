export function ConfirmRow({
  label,
  onConfirm,
  onCancel,
}: {
  label: string
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <div className="px-3 py-2 space-y-2">
      <p className="font-mono text-xs text-muted-foreground">{label}</p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onConfirm}
          data-haptic="warning"
          className="min-h-11 px-3 rounded-md bg-neon-red/20 border border-neon-red/40 font-mono text-xs text-neon-red"
        >
          Confirm
        </button>
        <button
          type="button"
          onClick={onCancel}
          data-haptic="light"
          className="min-h-11 px-3 rounded-md border border-border font-mono text-xs text-muted-foreground"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
