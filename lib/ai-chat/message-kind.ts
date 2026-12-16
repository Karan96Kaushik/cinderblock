import type { ChatTurn } from './parse-sentinels'

/**
 * Word-level checks that back up the coach's own reading of a message, so a misread
 * statement cannot rewrite the plan and training days only change on request.
 * Relative imports only: this file is bundled into the ai-chat Lambda.
 */

const VERBS =
  'change|swap|replace|switch|substitute|add|include|remove|delete|drop|cut|skip|update|create|build|rewrite|rework|redo|increase|decrease|reduce|raise|lower|boost|bump|adjust|tweak|modify|edit|fix|move|rename|shorten|lengthen|make|set|put|give|turn|keep|restructure|reorgani[sz]e|reshuffle|overhaul|redesign|rebuild|split|plan|design|adapt|tailor|go'

/** An instruction at the start of a clause, or a phrase that asks for something. */
const REQUEST = new RegExp(
  [
    `(?:^|[.!;:,\\n–—-]\\s*|\\b(?:so|please|then|just)\\s+)(?:${VERBS})\\b`,
    `\\b(?:can|could|would|will) (?:you|we)\\b`,
    `\\bplease\\b`,
    `\\bI(?:['’]d| would) (?:like|love|prefer|rather)\\b`,
    `\\bI (?:want|wish|need (?:you|to|more|less|fewer|an?|it|my))\\b`,
    `\\blet['’]?s\\b`,
    `\\bhelp me\\b`,
    `\\binstead\\b`,
  ].join('|'),
  'i',
)

const STATEMENT =
  /^\s*(?:(?:btw|by the way|fyi|just so you know|for (?:your )?(?:info|information|context|reference)|also|oh|hi|hey|ok|okay|so|actually|note)\b[\s,:.!-]*)*(?:I|I['’](?:m|ve|ll)|my|we|we['’](?:re|ve)|the|it|it['’]s|this|there)\b/i

/** True for "Btw, I do two muscle groups in a day": the user tells us something and asks for nothing. */
export function isStatement(message: string): boolean {
  return STATEMENT.test(message) && !message.includes('?') && !REQUEST.test(message)
}

/** True for "Why this split?" and "explain RPE", so the app can say what the message was. */
export function isQuestion(message: string): boolean {
  return (
    message.includes('?') ||
    /^\s*(?:why|what|how|when|which|who|where|is|are|do|does|did|should|can|could|would|will|explain|tell me)\b/i.test(
      message,
    )
  )
}

const CONFIRMS =
  /^\s*(?:yes|yeah|yep|yup|sure|ok|okay|please|please do|go ahead|go for it|do it|do that|sounds good|perfect|great)\b/i

/** Marks a history entry where the coach asked a clarifying question. */
export const ASKED_NOTE = '[App note: asked the user:'

/** True when the message answers a clarifying question, so "My knee" is a reply, not news. */
export function answersClarification(recentTurns: ChatTurn[]): boolean {
  const last = recentTurns[recentTurns.length - 1]
  return last?.role === 'assistant' && last.content.includes(ASKED_NOTE)
}

const NUMBERS: Record<string, number> = {
  one: 1, once: 1, two: 2, twice: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
}
const N = '([1-7]|one|once|two|twice|three|four|five|six|seven)'
const DAY_TARGETS = [
  new RegExp(`\\b${N}(?:[ -]?(?:(?:training|gym|workout) )?(?:days?|sessions?|workouts?|times?|x))? (?:a|per|each|every) week\\b`, 'i'),
  new RegExp(`\\b${N}[ -]day\\b`, 'i'),
  new RegExp(`\\b(?:to|it|only|just|do|train|keep|want) ${N} (?:(?:training|gym|workout) )?(?:days|sessions)\\b`, 'i'),
]
const WEEKDAY =
  '(?:(?:mon|tues|wednes|thurs|fri|satur|sun)days?|weekends?|weekdays?|day ?[1-7])'
const DAY_REQUESTS = [
  /\b(?:add|drop|remove|cut|lose|skip)\b[^.?!]{0,30}(?<!\b(?:per|each|every|a|to) )\b(?:days?|sessions?)\b(?! ?[1-7])/i,
  /\b(?:add|drop|remove|cut|lose|skip) a (?:day|session)\b/i,
  /\b(?:more|fewer|less|extra|another) (?:(?:training|gym|workout|rest) )?(?:days?|sessions?)\b/i,
  /\b(?:make|turn|swap|replace|take)\b[^.?!]{0,40}\brest days?\b/i,
  new RegExp(`\\b(?:rest|off|train|training|free|skip|drop|remove|can['’]?t|cannot)\\b[^.?!]{0,30}\\b${WEEKDAY}\\b`, 'i'),
  new RegExp(`\\b${WEEKDAY}\\b[^.?!]{0,20}\\b(?:rest|off|free|too|as well)\\b`, 'i'),
]
/** "without adding more training days" mentions days but asks for them to stay. */
const NEGATED =
  /\b(?:without|don['’]?t|do not|not|never|no(?! more than)|keep(?:ing)? (?:the|my|all|it at the) )\b[^.?!,;]*/gi

/** What one message says about training days: an exact number, "any change", or nothing. */
export function requestedDays(message: string): number | 'any' | null {
  const text = message.replace(NEGATED, ' ')
  if (/\btrain\w* (?:every|each) day\b|\btrain\w* daily\b/i.test(text)) return 7
  for (const pattern of DAY_TARGETS) {
    const match = pattern.exec(text)?.[1]?.toLowerCase()
    if (match) return NUMBERS[match] ?? Number(match)
  }
  return DAY_REQUESTS.some((pattern) => pattern.test(text)) ? 'any' : null
}

/**
 * The message, plus what the user said just before it when this one only makes sense as a
 * follow-up: a short "yes", or an answer to a clarifying question. Newest first.
 */
export function relevantMessages(message: string, recentTurns: ChatTurn[]): string[] {
  if (!CONFIRMS.test(message) && !answersClarification(recentTurns)) return [message]
  const earlier = recentTurns
    .filter((turn) => turn.role === 'user')
    .slice(-2)
    .reverse()
    .map((turn) => turn.content)
  return [message, ...earlier]
}

/**
 * Whether the user asked for the week to end up with `days` training days. A short "yes", or
 * an answer to a clarifying question, also counts what they said just before it.
 */
export function askedForDays(message: string, recentTurns: ChatTurn[], days: number): boolean {
  for (const text of relevantMessages(message, recentTurns)) {
    const requested = requestedDays(text)
    if (requested !== null) return requested === 'any' || requested === days
  }
  return false
}
