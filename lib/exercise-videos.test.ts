// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { getExerciseVideoUrl, normalizeVideoUrl, readExerciseVideos, setExerciseVideo } from './exercise-videos'

beforeEach(() => localStorage.clear())

describe('exercise videos', () => {
  it('adds https to a bare address', () => {
    expect(normalizeVideoUrl(' youtu.be/abc ')).toBe('https://youtu.be/abc')
    expect(normalizeVideoUrl('http://example.com/a')).toBe('http://example.com/a')
  })

  it('never yields a script or data link', () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,x', '', 'not a url']) {
      expect(normalizeVideoUrl(url)).toBeNull()
    }
  })

  it('saves, removes and prefers your own video over the plan one', () => {
    const store = setExerciseVideo({}, 'Squat', 'youtu.be/mine')
    expect(readExerciseVideos()).toEqual({ Squat: 'https://youtu.be/mine' })
    expect(getExerciseVideoUrl('Squat', store, 'plan')).toBe('https://youtu.be/mine')
    expect(getExerciseVideoUrl('Bench', store, 'plan')).toBe('plan')
    setExerciseVideo(store, 'Squat', ' ')
    expect(readExerciseVideos()).toEqual({})
  })
})
