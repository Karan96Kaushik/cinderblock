import { useState } from 'react'
import { describeProfileUpdate, type ProfileUpdate } from '@/lib/profile/training-profile'

type ProfileSuggestionCardProps = {
  update: ProfileUpdate
  status: 'open' | 'saved' | 'dismissed'
  onAnswer?: (accept: boolean) => Promise<void>
}

/** Offers to save something the user just told the coach. Nothing is saved without a tap. */
export function ProfileSuggestionCard({ update, status, onAnswer }: ProfileSuggestionCardProps) {
  const [busy, setBusy] = useState(false)
  if (status === 'dismissed') return null

  const answer = async (accept: boolean) => {
    setBusy(true)
    await onAnswer?.(accept)
    setBusy(false)
  }

  return (
    <div className="rounded-lg border border-border px-3 py-2.5 space-y-2">
      <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
        {status === 'saved' ? 'Saved to your profile' : 'Save to your profile?'}
      </p>
      <ul className="space-y-1 text-sm text-foreground">
        {describeProfileUpdate(update).map((line) => (
          <li key={line} className="break-words">
            {line}
          </li>
        ))}
      </ul>
      {status === 'open' ? (
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void answer(true)}
            data-haptic="success"
            className="min-h-[32px] px-3 rounded-full font-sans text-xs font-medium bg-neon-orange/15 border border-neon-orange/50 text-neon-orange hover:bg-neon-orange/25 disabled:opacity-50"
          >
            {busy ? 'Saving…' : 'Save to profile'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void answer(false)}
            data-haptic="selection"
            className="min-h-[32px] px-3 rounded-full font-sans text-xs font-medium border border-border text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            Not now
          </button>
        </div>
      ) : null}
    </div>
  )
}
