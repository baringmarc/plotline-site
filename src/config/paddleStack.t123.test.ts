// T12.3 More about each player: the copy (TASKS.md Milestone 12, the user's calls, 2026-12-30; CLAUDE.md "Visitor-facing
// copy lives in src/config/site.ts"). "Average points ("10.2 scored, 7.8 given up"), Best partner ("Ana, 4–1 together")
// and Best win streak"; "averages are per scored game, to one decimal".
import { describe, expect, it } from 'vitest'
import { paddleStack } from './site'

/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const copy = () => paddleStack.myStats

describe('paddleStack.myStats (T12.3)', () => {
  it('the three stats have the user’s names', () => {
    expect([copy().average, copy().partner, copy().streak]).toEqual(['Average points', 'Best partner', 'Best win streak'])
  })

  it('average points read "10.2 scored, 7.8 given up"', () => {
    expect(copy().averageOf(10.2, 7.8)).toBe('10.2 scored, 7.8 given up')
  })

  it('always has one decimal, a whole number too', () => {
    expect(copy().averageOf(11, 7)).toBe('11.0 scored, 7.0 given up')
    expect(copy().averageOf(0, 21.5)).toBe('0.0 scored, 21.5 given up')
  })

  it('a partner reads "Ana, 4–1 together", with an en dash', () => {
    expect(copy().together('Ana', 4, 1)).toBe('Ana, 4–1 together')
    expect(copy().together('Ana, Ben', 2, 0)).toBe('Ana, Ben, 2–0 together')
  })
})
