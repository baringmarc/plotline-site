// T9.5 Replace a player on court: the call-out (TASKS.md Milestone 9; SPEC §4 "Players" *Replace*: "voice (when on)
// calls out "Court N: <in> in for <out>."").
// Plan names: `swapText(court, inNames: string[], outNames: string[])` returns
// `paddleStack.voice.swap(court, inNames, outNames)`, e.g. "Court 2: Eli in for Ana." or
// "Court 2: Eli and Fay in for Ana and Ben.". Copy in `src/config/paddleStack.ts` under `voice`, re-exported by `site.ts`.
import { describe, expect, it } from 'vitest'
import { paddleStack } from '../../config/site'
import { swapText } from './voice'

const { voice } = paddleStack

describe('swapText (T9.5)', () => {
  it('one player: "Court 2: Eli in for Ana."', () => {
    expect(swapText(2, ['Eli'], ['Ana'])).toBe('Court 2: Eli in for Ana.')
  })

  it('a pair: "Court 2: Eli and Fay in for Ana and Ben."', () => {
    expect(swapText(2, ['Eli', 'Fay'], ['Ana', 'Ben'])).toBe('Court 2: Eli and Fay in for Ana and Ben.')
  })

  it('a two-digit court and names as typed', () => {
    expect(swapText(12, ['José Ma'], ['Niño'])).toBe('Court 12: José Ma in for Niño.')
  })

  it('reads from paddleStack.voice.swap', () => {
    expect(voice.swap(3, ['Eli'], ['Ana'])).toBe('Court 3: Eli in for Ana.')
    expect(swapText(3, ['Gus', 'Hal'], ['Cy', 'Dee'])).toBe(voice.swap(3, ['Gus', 'Hal'], ['Cy', 'Dee']))
  })
})
