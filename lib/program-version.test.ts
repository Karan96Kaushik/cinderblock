import { expect, it } from 'vitest'
import { createProgramTemplate } from './program-json'
import { assignNextProgramVersion, bumpProgramVersion, formatProgramVersionLabel } from './program-version'

it('bumps the minor version as a number, not a decimal', () => {
  expect(['1.0', '1.9', '2', '', 'draft'].map(bumpProgramVersion)).toEqual([
    '1.1', '1.10', '2.1', '1.1', 'draft.1',
  ])
})

it('follows the saved plan, whatever version the draft claims', () => {
  const draft = createProgramTemplate({ name: 'A', version: '9.9' })
  const saved = createProgramTemplate({ name: 'A', version: '1.4' })
  expect(assignNextProgramVersion(draft, saved).version).toBe('1.5')
  expect(assignNextProgramVersion(draft, null).version).toBe('9.9')
})

it('labels versions without doubling the v', () => {
  expect(['1.2', 'v1.2', ' '].map(formatProgramVersionLabel)).toEqual(['v1.2', 'v1.2', 'v?'])
})
