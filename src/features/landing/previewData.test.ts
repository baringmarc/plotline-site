// T11.4 "This is your venue on Plotline" (TASKS.md Milestone 11): the sample evening behind the drawn booking page, for
// any number of courts the form takes. The counts are court-booking-system's (its SPEC §7 `/book`, T57.4): under each
// court, the slots still open that day, the picked ones included; under a day, all of its courts together.
// Plan names: `previewGrid(count)`, `MAX_DRAWN`, `SAMPLE_COURTS` in ./previewData. What's drawn from it:
// BookingPreview.test.tsx.
import { describe, expect, it } from 'vitest'
import { bookingPreview } from '../../config/site'
import { MAX_COURTS } from '../../lib/siteForms'
import { MAX_DRAWN, SAMPLE_COURTS, previewGrid, type PreviewGrid } from './previewData'

/** Every number of courts the form takes: 1 to 50. */
const COUNTS = Array.from({ length: MAX_COURTS }, (_, i) => i + 1)

const sum = (numbers: number[]) => numbers.reduce((total, n) => total + n, 0)
/** One court's hours, from 4 PM down. */
const hoursOf = (grid: PreviewGrid, court: number) => grid.rows.map((row) => row[court])
/** The cells a player can still take, the picked ones included, counted one by one. */
const openCells = (grid: PreviewGrid) => grid.rows.flat().filter((cell) => cell !== 'booked').length

describe('previewGrid: the courts (T11.4)', () => {
  it('draws at most four, and three until the number is typed', () => {
    expect(MAX_COURTS).toBe(50)
    expect(MAX_DRAWN).toBe(4)
    expect(SAMPLE_COURTS).toBe(3)
  })

  it('0, not said yet, is the sample venue of three courts', () => {
    expect(previewGrid(0)).toMatchObject({ courts: 3, drawn: 3 })
    expect(previewGrid(0)).toEqual(previewGrid(3))
  })

  it.each([
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 4],
    [5, 4],
    [50, 4],
  ])('%i courts: %i of them drawn', (count, drawn) => {
    expect(previewGrid(count)).toMatchObject({ courts: count, drawn })
  })

  it('has a row for each hour from 4 to 8 PM with a cell for each drawn court, for 1 to 50 courts', () => {
    for (const n of COUNTS) {
      const grid = previewGrid(n)
      expect(grid.courts, `${n} courts`).toBe(n)
      expect(grid.drawn, `${n} courts`).toBe(Math.min(n, MAX_DRAWN))
      expect(grid.rows.map((row) => row.length), `${n} courts`).toEqual(Array(4).fill(grid.drawn))
      for (const cell of grid.rows.flat()) expect(['free', 'booked', 'picked'], `${n} courts`).toContain(cell)
    }
  })

  it('shows free, booked and picked hours on the sample venue', () => {
    expect(new Set(previewGrid(0).rows.flat())).toEqual(new Set(['free', 'booked', 'picked']))
  })
})

describe('previewGrid: the picked hours (T11.4)', () => {
  it('are on one drawn court, one after the other, as many as the sample booking has, for 1 to 50 courts', () => {
    for (const n of COUNTS) {
      const grid = previewGrid(n)
      expect(Number.isInteger(grid.picked) && grid.picked >= 0 && grid.picked < grid.drawn, `${n} courts`).toBe(true)
      const hours = hoursOf(grid, grid.picked).flatMap((cell, hour) => (cell === 'picked' ? [hour] : []))
      expect(hours, `${n} courts`).toHaveLength(bookingPreview.sample.hours)
      expect(hours.at(-1)! - hours[0], `${n} courts`).toBe(bookingPreview.sample.hours - 1)
      expect(grid.rows.flat().filter((cell) => cell === 'picked'), `${n} courts`).toHaveLength(hours.length)
    }
  })

  it('are on court 1 when it’s the only one', () => {
    expect(previewGrid(1).picked).toBe(0)
    expect(hoursOf(previewGrid(1), 0)).toContain('picked')
  })
})

describe('previewGrid: the slot counts match the drawn cells (T11.4)', () => {
  it('under each court: its cells that aren’t booked, the picked ones included, for 1 to 50 courts', () => {
    for (const n of COUNTS) {
      const grid = previewGrid(n)
      const counted = Array.from({ length: grid.drawn }, (_, court) => hoursOf(grid, court).filter((cell) => cell !== 'booked').length)
      expect(grid.free, `${n} courts`).toEqual(counted)
    }
  })

  it.each([0, 1, 2, 3, 4])('today, with every court drawn (%i): exactly the drawn cells that aren’t booked', (n) => {
    const grid = previewGrid(n)
    expect(grid.days[0]).toBe(openCells(grid))
    expect(grid.days[0]).toBe(sum(grid.free))
  })

  it('today, with four of 5 to 50 courts drawn: the drawn cells scaled to the whole venue, give or take the rounding', () => {
    for (const n of COUNTS.filter((count) => count > MAX_DRAWN)) {
      const grid = previewGrid(n)
      const scaled = (openCells(grid) * n) / grid.drawn
      expect(Math.abs(grid.days[0] - scaled), `${n} courts: ${grid.days[0]} for ${scaled}`).toBeLessThan(1)
      // never more than the venue has
      expect(grid.days[0], `${n} courts`).toBeLessThanOrEqual(n * grid.rows.length)
    }
  })

  it('gives eight days, today first, each a whole number of slots or 0 for a full day, for 1 to 50 courts', () => {
    for (const n of COUNTS) {
      const { days } = previewGrid(n)
      expect(days, `${n} courts`).toHaveLength(8)
      for (const slots of days) {
        expect(Number.isInteger(slots) && slots >= 0, `${n} courts: ${slots}`).toBe(true)
        // a day has 24 hours on each court
        expect(slots, `${n} courts`).toBeLessThanOrEqual(24 * n)
      }
    }
  })
})
