// T11.8 "Try your own rate" (TASKS.md Milestone 11): what the player pays and what the venue keeps, for a rate, a number
// of hours and the fee. Plan name: `rateExample(ratePerHour, hours, fee): { playerPays, venueKeeps }` from ./rateExample.
// It replaces ./pricing (`workedExample`, `feeComparison`), which Pricing.tsx's name would have hidden on a disk that
// ignores case.
import { describe, expect, it } from 'vitest'
import { rateExample } from './rateExample'

describe('rateExample (T11.8)', () => {
  it.each([
    [200, 1, 210, 200],
    [200, 2, 410, 400],
    [200, 3, 610, 600],
    [300, 1, 310, 300],
    [300, 2, 610, 600],
    [300, 3, 910, 900],
    [400, 1, 410, 400],
    [400, 2, 810, 800],
    [400, 3, 1210, 1200],
    [600, 1, 610, 600],
    [600, 2, 1210, 1200],
    [600, 3, 1810, 1800],
  ])('₱%i an hour for %i h with a ₱10 fee: the player pays %i, the venue keeps %i', (rate, hours, playerPays, venueKeeps) => {
    expect(rateExample(rate, hours, 10)).toEqual({ playerPays, venueKeeps })
  })

  it('adds the fee once per booking, whatever its length', () => {
    for (const hours of [1, 2, 3]) {
      const { playerPays, venueKeeps } = rateExample(350, hours, 10)
      expect(playerPays - venueKeeps, `${hours} h`).toBe(10)
    }
  })

  it('follows a different fee, and leaves the venue its full court price', () => {
    expect(rateExample(400, 2, 15)).toEqual({ playerPays: 815, venueKeeps: 800 })
    expect(rateExample(350, 1, 0)).toEqual({ playerPays: 350, venueKeeps: 350 })
  })
})
