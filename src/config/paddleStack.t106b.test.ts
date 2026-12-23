// T10.6b Session recap: its copy (TASKS.md Milestone 10, T10.6b; CLAUDE.md "Visitor-facing copy lives in
// src/config/site.ts"). The words the Plan sets are checked as written; the rest only for being there, in good grammar.
import { describe, expect, it } from 'vitest'
import { paddleStack } from './site'

/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const recap = () => paddleStack.recap

describe('paddleStack.recap (T10.6b)', () => {
  it('has the Plan’s words', () => {
    expect(recap()).toMatchObject({ highlights: 'Highlights', standings: 'Full standings', games: 'All games', card: 'Make this card' })
    expect(paddleStack.ended.title).toBe('Final standings')
    expect(paddleStack.share.button).toBe('Share standings')
  })

  it('has words for the rest', () => {
    for (const key of ['noGames', 'find', 'streak', 'pair', 'closest'] as const) expect(recap()[key].trim(), key).not.toBe('')
  })

  it('a place reads as one, in a session of 40 too', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 40].map((n) => recap().place(n))).toEqual([
      '1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '40th',
    ])
  })

  it('the summary holds the date and the three counts, and one of each isn’t a plural', () => {
    const text = recap().summary('Wed, 23 Dec 2026', 14, 31, 3)
    for (const part of ['Wed, 23 Dec 2026', '14 players', '31 games', '3 courts']) expect(text).toContain(part)
    const one = recap().summary('Wed, 23 Dec 2026', 2, 1, 1)
    expect(one).toMatch(/\b1 game\b/)
    expect(one).toMatch(/\b1 court\b/)
    expect(one).not.toMatch(/\b1 (games|courts)\b/)
  })

  it('a player’s note has their place, wins and losses; the found and more counts have their number', () => {
    const note = recap().playerNote(22, 6, 3)
    expect(note).toContain('22nd')
    expect(note).toMatch(/6\D+3/)
    expect(recap().found(12)).toContain('12')
    expect(recap().found(1)).toContain('1')
    expect(recap().found(1)).not.toMatch(/\b1 (players|names|matches)\b/)
    expect(recap().andMore(3)).toContain('3')
    expect(recap().inARow(5)).toContain('5')
  })
})
