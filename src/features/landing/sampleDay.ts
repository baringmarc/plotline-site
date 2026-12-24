// The sample Tuesday on the board (words and hours in config/site.ts), and what follows from it: the open slots, the
// proofs waiting for a review, and how the hours read.

/** The board runs from 6 AM to 10 PM, on a 24-hour clock. */
export const OPENS = 6
export const CLOSES = 22

/** paid, proof, open and closed on Plotline; maybe and clash in the group chat. */
export type BlockStatus = 'paid' | 'proof' | 'open' | 'closed' | 'maybe' | 'clash'

export type DayBlock = {
  start: number
  hours: number
  who: string
  note: string
  status: BlockStatus
  /** How a proof was paid. */
  method?: string
}

export type DayCourt = { court: string; rate: number; blocks: DayBlock[] }

const hour = (h: number): [number, string] => [((h + 11) % 12) + 1, h < 12 || h === 24 ? 'AM' : 'PM']

/** An hour of the day as the board shows it, e.g. "4 PM". */
export function hourLabel(h: number): string {
  return hour(h).join(' ')
}

/** Two hours of the day as a range, e.g. "8–9 AM" or "11 AM–1 PM". */
export function hourRange(from: number, to: number): string {
  const [a, half] = hour(from)
  const [b, otherHalf] = hour(to)
  return half === otherHalf ? `${a}–${b} ${half}` : `${a} ${half}–${b} ${otherHalf}`
}

/** The ranges nothing stands in, from opening to closing. */
export function openSlots(blocks: DayBlock[]): string[] {
  const slots: string[] = []
  let free = OPENS
  for (const b of [...blocks].sort((x, y) => x.start - y.start)) {
    if (b.start > free) slots.push(hourRange(free, b.start))
    free = Math.max(free, b.start + b.hours)
  }
  if (free < CLOSES) slots.push(hourRange(free, CLOSES))
  return slots
}

export type Proof = { who: string; court: string; time: string; amount: number; method: string }

/** The payments waiting for a review, in the order of the day: the court price plus the booking fee. */
export function proofsToReview(day: DayCourt[], fee: number): Proof[] {
  return day
    .flatMap((c) => c.blocks.filter((b) => b.status === 'proof').map((b) => ({ court: c, block: b })))
    .sort((a, b) => a.block.start - b.block.start)
    .map(({ court, block }) => ({
      who: block.who,
      court: court.court,
      time: hourLabel(block.start),
      amount: court.rate * block.hours + fee,
      method: block.method ?? '',
    }))
}
