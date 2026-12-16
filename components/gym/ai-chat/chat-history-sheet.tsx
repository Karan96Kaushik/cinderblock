import { useEffect, useState } from 'react'
import { format } from 'date-fns'
import { History, Plus, X } from 'lucide-react'
import { listChats } from '@/lib/ai-chat'
import { cn } from '@/lib/utils'

type ChatHistorySheetProps = {
  userId: string
  currentSessionId: string
  onOpen: (sessionId: string) => void
  onNewChat: () => void
  onClose: () => void
}

/** Past coach chats on this device. Opening one lets the user read and continue it. */
export function ChatHistorySheet({
  userId,
  currentSessionId,
  onOpen,
  onNewChat,
  onClose,
}: ChatHistorySheetProps) {
  const [chats] = useState(() => listChats(userId))

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Chat history"
    >
      <button
        type="button"
        aria-label="Close chat history"
        onClick={onClose}
        className="absolute inset-0 bg-background/70 backdrop-blur-sm"
      />
      <div className="relative z-10 mx-auto w-full max-w-2xl max-h-[85dvh] flex flex-col rounded-t-xl border border-b-0 border-border bg-background">
        <div className="shrink-0 flex items-center gap-3 px-4 py-3 border-b border-border/60">
          <History className="w-4 h-4 text-neon-orange shrink-0" />
          <div className="flex-1 min-w-0">
            <h2 className="font-sans text-sm font-bold text-foreground">Chat history</h2>
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              On this device only
            </p>
          </div>
          <button
            type="button"
            onClick={onNewChat}
            data-haptic="selection"
            className="shrink-0 min-h-[32px] px-3 rounded-full border border-border font-mono text-[11px] font-bold tracking-widest uppercase inline-flex items-center gap-1.5 text-muted-foreground hover:text-neon-orange hover:border-neon-orange/40"
          >
            <Plus className="w-3 h-3" />
            New chat
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 -mr-2 rounded-md text-muted-foreground hover:text-neon-orange"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
          {chats.length === 0 ? (
            <p className="px-4 py-10 text-center font-sans text-sm text-muted-foreground">
              No chats yet. They appear here once the coach replies.
            </p>
          ) : (
            <ul className="divide-y divide-border/60">
              {chats.map((chat) => {
                const isCurrent = chat.sessionId === currentSessionId
                return (
                  <li key={chat.sessionId}>
                    <button
                      type="button"
                      onClick={() => (isCurrent ? onClose() : onOpen(chat.sessionId))}
                      aria-current={isCurrent || undefined}
                      data-haptic="selection"
                      className="w-full min-h-[56px] px-4 py-3 text-left hover:bg-muted/20"
                    >
                      <span className="block truncate font-sans text-sm text-foreground">
                        {chat.title}
                      </span>
                      <span
                        className={cn(
                          'block mt-0.5 font-mono text-[10px] uppercase tracking-wider',
                          isCurrent ? 'text-neon-orange' : 'text-muted-foreground',
                        )}
                      >
                        {isCurrent ? 'Open now · ' : ''}
                        {chat.updatedAt ? format(chat.updatedAt, 'd MMM yyyy, HH:mm') : 'Older chat'}
                        {` · ${chat.messageCount} messages`}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
