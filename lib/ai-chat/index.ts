export {
  AI_CHAT_MAX_MESSAGE_CHARS,
  AI_CHAT_MAX_PLAN_CONTEXT_CHARS,
  AI_CHAT_MAX_RECENT_TURNS,
  AI_CHAT_MAX_SCAN_CONTEXT_CHARS,
  AI_CHAT_MAX_SUMMARY_CHARS,
  AI_CHAT_MAX_TURN_CONTENT_CHARS,
  AI_CHAT_SCHEMA_VERSION,
  foldOverflowIntoSummary,
  parseAssistantPayload,
  stripPlanBlock,
  PLAN_END,
  PLAN_READY_TOKEN,
  PLAN_START,
  STREAM_ERROR_MARKER,
  SUMMARY_END,
  SUMMARY_START,
  trimRecentTurns,
} from './parse-sentinels'
export { STREAM_FLUSH_CHAR, STREAM_FLUSH_PAD, stripStreamFlushPad } from './stream-flush'
export type {
  AiChatMode,
  ChatRole,
  ChatTurn,
  ParseAssistantOptions,
  ParsedAssistantPayload,
} from './parse-sentinels'
export { programToPlaintext } from './plaintext-plan'
export {
  diffPlaintextPlans,
  formatPlanChangeOp,
  formatPlanDiffForPrompt,
  planChangeCardsFromOps,
} from './plan-diff'
export type { PlanChangeCard, PlanDiffSummary } from './plan-diff'
export {
  coachReplySchema,
  COACH_SAY_MAX,
  parseCoachReply,
  type CoachIntent,
  type CoachReply,
  type PlanChangeOp,
} from './coach-reply'
export { replayEdits } from './edit-history'
export { applyPlanChangeOps } from './apply-plan-ops'
export type { ApplyOpsResult } from './apply-plan-ops'
export { checkOpsScope } from './scope-ops'
export type { ScopeOpsResult } from './scope-ops'
export {
  evaluateCoachReply,
  noteOutcome,
  presentCoachReply,
  type CoachOutcome,
  type EditState,
} from './coach-outcome'
export { calmReply } from './calm-wording'
export { describeAppliedEdits, describeWeek } from './coach-summary'
export { programToCoachContext } from './program-context'
export { inferChipAction, normalizeChips, COACH_CHIP_ACTIONS } from './chips'
export type { CoachChip, CoachChipAction } from './chips'
export {
  buildContextStarters,
  buildStarters,
  coachNavState,
  contextTitle,
  scanProgressMessage,
  parseCoachEntryContext,
  planExercises,
  STARTER_GROUP_LABELS,
  todaysWorkout,
} from './starters'
export type { CoachEntryContext, Starter, StarterGroup, StarterStep } from './starters'

export { listChats, persistChat, restoreChat } from './chat-storage'
export type { AiChatSessionState, AiChatUiMessage, ChatHistoryEntry } from './chat-storage'
