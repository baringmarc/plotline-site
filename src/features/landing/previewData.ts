// The sample evening in the drawn booking page: 4 PM to 8 PM, for as many courts as the visitor says they have.

/** Courts drawn side by side; more than these are only counted. */
export const MAX_DRAWN = 4
/** Drawn until the visitor types a number. */
export const SAMPLE_COURTS = 3

export type Cell = 'free' | 'booked' | 'picked'

const F = 'free'
const B = 'booked'
/** One row per hour from 4 PM, one entry per court. */
const EVENING: Cell[][] = [
  [F, B, F, B],
  [B, F, F, F],
  [B, F, B, F],
  [F, F, B, B],
]
/** The two hours the drawn player picks: 6 PM to 8 PM. */
const PICKED_ROWS = [2, 3]
/** Free slots on the seven days after today, for a venue with SAMPLE_COURTS courts. 0 is a full day. */
const LATER = [22, 25, 14, 0, 6, 26, 27]

export type PreviewGrid = {
  courts: number
  drawn: number
  /** Index of the court the picked hours are on. */
  picked: number
  /** One row per hour. */
  rows: Cell[][]
  /** Hours each drawn court can still be booked for, the picked ones included. */
  free: number[]
  /** Free slots per day, today first. */
  days: number[]
}

/** The grid for a venue with this many courts (0: not said yet). Every count is worked out from the cells it draws. */
export function previewGrid(count: number): PreviewGrid {
  const courts = count || SAMPLE_COURTS
  const drawn = Math.min(MAX_DRAWN, courts)
  const picked = drawn > 1 ? 1 : 0
  const rows = EVENING.map((row, r) =>
    row.slice(0, drawn).map((cell, c): Cell => (c === picked && PICKED_ROWS.includes(r) ? 'picked' : cell)),
  )
  const free = Array.from({ length: drawn }, (_, c) => rows.filter((row) => row[c] !== 'booked').length)
  const scale = (slots: number, of: number) => Math.round((slots * courts) / of)
  const today = scale(free.reduce((sum, n) => sum + n, 0), drawn)
  return { courts, drawn, picked, rows, free, days: [today, ...LATER.map((n) => scale(n, SAMPLE_COURTS))] }
}
