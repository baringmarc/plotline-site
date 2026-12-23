// T10.2 Start times: the engine and the saves (TASKS.md Milestone 10, T10.2; SPEC §4 "Saving"; SPEC §6 rows of 2026-12-23).
// Do: "each game records when it went on court (`Game.startedAt`, epoch ms, passed into the engine so it stays pure).
// Saves go to version 6; versions 1–5 still load, with no time on their games." Acceptance: "the time set in every format
// and after a replace (unchanged), version 5 → 6 loading and version 6 round trips, … a bad `startedAt` refused".
//
// Plan names: an optional last argument `now?: number` on `fillCourts(session, now?)`, `recordScore(session, gameId, a, b,
// now?)` and `recordWinner(session, gameId, winner, now?)`. Every game such a call puts on court gets `startedAt: now`;
// without `now` it gets no `startedAt` field. Games already there are never stamped again. `deserialize` takes `startedAt`
// in version 6 only, as a non-negative safe integer. Since T10.8 (user, 2026-12-24) `closing` is a list from version 6,
// and a version 5 save's `true` loads as the last court's number.
import { describe, expect, it } from 'vitest'
import {
  addCourt,
  addMatch,
  closeCourt,
  createSession,
  deserialize,
  fillCourts,
  recordScore,
  recordWinner,
  removePlayer,
  replacePlayer,
  serialize,
  skipGame,
  timeOut,
} from './engine'
import type { Format, Game, Play, Scoring, Session, Team } from './types'

// ---------- helpers ----------

// Late evening in Manila (UTC+8), then past midnight there.
const T1 = Date.parse('2026-12-23T23:40:00+08:00')
const T2 = Date.parse('2026-12-23T23:52:00+08:00')
const T3 = Date.parse('2026-12-24T00:07:00+08:00')
const MIN = 60_000

const NAMES = [
  'Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo',
  'Kit', 'Lu', 'Mo', 'Ned', 'Oli', 'Pia', 'Quin', 'Ray', 'Sol', 'Tess',
]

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

const make = (format: Format, play: Play, opts: { courts?: number; players?: number; scoring?: Scoring } = {}) =>
  createSession({ format, play, courts: opts.courts ?? 2, names: NAMES.slice(0, opts.players ?? 12), scoring: opts.scoring })

const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const team = (s: Session, list: string[]) => list.map((n) => idOf(s, n)) as Team
const playing = (s: Session) => s.games.filter((g) => g.status === 'playing')
const on = (s: Session, court: number): Game => {
  const g = playing(s).find((x) => x.court === court)
  if (!g) throw new Error(`nothing on court ${court}`)
  return g
}
const byId = (s: Session, id: string) => s.games.find((g) => g.id === id)!
const times = (games: Game[]) => games.map((g) => g.startedAt)

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    for (const v of Object.values(o as object)) deepFreeze(v)
  }
  return o
}

/** The session with no start times. */
const timeless = (s: Session): Session => ({
  ...s,
  games: s.games.map((g) => {
    const rest = { ...g }
    delete rest.startedAt
    return rest
  }),
})

/** Ends a game in whichever way the session keeps results. */
const finish = (s: Session, g: Game, winner: 'A' | 'B', now?: number) =>
  s.scoring === 'winner' ? recordWinner(s, g.id, winner, now) : winner === 'A' ? recordScore(s, g.id, 11, 6, now) : recordScore(s, g.id, 6, 11, now)

// ---------- the time set ----------

describe('the start time is set in every format (T10.2)', () => {
  it.each(COMBOS)('%s %s: fillCourts gives every game it puts on court the time', (format, play) => {
    const s = fillCourts(make(format, play), T1)
    expect(playing(s)).toHaveLength(2)
    expect(times(s.games)).toEqual([T1, T1])
  })

  it.each(COMBOS)('%s %s: later games get their own time; earlier ones keep theirs, on court or ended', (format, play) => {
    let s = fillCourts(make(format, play), T1)
    // Every court is played out once, the refills at T2.
    for (const g of playing(s)) s = finish(s, g, 'A', T2)
    s = fillCourts(s, T2)
    const later = s.games.slice(2)
    expect(later).toHaveLength(2)
    expect(times(later)).toEqual([T2, T2])
    expect(times(s.games.slice(0, 2))).toEqual([T1, T1])
    // Filling again with nothing free changes nothing, whatever the time.
    expect(fillCourts(s, T3)).toEqual(s)
  })

  it.each(COMBOS)('%s %s: without a time, games have no startedAt field', (format, play) => {
    let s = fillCourts(make(format, play))
    for (const g of playing(s)) s = finish(s, g, 'B')
    s = fillCourts(s)
    expect(s.games).toHaveLength(4)
    for (const g of s.games) expect('startedAt' in g, g.id).toBe(false)
  })

  it.each(COMBOS)('%s %s: the time changes nothing else, over 12 results', (format, play) => {
    let timed = fillCourts(make(format, play), T1)
    let plain = fillCourts(make(format, play))
    for (let i = 0; i < 12; i++) {
      const now = T1 + (i + 1) * 7 * MIN
      const winner = i % 3 === 1 ? 'B' : 'A'
      timed = fillCourts(finish(timed, playing(timed)[0], winner, now), now)
      plain = fillCourts(finish(plain, playing(plain)[0], winner))
      expect(timeless(timed)).toEqual(plain)
    }
    expect(timed.games.length).toBeGreaterThanOrEqual(12)
    expect(times(timed.games).every((t) => typeof t === 'number')).toBe(true)
    expect(times(timed.games)).toEqual([...times(timed.games)].sort((a, b) => a! - b!))
  })

  it('the free court gets the new time while the game on the other court keeps its own', () => {
    let s = fillCourts(make('fair', 'doubles'), T1)
    s = fillCourts(recordScore(s, on(s, 1).id, 11, 4, T2), T2)
    expect(on(s, 1).startedAt).toBe(T2)
    expect(on(s, 2).startedAt).toBe(T1)
  })

  it('0 is a time like any other', () => {
    let s = fillCourts(make('winners-split', 'doubles', { courts: 1 }), 0)
    expect(on(s, 1).startedAt).toBe(0)
    s = recordScore(s, on(s, 1).id, 11, 4, 0)
    expect(on(s, 1).startedAt).toBe(0)
  })

  it('a court added during the session, and a fixed match, get the time they went on', () => {
    let s = fillCourts(make('fair', 'doubles', { courts: 1 }), T1)
    s = addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal']))
    s = fillCourts(addCourt(s), T2)
    expect(on(s, 2)).toMatchObject({ teamA: team(s, ['Eli', 'Fay']), teamB: team(s, ['Gus', 'Hal']), startedAt: T2 })
    expect(on(s, 1).startedAt).toBe(T1)
  })
})

describe('Winners stay: the result itself puts the next game on (T10.2)', () => {
  it.each<Scoring>(['points', 'winner'])('a %s result gives the next game its time, and fillCourts doesn’t change it', (scoring) => {
    const s = fillCourts(make('winners-split', 'doubles', { courts: 1, scoring }), T1)
    const first = on(s, 1)
    const next = finish(s, first, 'A', T2)
    expect(on(next, 1).id).not.toBe(first.id)
    expect(on(next, 1).startedAt).toBe(T2)
    expect(byId(next, first.id).startedAt).toBe(T1)
    expect(on(fillCourts(next, T3), 1).startedAt).toBe(T2)
  })

  it.each<Scoring>(['points', 'winner'])('a %s result without a time gives the next game no startedAt field', (scoring) => {
    const s = fillCourts(make('winners-split', 'doubles', { courts: 1, scoring }), T1)
    const next = finish(s, on(s, 1), 'B')
    expect(playing(next)).toHaveLength(1)
    expect('startedAt' in on(next, 1)).toBe(false)
  })
})

describe('a game keeps its start time (T10.2)', () => {
  const start = () => fillCourts(make('fair', 'doubles'), T1)

  it.each(['front', 'out'] as const)('after a replace (%s), and through the fill that follows', (to) => {
    const s = start()
    const g = on(s, 1)
    const next = fillCourts(replacePlayer(s, g.id, g.teamA[0], undefined, to), T2)
    expect(byId(next, g.id).replaced).toEqual([g.teamA[0]])
    expect(byId(next, g.id).startedAt).toBe(T1)
    expect(on(next, 2).startedAt).toBe(T1)
  })

  it('when it is scored, skipped or cancelled', () => {
    const s = start()
    const g = on(s, 1)
    for (const [ended, status] of [
      [recordScore(s, g.id, 11, 3, T2), 'scored'],
      [skipGame(s, g.id), 'skipped'],
      [removePlayer(s, g.teamB[0]), 'cancelled'],
    ] as const) {
      expect(byId(fillCourts(ended, T2), g.id)).toMatchObject({ status, startedAt: T1 })
    }
  })

  it('when someone in the line takes a time out', () => {
    const s = start()
    expect(times(playing(fillCourts(timeOut(s, s.line[0]), T2)))).toEqual([T1, T1])
  })
})

describe('the actions stay pure (T10.2)', () => {
  it('a time never changes the session passed in', () => {
    const idle = deepFreeze(make('winners-split', 'doubles', { courts: 1 }))
    const s = deepFreeze(fillCourts(idle, T1))
    const next = recordScore(s, on(s, 1).id, 11, 5, T2)
    expect(idle.games).toEqual([])
    expect(times(s.games)).toEqual([T1])
    expect(times(next.games)).toEqual([T1, T2])
  })
})

// ---------- saving ----------

type Save = { version: number; session: Record<string, unknown> & { games: Record<string, unknown>[] } }
const saveOf = (s: Session) => JSON.parse(serialize(s)) as Save
const load = (d: unknown) => deserialize(JSON.stringify(d))

/** Turns a save into an older version's shape. Versions 3–5 differ from 6 only in the fields they may hold. */
const asVersion = (d: Save, version: number): Save => {
  d.version = version
  if (version === 2) d.session.teams = 'open'
  if (version === 1) {
    delete d.session.title
    delete d.session.play
  }
  return d
}

describe('saves are version 6, with start times (T10.2)', () => {
  it.each(COMBOS)('%s %s: a session mid-play round-trips with its times, and both carry on the same', (format, play) => {
    let s = fillCourts(make(format, play), T1)
    s = fillCourts(finish(s, on(s, 1), 'A', T2), T2)
    s = fillCourts(finish(s, on(s, 2), 'B', T3), T3)
    const d = saveOf(s)
    expect(d.version).toBe(6)
    expect(d.session.games.map((g) => g.startedAt)).toEqual(times(s.games))
    const back = deserialize(serialize(s))
    expect(back).toEqual(s)
    expect(times(back!.games).filter((t) => t === T1)).toHaveLength(2)
    const g = playing(s)[0]
    expect(fillCourts(finish(back!, g, 'A', T3 + MIN), T3 + MIN)).toEqual(fillCourts(finish(s, g, 'A', T3 + MIN), T3 + MIN))
  })

  it('a session without times is saved in version 6 with no startedAt, and loads back equal', () => {
    const s = fillCourts(make('fair', 'doubles'))
    const d = saveOf(s)
    expect(d.version).toBe(6)
    expect(d.session.games.filter((g) => 'startedAt' in g)).toEqual([])
    expect(load(d)).toEqual(s)
  })

  it('0 and the largest safe whole number load', () => {
    const d = saveOf(fillCourts(make('fair', 'doubles'), T1))
    d.session.games[0].startedAt = 0
    d.session.games[1].startedAt = Number.MAX_SAFE_INTEGER
    expect(times(load(d)!.games)).toEqual([0, Number.MAX_SAFE_INTEGER])
  })

  it.each<[string, unknown]>([
    ['a negative number', -1],
    ['a fraction', T1 + 0.5],
    ['past the safe whole numbers', Number.MAX_SAFE_INTEGER + 1],
    ['a string', String(T1)],
    ['a date string', '2026-12-23T15:40:00Z'],
    ['null', null],
    ['true', true],
    ['a list', [T1]],
    ['an object', {}],
  ])('refuses a start time that is %s, on a playing game and on an ended one', (_label, bad) => {
    const make2 = () => {
      const s = fillCourts(make('fair', 'doubles'), T1)
      return saveOf(fillCourts(recordScore(s, on(s, 1).id, 11, 2, T2), T2))
    }
    expect(load(make2()), 'the untouched save loads').not.toBeNull()
    for (const status of ['playing', 'scored']) {
      const d = make2()
      d.session.games.find((g) => g.status === status)!.startedAt = bad
      expect(load(d), status).toBeNull()
    }
  })

  it.each([7, 0, -6, 5.5, '6', null])('refuses the unknown version %j', (version) => {
    const d = saveOf(fillCourts(make('fair', 'doubles'), T1))
    expect(d.version).toBe(6)
    ;(d as { version: unknown }).version = version
    expect(load(d)).toBeNull()
  })
})

describe('older saves still load, with no times (T10.2)', () => {
  it.each([5, 4, 3, 2, 1])('version %i loads with no time on its games, plays on with them, and is saved again as version 6', (version) => {
    const s = fillCourts(make('fair', 'doubles', { players: 9 }))
    const back = load(asVersion(saveOf(s), version))
    expect(back).toEqual(s)
    expect(back!.games.some((g) => 'startedAt' in g)).toBe(false)
    const g = on(back!, 1)
    const next = fillCourts(recordScore(back!, g.id, 11, 8, T2), T2)
    expect('startedAt' in byId(next, g.id)).toBe(false)
    expect('startedAt' in on(next, 2)).toBe(false)
    expect(on(next, 1).startedAt).toBe(T2)
    expect(saveOf(next).version).toBe(6)
    expect(deserialize(serialize(next))).toEqual(next)
  })

  it.each([5, 4, 3, 2, 1])('a version %i save holding a start time is refused', (version) => {
    const s = fillCourts(make('fair', 'doubles', { players: 9 }))
    expect(load(asVersion(saveOf(s), version)), 'without one it loads').not.toBeNull()
    const d = asVersion(saveOf(s), version)
    d.session.games[0].startedAt = T1
    expect(load(d)).toBeNull()
  })

  it('a version 5 save keeps everything it could hold: matches, order, replaced, closing and Winner only', () => {
    // Winner only, 2 courts, 14 players: after some games the partner rule gives a game an order.
    let s = fillCourts(make('fair', 'doubles', { players: 14, scoring: 'winner' }))
    for (let i = 0; i < 20 && !playing(s).some((g) => g.order); i++) s = fillCourts(finish(s, playing(s)[0], i % 2 ? 'B' : 'A'))
    const g = playing(s).find((x) => x.order)!
    expect(g, 'a game on court with an order').toBeDefined()
    s = replacePlayer(s, g.id, g.teamA[0], undefined, 'front')
    const [a, b, c, d] = s.line
    s = closeCourt(addMatch(s, [a, b], [c, d]), 2)
    const save = asVersion(saveOf(s), 5)
    // Before version 6 the mark was the last court's, and only ever `true` (T9.4); a list since T10.8.
    save.session.closing = true
    expect(save.session).toMatchObject({ scoring: 'winner', closing: true, matches: [{ teamA: [a, b], teamB: [c, d] }] })
    const back = load(save)
    expect(back).toEqual(s)
    expect(back!.matches).toHaveLength(1)
    expect(byId(back!, g.id).order).toHaveLength(4)
    expect(byId(back!, g.id).replaced).toHaveLength(1)
    expect(back!.closing).toEqual([2])
    expect(saveOf(back!)).toEqual({ version: 6, session: { ...save.session, closing: [2] } })
  })
})
