// T12.1 Card opacity is back: the copy (TASKS.md Milestone 12, the user's calls, 2026-12-30; CLAUDE.md "Visitor-facing
// copy lives in src/config/site.ts"). "a slider **Card background**, 0–100% in steps of 5, in the card studio's Layout
// tab"; Acceptance: "keyboard use and its spoken value".
import { describe, expect, it } from 'vitest'
import { paddleStack } from './site'

/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const layout = () => paddleStack.share.layout

describe('paddleStack.share.layout: the card background slider (T12.1)', () => {
  it('is called "Card background", unlike the studio’s other sliders', () => {
    expect(layout().opacity).toBe('Card background')
    expect(new Set([layout().opacity, layout().size, paddleStack.share.darknessLabel]).size, 'three different names').toBe(3)
  })

  it('says its value as a percent', () => {
    expect([0, 5, 50, 100].map((n) => layout().opacityValue(n))).toEqual(['0%', '5%', '50%', '100%'])
  })
})
