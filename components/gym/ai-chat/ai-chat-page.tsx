import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Check, ChevronLeft, FileText, History, Loader2, Save, Send, Sparkles, X } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { useActiveProgram } from '@/hooks/use-active-program'
import { useWorkoutAIChat } from '@/hooks/useWorkoutAIChat'
import {
  buildContextStarters,
  buildStarters,
  coachNavState,
  contextTitle,
  parseCoachEntryContext,
  scanProgressMessage,
  type AiChatMode,
  type AiChatUiMessage,
  type CoachChip,
} from '@/lib/ai-chat'
import { showsDock } from '@/components/bottom-dock'
import { CyberGrid } from '@/components/cyber-grid'
import { CoachAssistantBubble } from '@/components/gym/ai-chat/coach-assistant-bubble'
import { ChatHistorySheet } from '@/components/gym/ai-chat/chat-history-sheet'
import { ChatStarters } from '@/components/gym/ai-chat/chat-starters'
import { programToPlaintext } from '@/lib/ai-chat'
import { paths } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { formatProgramVersionLabel } from '@/lib/program-version'

type AiChatPageProps = {
  mode: AiChatMode
  onBack: () => void
  onRequestLogin: () => void
}

type BubbleProps = {
  message: AiChatUiMessage
  hasUnsavedChanges?: boolean
  onChipSelect?: (chip: CoachChip) => void
  isChipAvailable?: (chip: CoachChip) => boolean
  onClarificationSelect?: (option: string) => void
  editsLocked?: boolean
  onToggleEdits?: (cardIds: string[], accepted: boolean) => void
  onProfileSuggestion?: (accept: boolean) => Promise<void>
}

function Bubble({
  message,
  hasUnsavedChanges,
  onChipSelect,
  isChipAvailable,
  onClarificationSelect,
  editsLocked,
  onToggleEdits,
  onProfileSuggestion,
}: BubbleProps) {
  if (message.role === 'system') {
    return (
      <div className="flex justify-start">
        <div className="max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed border border-neon-yellow/40 bg-neon-yellow/5 text-foreground font-sans whitespace-pre-wrap">
          {message.content}
        </div>
      </div>
    )
  }

  const isUser = message.role === 'user'
  return (
    <div className={cn('flex', isUser ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed',
          isUser
            ? 'bg-neon-orange text-primary-foreground font-sans whitespace-pre-wrap'
            : 'home-surface border border-border text-foreground font-sans',
        )}
      >
        {isUser ? (
          message.content
        ) : (
          <CoachAssistantBubble
            message={message}
            hasUnsavedChanges={hasUnsavedChanges}
            onChipSelect={onChipSelect}
            isChipAvailable={isChipAvailable}
            onClarificationSelect={onClarificationSelect}
            editsLocked={editsLocked}
            onToggleEdits={onToggleEdits}
            onProfileSuggestion={onProfileSuggestion}
          />
        )}
      </div>
    </div>
  )
}

export function AiChatPage({ mode, onBack, onRequestLogin }: AiChatPageProps) {
  const { pathname, state: routeState } = useLocation()
  const navigate = useNavigate()
  // The bottom dock is fixed over the page, so the composer must sit above it.
  const dockVisible = showsDock(pathname)
  const { user, isAuthenticated, isSupabaseEnabled, isLoading } = useAuth()
  const { program } = useActiveProgram()
  const [input, setInput] = useState('')
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [showPlanPreview, setShowPlanPreview] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [viewedDraft, setViewedDraft] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // All AI capabilities (create/edit/discuss) now live under one flow, seeded from the
  // active program so the AI can both discuss it and propose edits in the same chat.
  const chat = useWorkoutAIChat({
    mode,
    currentProgram: program,
    userId: user?.id ?? null,
  })

  // Prebuilt starters: grouped cards for an empty chat, plus a strip for the screen
  // the chat was opened from (an exercise, or a finished workout).
  const starters = useMemo(() => buildStarters(program), [program])
  const entryContext = useMemo(() => parseCoachEntryContext(routeState), [routeState])
  const contextStarters = useMemo(
    () => (entryContext ? buildContextStarters(entryContext) : []),
    [entryContext],
  )
  const [contextDismissed, setContextDismissed] = useState(false)
  const showContextStarters = Boolean(entryContext) && !contextDismissed

  // Opened from "Get coach feedback" after a new body scan: ask once, straight away.
  const autoAskedRef = useRef(false)
  useEffect(() => {
    if (autoAskedRef.current || entryContext?.kind !== 'after_scan' || !entryContext.autoAsk) return
    if (isLoading || !user?.id || chat.isStreaming) return
    autoAskedRef.current = true
    // Clear autoAsk from the route state so a reload or Back doesn't ask again.
    navigate(pathname, { replace: true, state: coachNavState({ ...entryContext, autoAsk: false }) })
    sendStarter(scanProgressMessage(entryContext.scanCount))
    // sendStarter is recreated each render; the ref makes this run once.
  }, [entryContext, isLoading, user?.id, chat.isStreaming, navigate, pathname])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chat.messages, chat.isStreaming])

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [input])

  useEffect(() => {
    if (!showPlanPreview) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setShowPlanPreview(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [showPlanPreview])

  const planDraft = programToPlaintext(chat.session.programDraft)
  const hasRevisedPlan = chat.session.hasProgramChanges
  /** Dot on the Plan button when the AI produced a revision the user hasn't opened yet. */
  const hasUnseenRevision = hasRevisedPlan && Boolean(planDraft) && planDraft !== viewedDraft

  function openPlanPreview() {
    setViewedDraft(planDraft)
    setShowPlanPreview(true)
  }

  // Prewritten prompts are only relevant to the current turn — show each one
  // only when the action it represents actually applies right now.
  const showViewPlan = Boolean(planDraft.trim())
  const showSave = hasRevisedPlan && chat.canSave
  /** Confirms the save in place; the next edit brings the Save button back. */
  const showSaved = saveSuccess && !hasRevisedPlan
  const showAnyPrompt = showViewPlan || showSave || showSaved

  const title = 'Discuss with AI'
  const placeholder = 'Ask anything, or say what to change…'

  async function handleSendWithText(value: string) {
    setSaveSuccess(false)
    const sent = await chat.sendMessage(value)
    if (!sent) {
      setInput((current) => current || value)
    }
  }

  function sendStarter(message: string) {
    setContextDismissed(true)
    void handleSendWithText(message)
  }

  /** Action chips run locally; only "send" chips go back to the coach. */
  function handleChip(chip: CoachChip) {
    if (chip.action === 'save') void handleSave()
    else if (chip.action === 'view_plan') openPlanPreview()
    else void handleSendWithText(chip.label)
  }

  function isChipAvailable(chip: CoachChip): boolean {
    if (chip.action === 'save') return showSave
    if (chip.action === 'view_plan') return showViewPlan
    return true
  }

  async function handleSend() {
    const value = input
    setInput('')
    await handleSendWithText(value)
  }

  async function handleSave() {
    const result = await chat.saveDraft()
    setSaveSuccess(result.ok)
    // The outcome, good or bad, shows in the chat, so get the sheet out of the way.
    setShowPlanPreview(false)
  }

  function switchChat(open: () => void) {
    open()
    setSaveSuccess(false)
    setViewedDraft(null)
    setShowHistory(false)
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-neon-orange" />
      </div>
    )
  }

  if (!isSupabaseEnabled || !isAuthenticated) {
    return (
      <div className="min-h-screen bg-background relative overflow-hidden">
        <CyberGrid />
        <div className="relative z-10 max-w-lg mx-auto px-4 pt-24">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-2 font-mono text-xs text-muted-foreground hover:text-neon-orange mb-6"
          >
            <ChevronLeft className="w-4 h-4" />
            Back
          </button>
          <div className="home-surface border border-border rounded-lg p-6">
            <img src="/images/coach.jpg" alt="Coach" className="w-12 h-12 rounded-full object-cover mb-3" />
            <h1 className="font-sans text-xl font-bold text-foreground mb-2">{title}</h1>
            <p className="font-mono text-xs text-muted-foreground leading-relaxed mb-5">
              Sign in to chat with your coach and keep your plan in sync.
            </p>
            <button
              type="button"
              onClick={onRequestLogin}
              data-haptic="success"
              className="w-full min-h-[48px] rounded-lg font-mono text-sm font-bold tracking-widest uppercase bg-neon-orange text-primary-foreground"
            >
              Sign in to continue
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="h-dvh bg-background relative overflow-hidden flex flex-col">
      <CyberGrid />
      <header className="relative z-10 shrink-0 border-b border-border/60 bg-background/90 backdrop-blur-sm">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 -ml-2 rounded-md text-muted-foreground hover:text-neon-orange"
            aria-label="Back"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <img src="/images/coach.jpg" alt="" className="w-9 h-9 rounded-full object-cover" />
          <div className="flex-1 min-w-0">
            <h1 className="font-sans text-base font-bold text-foreground truncate">{title}</h1>
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              {program.name} · {formatProgramVersionLabel(program.version)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowHistory(true)}
            disabled={chat.isStreaming || chat.isSaving}
            data-haptic="selection"
            className="p-2 -mr-2 rounded-md text-muted-foreground hover:text-neon-orange disabled:opacity-40"
            aria-label="Chat history"
            title="Chat history"
          >
            <History className="w-5 h-5" />
          </button>
        </div>
      </header>

      <main className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <div className="max-w-2xl mx-auto px-4 py-4 space-y-3">
          {!chat.configured && (
            <div className="rounded-lg border border-neon-yellow/40 bg-neon-yellow/5 px-3 py-2 font-mono text-xs text-neon-yellow">
              The coach is unavailable right now. Please try again later.
            </div>
          )}

          {chat.messages.length === 0 && (
            <ChatStarters
              variant="grid"
              title="What do you want to work on? Tap one, or type your own below."
              starters={starters}
              disabled={chat.isStreaming || !chat.configured}
              onSend={sendStarter}
            />
          )}

          {chat.messages.map((message) => (
            <Bubble
              key={message.id}
              message={message}
              hasUnsavedChanges={hasRevisedPlan}
              onChipSelect={handleChip}
              isChipAvailable={isChipAvailable}
              onClarificationSelect={(option) => void handleSendWithText(option)}
              editsLocked={chat.isStreaming || chat.isSaving}
              onToggleEdits={(cardIds, accepted) => chat.setCardsAccepted(message.id, cardIds, accepted)}
              onProfileSuggestion={(accept) => chat.answerProfileSuggestion(message.id, accept)}
            />
          ))}

          {chat.error && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 font-mono text-xs text-destructive">
              {chat.error}
              {chat.needsReauth && (
                <button
                  type="button"
                  onClick={onRequestLogin}
                  className="block mt-2 underline text-neon-orange"
                >
                  Sign in again
                </button>
              )}
            </div>
          )}

          {chat.hardFailure && (
            <div className="rounded-lg border border-border home-surface p-4 space-y-3">
              <p className="font-sans text-sm text-foreground">{chat.hardFailure.message}</p>
              <p className="font-mono text-xs text-muted-foreground">
                Your draft is still saved locally — you can keep chatting or retry Save.
              </p>
              {chat.reportSentId ? (
                <p className="font-mono text-xs text-neon-orange">
                  Report sent ({chat.reportSentId.slice(0, 8)}…)
                </p>
              ) : (
                <button
                  type="button"
                  disabled={chat.isReporting}
                  onClick={() => chat.reportIssue()}
                  className="min-h-[40px] px-4 rounded-lg border border-border font-mono text-xs uppercase tracking-wider text-muted-foreground hover:text-neon-orange hover:border-neon-orange/40"
                >
                  {chat.isReporting ? 'Sending…' : 'Report for review'}
                </button>
              )}
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </main>

      <footer
        className={cn(
          'relative z-10 shrink-0 border-t border-border/60 bg-background/90 backdrop-blur-sm',
          dockVisible ? 'pb-[calc(5.5rem+env(safe-area-inset-bottom))]' : 'pb-[env(safe-area-inset-bottom)]',
        )}
      >
        {showContextStarters && entryContext && (
          <div className="max-w-2xl mx-auto px-4">
            <ChatStarters
              variant="strip"
              title={contextTitle(entryContext)}
              starters={contextStarters}
              disabled={chat.isStreaming || chat.isSaving}
              onSend={sendStarter}
              onDismiss={() => setContextDismissed(true)}
            />
          </div>
        )}
        {showAnyPrompt && (
          <div
            className="max-w-2xl mx-auto px-4 pt-3 flex items-center gap-2 overflow-x-auto scrollbar-none"
            style={{ scrollbarWidth: 'none' }}
          >
            {showViewPlan && (
              <button
                type="button"
                onClick={openPlanPreview}
                data-haptic="selection"
                title={hasRevisedPlan ? 'View revised plan' : 'View current plan'}
                className="relative shrink-0 min-h-[32px] px-3 rounded-full font-mono text-[11px] font-bold tracking-widest uppercase transition-colors inline-flex items-center gap-1.5 border border-border text-muted-foreground hover:text-neon-orange hover:border-neon-orange/40"
              >
                <FileText className="w-3 h-3" />
                View Plan
                {hasUnseenRevision && (
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-neon-orange animate-pulse" />
                )}
              </button>
            )}
            {showSave && (
              <button
                type="button"
                disabled={!chat.canSave}
                onClick={handleSave}
                data-haptic="success"
                className={cn(
                  'shrink-0 min-h-[32px] px-3 rounded-full font-mono text-[11px] font-bold tracking-widest uppercase transition-opacity inline-flex items-center gap-1.5',
                  chat.canSave
                    ? 'bg-neon-orange text-primary-foreground'
                    : 'bg-muted text-muted-foreground cursor-not-allowed',
                )}
              >
                <Save className="w-3 h-3" />
                {chat.isSaving ? 'Saving…' : 'Save'}
              </button>
            )}
            {showSaved && (
              <span
                role="status"
                className="shrink-0 min-h-[32px] px-3 font-mono text-[11px] font-bold tracking-widest uppercase inline-flex items-center gap-1.5 text-neon-orange"
              >
                <Check className="w-3 h-3" />
                Plan saved
              </span>
            )}
          </div>
        )}
        <div className="max-w-2xl mx-auto px-4 pt-2 pb-3 flex items-end gap-2">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void handleSend()
              }
            }}
            disabled={chat.isStreaming || chat.isSaving}
            placeholder={placeholder}
            rows={1}
            aria-label="Message"
            className="flex-1 min-h-[48px] max-h-40 resize-none overflow-y-auto rounded-lg border border-border bg-background px-3 py-3 font-sans text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-neon-orange/60 leading-relaxed"
          />
          {chat.isStreaming ? (
            <button
              type="button"
              onClick={chat.cancelStream}
              className="min-h-[48px] min-w-[48px] rounded-lg border border-border text-muted-foreground font-mono text-xs shrink-0"
            >
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={!input.trim() || chat.isSaving}
              data-haptic="selection"
              className="min-h-[48px] min-w-[48px] rounded-lg bg-neon-orange text-primary-foreground flex items-center justify-center disabled:opacity-40 shrink-0"
              aria-label="Send"
            >
              <Send className="w-4 h-4" />
            </button>
          )}
        </div>
        <p className="max-w-2xl mx-auto px-4 pb-2 font-mono text-[10px] text-muted-foreground [@media(pointer:coarse)]:hidden">
          Enter to send · Shift+Enter for new line
        </p>
      </footer>

      {showHistory && user && (
        <ChatHistorySheet
          userId={user.id}
          currentSessionId={chat.session.sessionId}
          onOpen={(sessionId) => switchChat(() => chat.openChat(sessionId))}
          onNewChat={() => switchChat(chat.startNewChat)}
          onClose={() => setShowHistory(false)}
        />
      )}

      {showPlanPreview && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Plan preview"
        >
          <button
            type="button"
            aria-label="Close plan preview"
            onClick={() => setShowPlanPreview(false)}
            className="absolute inset-0 bg-background/70 backdrop-blur-sm"
          />
          <div className="relative z-10 mx-auto w-full max-w-2xl max-h-[85dvh] flex flex-col rounded-t-xl border border-b-0 border-border bg-background">
            <div className="shrink-0 flex items-center gap-3 px-4 py-3 border-b border-border/60">
              <FileText className="w-4 h-4 text-neon-orange shrink-0" />
              <div className="flex-1 min-w-0">
                <h2 className="font-sans text-sm font-bold text-foreground truncate">
                  {hasRevisedPlan ? 'Revised plan (draft)' : 'Current plan'}
                </h2>
                <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  {hasRevisedPlan
                    ? 'Not saved yet — review before saving'
                    : `${program.name} · ${formatProgramVersionLabel(program.version)}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPlanPreview(false)}
                aria-label="Close"
                className="p-2 -mr-2 rounded-md text-muted-foreground hover:text-neon-orange"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3">
              <pre className="font-mono text-xs leading-relaxed text-foreground whitespace-pre-wrap break-words">
                {planDraft}
              </pre>
            </div>

            <div className="shrink-0 border-t border-border/60 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex items-center gap-3">
              <p className="flex-1 font-mono text-[10px] text-muted-foreground leading-relaxed">
                {chat.canSave
                  ? 'Saving applies this program as your active plan.'
                  : hasRevisedPlan
                    ? 'Finish the conversation before saving.'
                    : 'No AI changes yet — ask for edits in the chat.'}
              </p>
              <button
                type="button"
                disabled={!chat.canSave}
                onClick={() => void handleSave()}
                data-haptic="success"
                className={cn(
                  'min-h-[40px] px-4 rounded-lg font-mono text-xs font-bold tracking-widest uppercase transition-opacity shrink-0',
                  chat.canSave
                    ? 'bg-neon-orange text-primary-foreground'
                    : 'bg-muted text-muted-foreground cursor-not-allowed',
                )}
              >
                {chat.isSaving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** Helper for deep-links from home. */
export function aiChatPath(mode: AiChatMode): string {
  return paths.aiChat(mode)
}
