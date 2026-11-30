const INJURY_KEYWORDS: Array<{ token: RegExp; flags: string[] }> = [
  { token: /knee|patella|acl|meniscus/i, flags: ['knee'] },
  { token: /hip|groin|labrum/i, flags: ['hip'] },
  { token: /shoulder|rotator|impingement/i, flags: ['shoulder'] },
  { token: /back|spine|disc|lumbar/i, flags: ['spine'] },
  { token: /jump|plyo|impact|run\b/i, flags: ['impact'] },
]

export function parseInjuryFlags(notes: string): string[] {
  const text = notes.trim()
  if (!text) return []
  const flags = new Set<string>()
  for (const rule of INJURY_KEYWORDS) {
    if (rule.token.test(text)) {
      rule.flags.forEach((f) => flags.add(f))
    }
  }
  return [...flags]
}

export function deriveGoalFromNotes(notes: string): 'fat_loss' | 'recomp' | 'muscle_gain' | undefined {
  const text = notes.toLowerCase()
  if (/fat\s*loss|lose\s*weight|cut\b|lean/i.test(text)) return 'fat_loss'
  if (/muscle|bulk|hypertrophy|gain\s*size/i.test(text)) return 'muscle_gain'
  if (/recomp|recomposition/i.test(text)) return 'recomp'
  return undefined
}