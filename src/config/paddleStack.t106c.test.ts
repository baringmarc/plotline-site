// T10.6c copy (TASKS.md Milestone 10; the user, 2026-12-23): Americano and Mexicano refill a court at once, so "no text
// still says rounds wait". Plan: "the hints and details of `americano` and `mexicano`, and the guide's section on them, no
// longer mention rounds, and the guide says they mix best with a few players waiting, since with nobody waiting the same
// four go back on"; `board.roundWait` is gone. "Round Robin" is a format's name, so it stays.
import { describe, expect, it } from 'vitest'
import * as pageMeta from './pageMeta'
import { paddleStack } from './site'

const ROUNDS = /\brounds?\b(?![\s-]*robin)/i

/** Every piece of text in a config object, with where it is. Copy made by a function isn't read here. */
function texts(value: unknown, path: string): [path: string, text: string][] {
  if (typeof value === 'string') return [[path, value]]
  if (value === null || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, v]) => texts(v, `${path}.${key}`))
}

const format = (id: 'americano' | 'mexicano') => paddleStack.formats.find((f) => f.id === id)!
const guideItem = paddleStack.guide.sections.find((x) => /americano/i.test(x.title) && /mexicano/i.test(x.title))!

describe('no copy speaks of rounds any more (T10.6c)', () => {
  it.each(['americano', 'mexicano'] as const)('%s: neither its hint nor its explanation', (id) => {
    expect(format(id).hint).not.toMatch(ROUNDS)
    expect(format(id).details).not.toMatch(ROUNDS)
  })

  it('nor anything else on the Paddle Stack page or in the pages’ descriptions', () => {
    const all = [...texts(paddleStack, 'paddleStack'), ...texts({ ...pageMeta }, 'pageMeta')]
    expect(all.length).toBeGreaterThan(100)
    expect(all.filter(([, text]) => ROUNDS.test(text))).toEqual([])
  })

  it('board.roundWait is gone', () => {
    expect(paddleStack.board).not.toHaveProperty('roundWait')
  })
})

describe('what the copy still says (T10.6c)', () => {
  it('Americano: fewest games go on first, new partners, everyone’s own record, and singles', () => {
    expect(format('americano').hint).toMatch(/partner/i)
    expect(format('americano').details).toMatch(/fewest games/i)
    expect(format('americano').details).toMatch(/partner/i)
    expect(format('americano').details).toMatch(/singles/i)
  })

  it('Mexicano: by the standings, by level at first, 1st and 4th against 2nd and 3rd, and singles', () => {
    expect(format('mexicano').hint).toMatch(/standings/i)
    const { details } = format('mexicano')
    for (const part of [/level/i, /standings/i, /1st and 4th/i, /2nd and 3rd/i, /singles/i]) expect(details).toMatch(part)
  })

  it('the guide says they mix best with a few players waiting, since otherwise the same players go back on', () => {
    expect(guideItem.body).toMatch(/\bfew\b[^.]*\bwaiting\b/i)
    expect(guideItem.body).toMatch(/\bsame (four|players|people)\b/i)
    expect(guideItem.body).toMatch(/\bmix/i)
  })
})
