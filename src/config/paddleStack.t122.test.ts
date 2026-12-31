// T12.2 Win % in the standings: the copy (TASKS.md Milestone 12, the user's calls, 2026-12-30; CLAUDE.md "Visitor-facing
// copy lives in src/config/site.ts"). "Win %, wins out of scored games as a whole percent, "—" with none … with the place
// on the top three's paddles ("1st, 83%")".
import { describe, expect, it } from 'vitest'
import { paddleStack } from './site'

/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const standings = () => paddleStack.standings
const share = () => paddleStack.share

describe('paddleStack.standings: Win % (T12.2)', () => {
  it('the column is called "Win %", unlike the table’s other columns', () => {
    const { place, player, last, record, winRate, diff } = standings()
    expect(winRate).toBe('Win %')
    expect(new Set([place, player, last, record, winRate, diff]).size, 'six different names').toBe(6)
  })

  it('a number is a whole percent, from 0% to 100%', () => {
    expect([0, 5, 33, 67, 83, 100].map((n) => standings().percent(n))).toEqual(['0%', '5%', '33%', '67%', '83%', '100%'])
  })

  it('no scored games is "—", not 0%', () => {
    expect(standings().percent(null)).toBe('—')
  })
})

describe('paddleStack.share: the place and Win % on a paddle (T12.2)', () => {
  it('is "1st, 83%"', () => {
    expect(share().placeAndRate(1, 83)).toBe('1st, 83%')
    expect(share().placeAndRate(2, 45)).toBe('2nd, 45%')
    expect(share().placeAndRate(3, 100)).toBe('3rd, 100%')
  })
})
