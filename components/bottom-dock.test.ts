import { describe, expect, it } from 'vitest'
import { showsDock } from './bottom-dock'

describe('showsDock', () => {
  it('hides the dock during onboarding and sign-in', () => {
    expect(showsDock('/onboarding')).toBe(false)
    expect(showsDock('/login')).toBe(false)
  })

  it('shows the dock on Home', () => {
    expect(showsDock('/')).toBe(true)
  })
})
