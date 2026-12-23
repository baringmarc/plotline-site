// T10.7a Share cards: the four card fonts (TASKS.md Milestone 10, T10.7a; the user's calls, 2026-12-23): "Stadium
// (Anton, the default), Wide (Unbounded 800), Speed (Kanit 800 italic), Marker (Permanent Marker)".
//
// Contract (the plan's names, `./cardFonts`): `CARD_FONT_IDS`, `CARD_FONTS[id]` = { label, family, weight, style } with
// the label from `share.fonts`, `DEFAULT_CARD_FONT`, `isCardFont(id)`. Loading them is in ../fonts.t107a.test.ts.
import { describe, expect, it } from 'vitest'
import { paddleStack } from '../../../config/site'
import { CARD_FONT_IDS, CARD_FONTS, DEFAULT_CARD_FONT, isCardFont } from './cardFonts'

describe('the card fonts (T10.7a)', () => {
  it('are Stadium, Wide, Speed and Marker, in that order', () => {
    expect([...CARD_FONT_IDS]).toEqual(['stadium', 'wide', 'speed', 'marker'])
    expect(Object.keys(CARD_FONTS).sort()).toEqual([...CARD_FONT_IDS].sort())
  })

  it('Stadium is the default', () => {
    expect(DEFAULT_CARD_FONT).toBe('stadium')
  })

  it.each([
    ['stadium', 'Anton', 400, 'normal'],
    ['wide', 'Unbounded', 800, 'normal'],
    ['speed', 'Kanit', 800, 'italic'],
    ['marker', 'Permanent Marker', 400, 'normal'],
  ] as const)('%s is %s at %i, %s', (id, face, weight, style) => {
    const font = CARD_FONTS[id]
    // The face comes first; a fallback may follow it.
    expect(font.family.split(',')[0].trim().replace(/^['"]|['"]$/g, '')).toBe(face)
    expect(Number(font.weight)).toBe(weight)
    expect(font.style).toBe(style)
    expect(font.label).toBe(paddleStack.share.fonts[id])
  })

  it('isCardFont knows the four and nothing else', () => {
    for (const id of CARD_FONT_IDS) expect(isCardFont(id), id).toBe(true)
    for (const id of ['', 'anton', 'Stadium', 'toString', 'comic']) expect(isCardFont(id), id).toBe(false)
  })
})
