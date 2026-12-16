import type { CoachReply } from './coach-reply'

/** Symptoms where a strong warning is the right tone. */
const RED_FLAGS =
  /\b(chest (pain|tightness|pressure)|short(ness)? of breath|can['’]?t breathe|faint(ed|ing)?|passed out|black(ed)? out|dizz(y|iness)|numb(ness)?|tingling|palpitations?|pregnan(t|cy)|surgery|fracture|broken)\b/i

const SOFTER: Array<[RegExp, string]> = [
  [/\b(?:extremely|incredibly|very|highly|downright|seriously) (?:dangerous|risky|harmful)\b/gi, 'risky'],
  [/\bdangerous\b(?! (?:overtrain|fatigue|burnout|strain|risk))/gi, 'risky'],
  [/\b(?:destroy|wreck|ruin)(?=s? (?:your|the)\b)/gi, 'strain'],
  [/\bwill (?=(?:lead to|cause|result in) (?:an? )?(?:\w+ )?(?:overtraining|injur|burnout|damage))/gi, 'may '],
]

const INTENSIFIER =
  /\b(an? )?(?:severe|serious|extreme|massive|dangerous|catastrophic)(?:ly)? (?=(overtrain|fatigue|burnout|strain|soreness|risk|damage|injur))/gi

/** Takes the alarm out of ordinary training advice but keeps the advice. */
export function calmWording(text: string): string {
  let out = text
  for (const [pattern, replacement] of SOFTER) out = out.replace(pattern, replacement)
  out = out.replace(INTENSIFIER, (_, article: string | undefined, next: string) =>
    article ? (/^[aeiou]/i.test(next) ? 'an ' : 'a ') : '',
  )
  // Only the first word can have lost its capital in the one- or two-sentence texts we get.
  return out !== text && /^[A-Z]/.test(text) ? out[0]!.toUpperCase() + out.slice(1) : out
}

export function calmReply(reply: CoachReply, userMessage: string): CoachReply {
  if (RED_FLAGS.test(userMessage)) return reply
  return {
    ...reply,
    say: calmWording(reply.say),
    detail: reply.detail && calmWording(reply.detail),
    concern: reply.concern && { ...reply.concern, advice: calmWording(reply.concern.advice) },
    changes: reply.changes.map((op) => ({ ...op, reason: calmWording(op.reason) })),
  }
}
