import { describe, expect, it } from 'vitest'
import { foldOverflowIntoSummary, parseAssistantPayload, stripPlanBlock, trimRecentTurns, type ChatTurn } from './parse-sentinels'
import { STREAM_FLUSH_PAD, stripStreamFlushPad } from './stream-flush'

const FULL = 'Done.\n<<PLAN>>\nMonday: Push\n<<END_PLAN>>\n<<PLAN_READY>>\n<<SUMMARY>>wants push<<END_SUMMARY>>'

describe('reading a coach message', () => {
  it('shows the plan, hides the bookkeeping and returns both', () => {
    expect(parseAssistantPayload(FULL)).toEqual({
      displayText: 'Done.\n\nMonday: Push',
      runningSummary: 'wants push',
      plaintextDraft: 'Monday: Push',
      planReady: true,
    })
  })

  it('leaves an ordinary message alone', () => {
    expect(parseAssistantPayload('Rest 2 << 3 minutes.')).toEqual({
      displayText: 'Rest 2 << 3 minutes.', runningSummary: null, plaintextDraft: null, planReady: false,
    })
  })

  it('never shows part of a tag while the message streams in', () => {
    for (let end = 1; end <= FULL.length; end += 1) {
      const { displayText } = parseAssistantPayload(FULL.slice(0, end), { streaming: true })
      expect(displayText).not.toContain('wants')
      // A lone "<" is ordinary text until the next character arrives.
      if (!FULL.slice(0, end).match(/<<[A-Z_]*>?$/)) expect(displayText).not.toContain('<<')
    }
  })

  it('removes a rejected plan', () => {
    expect(stripPlanBlock('Sorry. <<PLAN>>x<<END_PLAN>>')).toBe('Sorry.')
  })
})

describe('keeping the conversation short', () => {
  const turns: ChatTurn[] = ['a', 'b', 'c'].map((content) => ({ role: 'user', content }))

  it('keeps the newest turns and returns the rest', () => {
    expect(trimRecentTurns(turns, 2)).toEqual({ recentTurns: turns.slice(1), overflow: turns.slice(0, 1) })
    expect(trimRecentTurns(turns, 3).overflow).toEqual([])
  })

  it('adds dropped turns to the summary', () => {
    expect(foldOverflowIntoSummary('Before', turns.slice(0, 2))).toBe('Before\nEarlier context: user: a | user: b')
    expect(foldOverflowIntoSummary('Before', [])).toBe('Before')
  })
})

it('removes the padding used to flush the stream', () => {
  expect(stripStreamFlushPad(`He${STREAM_FLUSH_PAD}llo`)).toBe('Hello')
})
