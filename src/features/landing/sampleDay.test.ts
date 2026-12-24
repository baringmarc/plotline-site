// T11.5 "The same Tuesday, run two ways" (TASKS.md Milestone 11): the sample day behind the board, from 6 AM to 10 PM,
// and what's worked out from it: the hour ranges, the open slots and the proofs to review.
// Plan names: `OPENS`, `CLOSES`, `hourLabel`, `hourRange`, `openSlots`, `proofsToReview`, `BlockStatus`, `DayBlock`,
// `DayCourt`, `Proof` in ./sampleDay; the day itself is `dayBoard.days` in src/config/site.ts (its words:
// src/config/content.test.ts). What's drawn from it: DayBoard.test.tsx.
import { describe, expect, it } from 'vitest'
import { dayBoard, pricing } from '../../config/site'
import {
  CLOSES,
  OPENS,
  hourLabel,
  hourRange,
  openSlots,
  proofsToReview,
  type BlockStatus,
  type DayBlock,
  type DayCourt,
} from './sampleDay'

const block = (start: number, hours: number, status: BlockStatus = 'paid', who = 'Ana R.'): DayBlock => ({
  start,
  hours,
  who,
  note: 'A note',
  status,
})

describe('the hours, as the board writes them (T11.5)', () => {
  it('the day runs from 6 AM to 10 PM', () => {
    expect([OPENS, CLOSES]).toEqual([6, 22])
    expect([hourLabel(OPENS), hourLabel(CLOSES)]).toEqual(['6 AM', '10 PM'])
  })

  it.each([
    [6, '6 AM'],
    [11, '11 AM'],
    [12, '12 PM'],
    [13, '1 PM'],
    [16, '4 PM'],
    [22, '10 PM'],
  ])('hourLabel(%i) is "%s"', (hour, label) => {
    expect(hourLabel(hour)).toBe(label)
  })

  it.each([
    [6, 7, '6–7 AM'],
    [8, 9, '8–9 AM'],
    [11, 12, '11 AM–12 PM'],
    [11, 13, '11 AM–1 PM'],
    [12, 13, '12–1 PM'],
    [16, 18, '4–6 PM'],
    [21, 22, '9–10 PM'],
    [6, 22, '6 AM–10 PM'],
  ])('hourRange(%i, %i) is "%s": AM or PM once when both ends share it', (from, to, range) => {
    expect(hourRange(from, to)).toBe(range)
  })
})

describe('openSlots: the hours nothing stands in, from opening to closing (T11.5)', () => {
  it.each<[string, DayBlock[], string[]]>([
    ['nothing booked: the whole day', [], ['6 AM–10 PM']],
    ['one block all day: nothing', [block(6, 16)], []],
    ['blocks back to back all day: nothing, and no empty range between them', [block(6, 2), block(8, 5), block(13, 9)], []],
    ['a gap before, between and after', [block(8, 2), block(13, 1)], ['6–8 AM', '10 AM–1 PM', '2–10 PM']],
    ['the first hour taken', [block(6, 1)], ['7 AM–10 PM']],
    ['the last hours taken', [block(20, 2)], ['6 AM–8 PM']],
    ['only the last hour open', [block(6, 15)], ['9–10 PM']],
    ['only the first hour open', [block(7, 15)], ['6–7 AM']],
  ])('%s', (_, blocks, slots) => {
    expect(openSlots(blocks)).toEqual(slots)
  })

  it.each<BlockStatus>(['paid', 'proof', 'open', 'closed'])('an hour that is "%s" isn’t open', (status) => {
    expect(openSlots([block(6, 10, status)])).toEqual(['4–10 PM'])
  })
})

describe('proofsToReview: one for each block with a proof, in the order of the day (T11.5)', () => {
  const day: DayCourt[] = [
    {
      court: 'Court A',
      rate: 400,
      blocks: [
        block(8, 1),
        { ...block(10, 3, 'proof', 'Bea L.'), method: 'Bank transfer' },
        { ...block(18, 2, 'proof', 'Carlo D.'), method: 'Maya' },
      ],
    },
    {
      court: 'Court B',
      rate: 350,
      blocks: [
        { ...block(7, 1, 'proof', 'Mae'), method: 'GCash' },
        block(9, 2, 'closed'),
        block(18, 3, 'open'),
      ],
    },
  ]

  it('has who, which court, when it starts, the way it was paid, and the court’s rate × hours + the fee', () => {
    expect(proofsToReview(day, 10)).toEqual([
      { who: 'Mae', court: 'Court B', time: '7 AM', amount: 360, method: 'GCash' },
      { who: 'Bea L.', court: 'Court A', time: '10 AM', amount: 1210, method: 'Bank transfer' },
      { who: 'Carlo D.', court: 'Court A', time: '6 PM', amount: 810, method: 'Maya' },
    ])
  })

  it('takes the fee once per booking, whatever it is', () => {
    expect(proofsToReview(day, 15).map((p) => p.amount)).toEqual([365, 1215, 815])
    expect(proofsToReview(day, 0).map((p) => p.amount)).toEqual([350, 1200, 800])
  })

  it('is empty on a day with nothing to review', () => {
    expect(proofsToReview([], 10)).toEqual([])
    expect(proofsToReview([{ court: 'Court A', rate: 400, blocks: [block(8, 1), block(12, 2, 'open')] }], 10)).toEqual([])
  })
})

// ---- The sample day in site.ts --------------------------------------------------------------------

const { before, with: withPlotline } = dayBoard.days
const DAYS: [string, DayCourt[]][] = [
  ['Before', before],
  ['With Plotline', withPlotline],
]
const blocksOf = (day: DayCourt[]) => day.flatMap((c) => c.blocks)

/** The hours of a court nothing stands in, looked up one by one, as ranges. */
function freeHours(blocks: DayBlock[]): string[] {
  const ranges: [number, number][] = []
  for (let hour = 6; hour < 22; hour++) {
    if (blocks.some((b) => hour >= b.start && hour < b.start + b.hours)) continue
    const last = ranges.at(-1)
    if (last?.[1] === hour) last[1] = hour + 1
    else ranges.push([hour, hour + 1])
  }
  return ranges.map(([from, to]) => hourRange(from, to))
}

describe.each(DAYS)('the sample day in config, %s (T11.5)', (_, day) => {
  it('has courts of different names, each with its rate and something on it', () => {
    expect(day.length).toBeGreaterThan(1)
    expect(new Set(day.map((c) => c.court)).size).toBe(day.length)
    for (const c of day) {
      expect(c.court.trim()).not.toBe('')
      expect(c.rate, c.court).toBeGreaterThan(0)
      expect(c.blocks.length, c.court).toBeGreaterThan(0)
    }
  })

  it('has no two blocks of a court that overlap, and lists them in the order of the day', () => {
    for (const c of day) {
      c.blocks.slice(1).forEach((b, i) => {
        const last = c.blocks[i]
        expect(b.start, `${c.court}: ${b.who} after ${last.who}`).toBeGreaterThanOrEqual(last.start + last.hours)
      })
    }
  })

  it('has no block that starts before 6 AM or runs past 10 PM, each of them whole hours', () => {
    for (const c of day) {
      for (const b of c.blocks) {
        const name = `${c.court}: ${b.who}`
        expect(Number.isInteger(b.start) && Number.isInteger(b.hours), name).toBe(true)
        expect(b.hours, name).toBeGreaterThanOrEqual(1)
        expect(b.start, name).toBeGreaterThanOrEqual(6)
        expect(b.start + b.hours, name).toBeLessThanOrEqual(22)
      }
    }
  })

  it('says who and what on every block', () => {
    for (const b of blocksOf(day)) {
      expect(b.who.trim()).not.toBe('')
      expect(b.note.trim(), b.who).not.toBe('')
    }
  })
})

describe('the two days are the same Tuesday (T11.5)', () => {
  /** "Ana R." and "Ana" are one player, "Kim & Lara" and "Diego + Paolo" two. */
  const people = (who: string) => who.split(/\s*[&+]\s*/).map((name) => name.replace(/\s+[A-Z]\.$/, '').trim())
  const onPlotline = new Set(blocksOf(withPlotline).filter((b) => b.status !== 'closed').flatMap((b) => people(b.who)))
  /** On the board, or in a message under it. */
  const inTheChat = new Set([...blocksOf(before), ...dayBoard.chat.messages].flatMap((b) => people(b.who)))

  it('the same courts, at the same rates, in the same order', () => {
    const courts = (day: DayCourt[]) => day.map(({ court, rate }) => ({ court, rate }))
    expect(courts(before)).toEqual(courts(withPlotline))
  })

  it('everyone on the Before day is on the board With Plotline', () => {
    expect([...inTheChat].filter((name) => !onPlotline.has(name))).toEqual([])
  })

  it('everyone on the board With Plotline is on the Before day, on its board or in its messages', () => {
    expect([...onPlotline].filter((name) => !inTheChat.has(name))).toEqual([])
  })

  it('Before, nobody is sure: every block is a maybe or a clash', () => {
    for (const b of blocksOf(before)) expect(['maybe', 'clash'], b.who).toContain(b.status)
  })

  it('With Plotline, every block is paid, a proof to review, open play or closed, and there is one of each', () => {
    expect(new Set(blocksOf(withPlotline).map((b) => b.status))).toEqual(new Set(['paid', 'proof', 'open', 'closed']))
  })
})

describe('what the board works out from the day With Plotline (T11.5)', () => {
  it('the open slots are each court’s free hours, and there are some to post', () => {
    for (const c of withPlotline) expect(openSlots(c.blocks), c.court).toEqual(freeHours(c.blocks))
    expect(withPlotline.flatMap((c) => openSlots(c.blocks)).length).toBeGreaterThan(0)
  })

  it('the proofs are the blocks marked "Proof to review", each paid in a way venues take', () => {
    const marked = withPlotline.flatMap((c) =>
      c.blocks
        .filter((b) => b.status === 'proof')
        .map((b) => ({
          who: b.who,
          court: c.court,
          time: hourLabel(b.start),
          amount: c.rate * b.hours + pricing.bookingFee,
          method: b.method,
        })),
    )
    const proofs = proofsToReview(withPlotline, pricing.bookingFee)
    expect(marked.length).toBeGreaterThan(0)
    expect(proofs).toHaveLength(marked.length)
    expect(proofs).toEqual(expect.arrayContaining(marked))
    for (const p of proofs) expect(p.method, p.who).toMatch(/^(GCash|Maya|Bank transfer)$/)
  })

  it('open play is on the board as "Never billed", with no skill level', () => {
    const open = blocksOf(withPlotline).filter((b) => b.status === 'open')
    for (const b of open) expect(b).toMatchObject({ who: 'Open play', note: 'Never billed' })
    expect(pricing.notBilled.join(' ')).toMatch(/open play/i)
  })
})
