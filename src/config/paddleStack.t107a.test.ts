// T10.7a Share cards, four fonts and new layouts: the copy (TASKS.md Milestone 10, T10.7a; CLAUDE.md "Visitor-facing
// copy lives in src/config/site.ts"). The words the Do and the Plan set are checked as written; the rest only for being
// there. "Goes: the Compact and List looks, the Sunset background and the card background slider." The slider came back
// with T12.1 (the user's call, 2026-12-30): its copy is in paddleStack.t121.test.ts.
import { describe, expect, it } from 'vitest'
import { paddleStack } from './site'

/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const share = () => paddleStack.share

describe('paddleStack.share: the card fonts, layouts and backgrounds (T10.7a)', () => {
  it('names the four fonts by feel', () => {
    expect(share().fonts).toEqual({ stadium: 'Stadium', wide: 'Wide', speed: 'Speed', marker: 'Marker' })
    expect(share().fontLabel.trim()).not.toBe('')
  })

  it('names the three layouts and the Sticker (T10.7b), and Compact and List are gone', () => {
    expect(share().layout.looks).toEqual({ big: 'Big score', tiles: 'Tiles', strip: 'Strip', sticker: 'Sticker' })
  })

  it('names the four backgrounds, and Sunset is gone', () => {
    expect(Object.keys(share().backgrounds)).toEqual(['clay', 'night', 'sage', 'sand'])
    expect(share().backgrounds).toMatchObject({ clay: 'Clay', night: 'Night', sage: 'Sage', sand: 'Sand' })
  })

  it('has the card’s labels as the Plan writes them', () => {
    expect(share()).toMatchObject({
      winRateLabel: 'Win rate',
      points: 'Points +/−',
      results: 'Wins and losses',
      noResults: 'No games yet',
    })
    expect(share().lastResults(8)).toBe('Last 8 games')
    expect(share().lastGames.trim()).not.toBe('')
    expect(share().lastGames).not.toBe(share().results)
    expect(share().streakLabel.trim()).not.toBe('')
  })

  it('a place reads as one', () => {
    expect([1, 2, 3].map((n) => share().place(n))).toEqual(['1st', '2nd', '3rd'])
  })

  it('has a name for each part and each control of the dialog', () => {
    const { parts, lookLabel, showLabel, move, size, reset } = share().layout
    expect(Object.keys(parts).sort()).toEqual(['date', 'diff', 'name', 'results', 'streak', 'title', 'winRate'])
    const names = Object.values(parts)
    for (const name of names) expect(name.trim()).not.toBe('')
    expect(new Set(names).size, 'each part its own name').toBe(names.length)
    for (const label of [lookLabel, showLabel, move, size, reset]) expect(label.trim()).not.toBe('')
  })

  it('has no copy left for the Removed chips, and the card background slider’s is back (T12.1)', () => {
    for (const key of ['removedLabel', 'remove', 'restore']) expect(share().layout, key).not.toHaveProperty(key)
    expect(share().layout).toHaveProperty('opacity', 'Card background')
  })
})
