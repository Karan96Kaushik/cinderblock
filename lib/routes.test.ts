import { describe, expect, it } from 'vitest'
import { isValidDateParam, parseAiChatPath, parseGymPath, parseRunningPath, paths } from './routes'

describe('gym links', () => {
  it.each([
    { view: 'calendar' as const },
    { view: 'calendar' as const, date: '2026-01-02' },
    { view: 'select' as const, date: '2026-01-02' },
    { view: 'workout' as const, date: '2026-01-02' },
    { view: 'explore' as const },
    { view: 'explore' as const, exploreWorkoutKey: 'upperA' },
  ])('open the screen they were made for: %o', (target) => {
    expect(parseGymPath(paths.gym(target))).toEqual(target)
  })

  it('fall back to the calendar when malformed', () => {
    for (const path of ['/gym/not-a-date', '/gym/2026-01-02/nope', '/elsewhere']) {
      expect(parseGymPath(path)).toEqual({ view: 'calendar' })
    }
  })
})

describe('other links', () => {
  it('round-trip run and coach screens', () => {
    expect(parseRunningPath(paths.running('session'))).toBe('session')
    expect(parseRunningPath(paths.running())).toBe('plan')
    for (const mode of ['create', 'edit', 'discuss'] as const) {
      expect(parseAiChatPath(paths.aiChat(mode))).toBe(mode)
    }
    expect(parseAiChatPath('/ai-chat/other')).toBeNull()
  })

  it('check the shape of a date', () => {
    expect(isValidDateParam('2026-01-02')).toBe(true)
    expect(isValidDateParam('2026-1-2')).toBe(false)
  })
})
