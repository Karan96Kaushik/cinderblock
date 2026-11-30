import type { AthleteProfile, ResolveResult } from './types'

/** Android SetupLogic-style athlete brief for optional LLM plan enrichment. */
export function buildAthleteBrief(profile: AthleteProfile, resolved: ResolveResult): string {
  const lines: string[] = ['Athlete profile:']
  lines.push(`- Training days per week: ${profile.daysPerWeek}`)
  if (profile.age) lines.push(`- Age: ${profile.age}`)
  if (profile.sex) lines.push(`- Sex: ${profile.sex}`)
  lines.push(`- Experience: ${profile.experience}`)
  lines.push(`- Equipment: ${profile.equipment.replace('_', ' ')}`)
  if (profile.goal) lines.push(`- Goal: ${profile.goal.replace('_', ' ')}`)
  if (profile.notes.trim()) lines.push(`- Notes: ${profile.notes.trim()}`)
  if (profile.injuryFlags.length) lines.push(`- Injury flags: ${profile.injuryFlags.join(', ')}`)

  if (profile.bca) {
    const b = profile.bca
    lines.push('- Latest body scan hints:')
    if (b.heightCm) lines.push(`  - Height cm: ${b.heightCm}`)
    if (typeof b.pbfPct === 'number') lines.push(`  - PBF %: ${b.pbfPct}`)
    if (typeof b.smmKg === 'number') lines.push(`  - SMM kg: ${b.smmKg}`)
    if (b.weakSegments?.length) lines.push(`  - Weak segments: ${b.weakSegments.join(', ')}`)
    if (b.highTrunkFat) lines.push('  - Elevated trunk fat vs ideal')
  }

  lines.push(`- Split: ${resolved.preview.splitLabel}`)
  lines.push('- Day-one exercise selections:')
  for (const slot of resolved.preview.slots) {
    lines.push(`  - ${slot.exercise.name} (${slot.sets} sets)`)
  }

  return lines.join('\n')
}