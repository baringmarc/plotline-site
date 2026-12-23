// T10.8 Close any court: the engine and the saves (TASKS.md Milestone 10, T10.8, Acceptance (user, 2026-12-24); SPEC §6
// row of 2026-12-24, which replaces T9.4's "the highest-numbered court" and "Add a court clears a closing mark").
// Acceptance: "closing the first, a middle and the last court, free (goes at once) and busy (after its game); the others
// keep their numbers, games and colours; nobody goes on a closed court in any format; several courts closing at once,
// each with its own Keep court; the last court left open can't be closed; Add a court; the save, … and Next game after
// Court 1 closes; saves … from before still load."
//
// Plan names (2026-12-24): `Session.courts` is the highest court number in use; `Session.closed?: number[]`, the closed
// numbers below it, ascending, absent when none; `Session.closing?: number[]`, the courts that close after their game,
// ascending, absent when none. `openCourts(session)` (ascending, closing ones included), `closeCourt(session, court)`,
// `keepCourt(session, court)`, `addCourt(session)`; `bad-courts` for a court that isn't open, for the last court that
// would stay (a closing one doesn't count), and for a 13th open court. Saves stay at version 6: `closed` only from
// version 6, `closing` a list from version 6, and `true` from versions 4 to 6 loads as `[courts]`.
// Closing the last court alone is in engine.t94close.test.ts; the board is in StackPage.t108close.test.tsx.
import { describe, expect, it } from 'vitest'
import {
  StackError,
  addCourt,
  closeCourt,
  createSession,
  deserialize,
  fillCourts,
  gamesAhead,
  keepCourt,
  nextGame,
  openCourts,
  recordScore,
  recordWinner,
  removePlayer,
  serialize,
  skipGame,
  standings,
} from './engine'
import type { Format, Game, Play, Scoring, Session } from './types'

// ---------- helpers ----------

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu', 'Mo', 'Ned']

/** Every format in each play it's offered in. */
const COMBOS: [Format, Play][] = [
  ['fair', 'doubles'],
  ['fair', 'singles'],
  ['winners-split', 'doubles'],
  ['americano', 'doubles'],
  ['americano', 'singles'],
  ['round-robin', 'doubles'],
  ['round-robin', 'singles'],
  ['mexicano', 'doubles'],
  ['mexicano', 'singles'],
  ['skill-groups', 'doubles'],
  ['skill-groups', 'singles'],
  ['winners-losers', 'doubles'],
  ['winners-losers', 'singles'],
]

const names = (s: Session, list: readonly string[]) => list.map((pid) => s.players.find((p) => p.id === pid)!.name)
const lineNames = (s: Session) => names(s, s.line)
const playing = (s: Session) => s.games.filter((g) => g.status === 'playing')
const busyCourts = (s: Session) => playing(s).map((g) => g.court).sort((a, b) => a - b)
const on = (s: Session, court: number): Game | undefined => playing(s).find((g) => g.court === court)
const onCourt = (s: Session, court: number): Game => {
  const g = on(s, court)
  if (!g) throw new Error(`nothing on court ${court}`)
  return g
}
/** Who is on a court, by name, whatever the teams. */
const four = (s: Session, court: number) => names(s, [...onCourt(s, court).teamA, ...onCourt(s, court).teamB]).sort()

const start = (format: Format, courts: number, count: number, play: Play = 'doubles', scoring?: Scoring) =>
  fillCourts(createSession({ format, courts, play, scoring, names: NAMES.slice(0, count) }))

/** Fair rotation, three busy courts: Ana to Dee on 1, Eli to Hal on 2, Ida to Lu on 3; Mo and Ned wait. */
const three = (scoring?: Scoring) => start('fair', 3, 14, 'doubles', scoring)

/** Three courts with this one's game scored and nobody on it yet. */
const freeOn = (court: number) => recordScore(three(), onCourt(three(), court).id, 11, 5)

type How = 'scored' | 'won' | 'skipped' | 'cancelled'
/** Ends the game on a court, without filling anything. */
function endGame(s: Session, court: number, how: How = 'scored'): Session {
  const g = onCourt(s, court)
  if (how === 'won') return recordWinner(s, g.id, 'A')
  if (how === 'skipped') return skipGame(s, g.id)
  if (how === 'cancelled') return removePlayer(s, g.teamA[0])
  return recordScore(s, g.id, 11, 5)
}

function expectCode(fn: () => unknown, code: string) {
  let caught: unknown
  try {
    fn()
  } catch (e) {
    caught = e
  }
  expect(caught).toBeInstanceOf(StackError)
  expect((caught as StackError).code).toBe(code)
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    for (const v of Object.values(o as object)) deepFreeze(v)
  }
  return o
}

// ---------- openCourts ----------

describe('openCourts (T10.8)', () => {
  it('a new session has them all, 1 to 12', () => {
    expect(openCourts(start('fair', 1, 4))).toEqual([1])
    expect(openCourts(start('fair', 3, 6))).toEqual([1, 2, 3])
    expect(openCourts(start('fair', 12, 6))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  })

  it('leaves out the closed ones, and keeps a closing one until its game ends', () => {
    const closing = closeCourt(three(), 1)
    expect(openCourts(closing)).toEqual([1, 2, 3])
    expect(openCourts(endGame(closing, 1))).toEqual([2, 3])
  })
})

// ---------- a free court ----------

describe('closing a free court: it goes at once (T10.8)', () => {
  it.each([
    [1, 'the first', { courts: 3, closed: [1], open: [2, 3] }],
    [2, 'a middle one', { courts: 3, closed: [2], open: [1, 3] }],
    [3, 'the last', { courts: 2, closed: undefined, open: [1, 2] }],
  ])('court %i, %s: the others keep their numbers and games, and nobody is marked closing', (court, _label, want) => {
    const s = deepFreeze(freeOn(court))
    expect(on(s, court)).toBeUndefined()
    const next = closeCourt(s, court)
    expect(next.courts).toBe(want.courts)
    expect(next.closed).toEqual(want.closed)
    expect(next.closing).toBeUndefined()
    expect(openCourts(next)).toEqual(want.open)
    expect(next.games).toEqual(s.games)
    expect(next.line).toEqual(s.line)
    expect(next.players).toEqual(s.players)
    // Six wait, enough for a game, but the closed court takes none.
    expect(next.line).toHaveLength(6)
    expect(fillCourts(next)).toEqual(next)
  })

  it('several, in any order: the closed numbers are kept ascending', () => {
    let s = closeCourt(createSession({ format: 'fair', courts: 5, names: NAMES }), 4)
    s = closeCourt(s, 2)
    expect(s.courts).toBe(5)
    expect(s.closed).toEqual([2, 4])
    expect(openCourts(s)).toEqual([1, 3, 5])
  })

  it('when the highest goes, `courts` drops past the closed ones under it', () => {
    const five = createSession({ format: 'fair', courts: 5, names: NAMES })
    const s = closeCourt(closeCourt(closeCourt(five, 3), 4), 1)
    expect(s.closed).toEqual([1, 3, 4])
    const next = closeCourt(s, 5)
    expect(next.courts).toBe(2)
    expect(next.closed).toEqual([1])
    expect(openCourts(next)).toEqual([2])
  })

  it('and no closed list is left when none is under it', () => {
    const next = closeCourt(closeCourt(createSession({ format: 'fair', courts: 3, names: NAMES }), 2), 3)
    expect(next.courts).toBe(1)
    expect(next.closed).toBeUndefined()
    expect(openCourts(next)).toEqual([1])
  })
})

// ---------- a busy court ----------

describe('closing a busy court: it goes after its game (T10.8)', () => {
  it.each([1, 2, 3])('court %i is marked, and nothing else changes', (court) => {
    const s = deepFreeze(three())
    const next = closeCourt(s, court)
    expect(next).toEqual({ ...s, closing: [court] })
    expect(next.closed).toBeUndefined()
    expect(fillCourts(next)).toEqual(next)
    // Closing it again changes nothing.
    expect(closeCourt(deepFreeze(next), court)).toEqual(next)
  })

  it.each([1, 2, 3].flatMap((court) => (['scored', 'won', 'skipped', 'cancelled'] as const).map((how): [number, How] => [court, how])))(
    'court %i, its game %s: it goes in that same action, and the other courts’ games play on',
    (court, how) => {
      const closing = deepFreeze(closeCourt(three(how === 'won' ? 'winner' : undefined), court))
      const others = [1, 2, 3].filter((c) => c !== court)
      const next = endGame(closing, court, how)
      expect(openCourts(next)).toEqual(others)
      expect(next.courts).toBe(court === 3 ? 2 : 3)
      expect(next.closed).toEqual(court === 3 ? undefined : [court])
      expect(next.closing).toBeUndefined()
      for (const c of others) expect(onCourt(next, c)).toEqual(onCourt(closing, c))
      // Its game keeps its court number.
      const ended = next.games.find((g) => g.id === onCourt(closing, court).id)!
      expect(ended).toMatchObject({ court, status: how === 'won' ? 'scored' : how })
      // Enough are waiting for a game, but nobody starts on it.
      expect(next.line.length).toBeGreaterThanOrEqual(4)
      expect(fillCourts(next)).toEqual(next)
    },
  )

  it('court 1 scored: its four go to the back in the order they came on, and go on courts 2 and 3 from there', () => {
    let s = endGame(closeCourt(three(), 1), 1)
    expect(lineNames(s)).toEqual(['Mo', 'Ned', 'Ana', 'Ben', 'Cy', 'Dee'])
    s = fillCourts(endGame(s, 2))
    expect(four(s, 2)).toEqual(['Ana', 'Ben', 'Mo', 'Ned'])
    s = fillCourts(endGame(s, 3))
    expect(four(s, 3)).toEqual(['Cy', 'Dee', 'Eli', 'Fay'])
    expect(busyCourts(s)).toEqual([2, 3])
  })

  it('a game ending on another court leaves court 1 closing, and that court refills', () => {
    const closing = closeCourt(three(), 1)
    const next = fillCourts(endGame(closing, 2))
    expect(next.closing).toEqual([1])
    expect(onCourt(next, 1)).toEqual(onCourt(closing, 1))
    expect(busyCourts(next)).toEqual([1, 2, 3])
  })

  it('the closed court’s results still count in the standings', () => {
    const plain = endGame(three(), 1)
    const closed = endGame(closeCourt(three(), 1), 1)
    expect(closed.closed).toEqual([1])
    expect(standings(closed)).toEqual(standings(plain))
  })
})

// ---------- several at once ----------

describe('several courts closing at once, each with its own Keep court (T10.8)', () => {
  it('marks are kept ascending, whichever was asked for first', () => {
    const s = deepFreeze(closeCourt(three(), 3))
    const both = closeCourt(s, 1)
    expect(both.closing).toEqual([1, 3])
    expect(both.games).toEqual(s.games)
    expect(openCourts(both)).toEqual([1, 2, 3])
  })

  it('keepCourt clears that court’s mark only', () => {
    const s = three()
    const both = deepFreeze(closeCourt(closeCourt(s, 1), 3))
    expect(keepCourt(both, 1).closing).toEqual([3])
    expect(keepCourt(both, 3).closing).toEqual([1])
    expect(both.closing).toEqual([1, 3])
    const kept = keepCourt(keepCourt(both, 1), 3)
    expect(kept.closing).toBeUndefined()
    expect(kept).toEqual(s)
  })

  it('keeping a court that isn’t closing changes nothing', () => {
    const s = deepFreeze(closeCourt(three(), 1))
    expect(keepCourt(s, 2)).toEqual(s)
  })

  it('a kept court refills after its game while the other one still closes', () => {
    let s = keepCourt(closeCourt(closeCourt(three(), 1), 3), 1)
    s = fillCourts(endGame(s, 1))
    expect(on(s, 1)).toBeDefined()
    expect(s.closing).toEqual([3])
    s = fillCourts(endGame(s, 3))
    expect(openCourts(s)).toEqual([1, 2])
  })

  it('courts 1 and 3: each goes when its own game ends, 1 first', () => {
    const both = closeCourt(closeCourt(three(), 1), 3)
    const first = fillCourts(endGame(both, 1))
    expect(first).toMatchObject({ courts: 3, closed: [1], closing: [3] })
    expect(busyCourts(first)).toEqual([2, 3])
    const second = fillCourts(endGame(first, 3))
    expect(second).toMatchObject({ courts: 2, closed: [1] })
    expect(second.closing).toBeUndefined()
    expect(openCourts(second)).toEqual([2])
    expect(busyCourts(second)).toEqual([2])
  })

  it('courts 1 and 3: 3 first, and court 1 is still closing', () => {
    const both = closeCourt(closeCourt(three(), 1), 3)
    const first = fillCourts(endGame(both, 3, 'skipped'))
    expect(first).toMatchObject({ courts: 2, closing: [1] })
    expect(first.closed).toBeUndefined()
    expect(onCourt(first, 1)).toEqual(onCourt(both, 1))
    const second = fillCourts(endGame(first, 1))
    expect(second).toMatchObject({ courts: 2, closed: [1] })
    expect(second.closing).toBeUndefined()
  })

  it('courts 2 and 3: 2 first, then 3, which leaves court 1 with no closed list', () => {
    const first = endGame(closeCourt(closeCourt(three(), 2), 3), 2)
    expect(first).toMatchObject({ courts: 3, closed: [2], closing: [3] })
    const second = endGame(first, 3)
    expect(second.courts).toBe(1)
    expect(second.closed).toBeUndefined()
    expect(second.closing).toBeUndefined()
    expect(openCourts(second)).toEqual([1])
  })
})

// ---------- what can't be closed ----------

describe("what can't be closed: 'bad-courts', and nothing changes (T10.8)", () => {
  it('the last court open, whatever its number, busy or free', () => {
    const busy = deepFreeze(endGame(closeCourt(start('fair', 2, 10), 1), 1))
    expect(openCourts(busy)).toEqual([2])
    expect(on(busy, 2)).toBeDefined()
    expectCode(() => closeCourt(busy, 2), 'bad-courts')
    const free = deepFreeze(closeCourt(createSession({ format: 'fair', courts: 2, names: NAMES.slice(0, 2) }), 1))
    expectCode(() => closeCourt(free, 2), 'bad-courts')
  })

  it('the only court that would stay while the others are closing', () => {
    const two = deepFreeze(closeCourt(start('fair', 2, 10), 1))
    expectCode(() => closeCourt(two, 2), 'bad-courts')
    const s = deepFreeze(closeCourt(closeCourt(three(), 1), 3))
    expectCode(() => closeCourt(s, 2), 'bad-courts')
    // The ones already closing are unchanged, not refused.
    expect(closeCourt(s, 1)).toEqual(s)
    expect(closeCourt(s, 3)).toEqual(s)
    // Once one is kept, the other can close.
    expect(closeCourt(keepCourt(s, 1), 2).closing).toEqual([2, 3])
  })

  it('a free court, while the only other one is closing', () => {
    // Six players: court 1 plays, court 2 is free.
    const s = start('fair', 2, 6)
    expect(on(s, 2)).toBeUndefined()
    const closing = deepFreeze(closeCourt(s, 1))
    expect(closing.closing).toEqual([1])
    expectCode(() => closeCourt(closing, 2), 'bad-courts')
  })

  it('a court that is closed already', () => {
    const s = deepFreeze(closeCourt(freeOn(1), 1))
    expectCode(() => closeCourt(s, 1), 'bad-courts')
  })

  it.each([[0], [-1], [4], [1.5], [Number.NaN]])('%s of three courts', (court) => {
    const s = deepFreeze(three())
    expectCode(() => closeCourt(s, court), 'bad-courts')
  })
})

// ---------- Add a court ----------

describe('addCourt opens the lowest closed number first, then the next new one (T10.8)', () => {
  it('courts 1 and 3 of five closed: 1, then 3, then 6', () => {
    const five = createSession({ format: 'fair', courts: 5, names: NAMES })
    const s = deepFreeze(closeCourt(closeCourt(five, 1), 3))
    const first = addCourt(s)
    expect(first).toMatchObject({ courts: 5, closed: [3] })
    const second = addCourt(first)
    expect(second.courts).toBe(5)
    expect(second.closed).toBeUndefined()
    const third = addCourt(second)
    expect(third.courts).toBe(6)
    expect(openCourts(third)).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('a reopened court fills from the front of the line; the games on the others are untouched', () => {
    const closed = endGame(closeCourt(three(), 1), 1)
    const added = addCourt(closed)
    expect(added.games).toEqual(closed.games)
    expect(added.line).toEqual(closed.line)
    const next = fillCourts(added)
    expect(four(next, 1)).toEqual(['Ana', 'Ben', 'Mo', 'Ned'])
    expect(lineNames(next)).toEqual(['Cy', 'Dee'])
    for (const c of [2, 3]) expect(onCourt(next, c)).toEqual(onCourt(closed, c))
  })

  it('leaves the closing marks alone', () => {
    const closing = closeCourt(closeCourt(three(), 1), 3)
    const next = addCourt(closing)
    expect(next).toMatchObject({ courts: 4, closing: [1, 3] })
    expect(openCourts(next)).toEqual([1, 2, 3, 4])
    // One closed, one still closing: the closed one comes back.
    const reopened = addCourt(endGame(closing, 1))
    expect(reopened).toMatchObject({ courts: 3, closing: [3] })
    expect(reopened.closed).toBeUndefined()
  })

  it("is refused with 12 open; with court 5 of the 12 closed it opens court 5, and then it's refused", () => {
    const twelve = createSession({ format: 'fair', courts: 12, names: NAMES })
    expectCode(() => addCourt(twelve), 'bad-courts')
    const s = closeCourt(twelve, 5)
    expect(s).toMatchObject({ courts: 12, closed: [5] })
    const next = deepFreeze(addCourt(s))
    expect(openCourts(next)).toHaveLength(12)
    expect(next.closed).toBeUndefined()
    expectCode(() => addCourt(next), 'bad-courts')
  })
})

// ---------- every format ----------

describe('nobody goes on a closed court, in any format (T10.8)', () => {
  it.each(COMBOS)('%s %s: court 1 closes after its game, and 24 results later courts 2 and 3 have played on without it', (format, play) => {
    const from = start(format, 3, 14, play)
    let s = closeCourt(from, 1)
    // The other two refill while court 1 is closing.
    s = fillCourts(endGame(s, 2))
    expect(busyCourts(s)).toEqual([1, 2, 3])
    expect(onCourt(s, 1)).toEqual(onCourt(from, 1))
    s = fillCourts(endGame(s, 1))
    expect(s).toMatchObject({ courts: 3, closed: [1] })
    expect(busyCourts(s)).toEqual([2, 3])
    const count = s.games.length
    for (let i = 0; i < 24; i++) {
      const g = onCourt(s, i % 2 ? 2 : 3)
      s = fillCourts(i % 5 === 4 ? skipGame(s, g.id) : recordScore(s, g.id, i % 3 ? 11 : 4, i % 3 ? 4 : 11))
      expect(busyCourts(s), `after result ${i + 1}`).toEqual([2, 3])
    }
    expect(s.games).toHaveLength(count + 24)
    expect(s.games.slice(count).every((g) => g.court !== 1)).toBe(true)
    expect(s.closed).toEqual([1])
  })

  it.each(COMBOS)('%s %s: court 1 opened again takes a game at once', (format, play) => {
    const closed = fillCourts(endGame(closeCourt(start(format, 3, 14, play), 1), 1))
    const next = fillCourts(addCourt(closed))
    expect(busyCourts(next)).toEqual([1, 2, 3])
    expect(next.closed).toBeUndefined()
    for (const c of [2, 3]) expect(onCourt(next, c)).toEqual(onCourt(closed, c))
  })
})

describe('Winners stay: all four leave a closing court, losers first, whichever court it is (T10.8)', () => {
  it('court 1 closing, Ana & Cy win: Ben, Dee, then Ana, Cy go to the back', () => {
    const closing = closeCourt(start('winners-split', 3, 14), 1)
    const next = endGame(closing, 1)
    expect(lineNames(next)).toEqual(['Mo', 'Ned', 'Ben', 'Dee', 'Ana', 'Cy'])
    expect(busyCourts(next)).toEqual([2, 3])
    expect(openCourts(next)).toEqual([2, 3])
  })

  it('the winners on a court that isn’t closing stay on, also on the highest one', () => {
    const closing = closeCourt(start('winners-split', 3, 14), 1)
    const next = endGame(closing, 3)
    expect(four(next, 3)).toEqual(['Ida', 'Kit', 'Mo', 'Ned'])
    expect(next.closing).toEqual([1])
    expect(lineNames(next)).toEqual(['Jo', 'Lu'])
  })
})

// ---------- Next game ----------

describe('Next game after court 1 closes (T10.8)', () => {
  it('a closed court isn’t a free one: the next game is known, and it’s the one that starts', () => {
    const s = endGame(closeCourt(three(), 1), 1)
    const next = nextGame(s)
    expect(next).not.toBeNull()
    expect(names(s, [...next!.teamA, ...next!.teamB]).sort()).toEqual(['Ana', 'Ben', 'Mo', 'Ned'])
    for (const court of [2, 3]) {
      const after = fillCourts(endGame(s, court))
      expect(onCourt(after, court)).toMatchObject({ teamA: next!.teamA, teamB: next!.teamB })
    }
  })

  it('how many games go on before each waiting player counts the open courts only', () => {
    const s = start('fair', 2, 14)
    expect(lineNames(s)).toEqual(['Ida', 'Jo', 'Kit', 'Lu', 'Mo', 'Ned'])
    const closing = closeCourt(s, 1)
    expect(gamesAhead(closing)).toEqual([0, 0, 0, 0, 1, 1])
    const closed = endGame(closing, 1)
    expect(closed.closed).toEqual([1])
    expect(gamesAhead(closed)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 2, 2])
  })
})

// ---------- many changes ----------

/** A small seeded generator, so a failure repeats. */
function rng(seed: number) {
  let x = seed
  return () => {
    x = (x + 0x6d2b79f5) | 0
    let t = Math.imul(x ^ (x >>> 15), 1 | x)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The courts agree with each other: numbers in order, the highest open, closing ones busy, one always staying. */
function expectCourtsConsistent(s: Session, label: string) {
  const closed = s.closed ?? []
  const closing = s.closing ?? []
  const all = Array.from({ length: s.courts }, (_, i) => i + 1)
  const open = openCourts(s)
  if (s.closed !== undefined) expect(closed.length, `${label}: closed is absent when none`).toBeGreaterThan(0)
  if (s.closing !== undefined) expect(closing.length, `${label}: closing is absent when none`).toBeGreaterThan(0)
  expect(closed, `${label}: closed, ascending, below the highest`).toEqual(all.slice(0, -1).filter((c) => closed.includes(c)))
  expect(open, `${label}: open`).toEqual(all.filter((c) => !closed.includes(c)))
  expect(closing, `${label}: closing, ascending, each busy`).toEqual(open.filter((c) => closing.includes(c) && on(s, c)))
  expect(closing.length, `${label}: one court stays`).toBeLessThan(open.length)
  const busy = busyCourts(s)
  expect(new Set(busy).size, `${label}: one game a court`).toBe(busy.length)
  expect(busy.filter((c) => !open.includes(c)), `${label}: games on closed courts`).toEqual([])
}

describe('over many changes, courts opening and closing in any order (T10.8)', () => {
  it.each(COMBOS)('%s %s: nobody starts on a closed or closing court, and every step saves and loads', (format, play) => {
    const seen = { several: 0, gaps: 0, reopened: 0, kept: 0 }
    for (let seed = 1; seed <= 10; seed++) {
      const next = rng(seed)
      const pick = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)]
      let s = start(format, 1 + Math.floor(next() * 4), 14, play)
      for (let step = 0; step < 40; step++) {
        const label = `seed ${seed}, step ${step}`
        const before = s
        const staying = openCourts(s).filter((c) => !s.closing?.includes(c))
        const r = next()
        if (r < 0.2 && staying.length > 1) s = closeCourt(s, pick(staying))
        else if (r < 0.3 && s.closing) {
          s = keepCourt(s, pick(s.closing))
          seen.kept++
        } else if (r < 0.42 && openCourts(s).length < 5) {
          if (s.closed) seen.reopened++
          s = addCourt(s)
        } else if (playing(s).length > 0) s = endGame(s, pick(playing(s)).court, next() < 0.2 ? 'skipped' : 'scored')
        expectCourtsConsistent(s, `${label}, before filling`)
        s = fillCourts(s)
        expectCourtsConsistent(s, label)
        for (const g of s.games.slice(before.games.length)) {
          expect(before.closing ?? [], `${label}: a new game on a court that was closing`).not.toContain(g.court)
        }
        expect(deserialize(serialize(s)), `${label}: save and load`).toEqual(s)
        if ((s.closing?.length ?? 0) > 1) seen.several++
        if (s.closed) seen.gaps++
      }
    }
    // The walk came through each case.
    for (const [what, times] of Object.entries(seen)) expect(times, what).toBeGreaterThan(0)
  })
})

// ---------- saves ----------

type SaveData = { version: number; session: Record<string, unknown> & { games: Record<string, unknown>[] } }
const saveOf = (s: Session): SaveData => JSON.parse(serialize(s)) as SaveData
const load = (d: SaveData) => deserialize(JSON.stringify(d))
/** The save with some of the session's fields replaced. */
const withFields = (s: Session, fields: Record<string, unknown>): SaveData => {
  const d = saveOf(s)
  return { ...d, session: { ...d.session, ...fields } }
}

/** Five courts with 2 and 4 closed; ten players, so courts 1 and 3 are busy and court 5 is free. */
const gapped = () => fillCourts(closeCourt(closeCourt(createSession({ format: 'fair', courts: 5, names: NAMES.slice(0, 10) }), 2), 4))

describe('saves hold the closed and closing courts, still at version 6 (T10.8)', () => {
  it.each(['scored', 'skipped', 'cancelled'] as const)('court 1 closed after its game was %s: it loads exactly, and plays on', (how) => {
    const s = fillCourts(endGame(closeCourt(three(), 1), 1, how))
    const d = saveOf(s)
    expect(d.version).toBe(6)
    expect(d.session.closed).toEqual([1])
    expect('closing' in d.session).toBe(false)
    const back = deserialize(serialize(s))
    expect(back).toEqual(s)
    expect(fillCourts(endGame(back!, 2))).toEqual(fillCourts(endGame(s, 2)))
  })

  it('courts closing, alone and beside closed ones, load exactly', () => {
    const s = closeCourt(closeCourt(three(), 1), 3)
    const d = saveOf(s)
    expect(d.version).toBe(6)
    expect(d.session.closing).toEqual([1, 3])
    expect('closed' in d.session).toBe(false)
    expect(deserialize(serialize(s))).toEqual(s)
    const both = closeCourt(gapped(), 1)
    expect(both).toMatchObject({ closed: [2, 4], closing: [1] })
    expect(deserialize(serialize(both))).toEqual(both)
  })

  it('with nothing closed or closing, the save has neither field', () => {
    const { session } = saveOf(addCourt(closeCourt(freeOn(1), 1)))
    expect('closed' in session).toBe(false)
    expect('closing' in session).toBe(false)
  })

  const BAD_CLOSED: [string, unknown][] = [
    ['the highest court', [5]],
    ['the highest court too', [2, 5]],
    ['a court above it', [2, 6]],
    ['a number twice', [2, 2]],
    ['out of order', [4, 2]],
    ['a court with a game playing on it', [1]],
    ['one of them with a game playing on it', [2, 3]],
    ['court 0', [0]],
    ['not a whole number', [2.5]],
    ['a string', ['2']],
    ['a number, not a list', 2],
    ['true', true],
    ['null', null],
  ]
  it.each(BAD_CLOSED)('closed doesn’t load with %s', (_label, closed) => {
    expect(load(saveOf(gapped())), 'as saved, it loads').toEqual(gapped())
    expect(load(withFields(gapped(), { closed: [4] }))?.closed, 'another good list loads').toEqual([4])
    expect(load(withFields(gapped(), { closed }))).toBeNull()
  })

  const BAD_CLOSING: [string, unknown][] = [
    ['a free court', [5]],
    ['a busy and a free court', [1, 5]],
    ['a closed court', [2]],
    ['a court above the highest', [6]],
    ['a number twice', [1, 1]],
    ['out of order', [3, 1]],
    ['court 0', [0]],
    ['not a whole number', [1.5]],
    ['a string', ['1']],
    ['a number, not a list', 1],
    ['null', null],
  ]
  it.each(BAD_CLOSING)('closing doesn’t load with %s', (_label, closing) => {
    expect(load(withFields(gapped(), { closing: [1, 3] }))?.closing, 'a good list loads').toEqual([1, 3])
    expect(load(withFields(gapped(), { closing }))).toBeNull()
  })

  it('every open court closing doesn’t load: one always stays', () => {
    expect(load(withFields(start('fair', 2, 10), { closing: [1] }))).not.toBeNull()
    expect(load(withFields(start('fair', 2, 10), { closing: [1, 2] }))).toBeNull()
    const closed = endGame(closeCourt(three(), 1), 1)
    expect(load(withFields(closed, { closing: [2] }))).not.toBeNull()
    expect(load(withFields(closed, { closing: [2, 3] }))).toBeNull()
  })

  it('a finished game may be on a closed court, a playing one may not', () => {
    const d = saveOf(endGame(closeCourt(three(), 1), 1))
    expect(load(d)).not.toBeNull()
    d.session.games.find((g) => g.court === 2)!.court = 1
    expect(load(d)).toBeNull()
  })
})

describe('saves from before still load (T10.8)', () => {
  it.each([4, 5, 6])('version %i with `closing: true` loads with the last court closing, and it goes after its game', (version) => {
    const s = three()
    const d = withFields(s, { closing: true })
    d.version = version
    const back = load(d)
    expect(back).toEqual({ ...s, closing: [3] })
    const after = fillCourts(endGame(back!, 3))
    expect(after.courts).toBe(2)
    expect(after.closing).toBeUndefined()
    // Saved again, it's a list.
    expect(saveOf(back!)).toMatchObject({ version: 6, session: { closing: [3] } })
  })

  it.each([4, 5, 6])('version %i with neither field loads with every court open', (version) => {
    const d = saveOf(three())
    d.version = version
    const back = load(d)
    expect(back).toEqual(three())
    expect(openCourts(back!)).toEqual([1, 2, 3])
  })

  it.each([5, 4, 3, 2, 1])('version %i never held closed courts or a closing list: with one it doesn’t load', (version) => {
    const save = (fields: Record<string, unknown>) => {
      const d = withFields(gapped(), { closed: undefined, ...fields })
      d.version = version
      if (version === 2) d.session.teams = 'open'
      if (version === 1) {
        delete d.session.title
        delete d.session.play
      }
      return d
    }
    expect(load(save({})), 'without them it loads').not.toBeNull()
    expect(load(save({ closed: [2, 4] }))).toBeNull()
    expect(load(save({ closing: [1] }))).toBeNull()
  })
})
