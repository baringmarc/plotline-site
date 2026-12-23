// T9.5 Replace a player on court: the engine (TASKS.md Milestone 9; SPEC §4 "Players" *Replace*; SPEC §6 rows of
// 2026-12-07 (Milestone 9, and "T9.5: replacing a partner of a locked pair on court takes the pair off together") and
// 2026-12-08 (T9.5 choices)).
// Do (the user's calls): "Engine `replacePlayer(session, gameId, outId, inId?, to: 'front' | 'out')`: the incoming
// player takes the same team spot, the game keeps its id and stays on … A locked pair's partner is replaced with the
// pair as one side: the pair goes off together and the next pair, or the next two solos, come in … Refused with clear
// codes when nobody is waiting, or for a game already over. In Round Robin the swapped game … carries on."
// Acceptance: "tests cover replacing with the next in line and with a picked player, both destinations (front keeps
// them next; time out until Back in line), the team spot and game id kept, a pair swap, Winners stay's streak after a
// swap, refusals with nothing changed".
//
// Plan names: `replacePlayer(session, gameId, outId, inId: string | undefined, to: 'front' | 'out'): Session`;
// `replaceCandidates(session, gameId, outId): string[][]` (waiting sides that may come in, line order);
// `nextIn(session, gameId, outId): string[] | null`; `Game.replaced?: string[]` (who left the game mid-play, in the
// order they left); new `StackError` code `'nobody-waiting'`; `serialize`/`deserialize` stay version 4.
//
// A locked pair is compared as a set of its two players where the plan doesn't fix the order inside it.
import { describe, expect, it } from 'vitest'
import {
  StackError,
  WIN_CAP,
  backInLine,
  createSession,
  deserialize,
  fillCourts,
  nextIn,
  recordScore,
  replaceCandidates,
  replacePlayer,
  serialize,
  skipGame,
  timeOut,
  unlockPair,
} from './engine'
import type { Format, Game, Play, Session } from './types'

// ---------- helpers ----------

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo']

const idOf = (s: Session, name: string) => {
  const p = s.players.find((x) => x.name === name)
  if (!p) throw new Error(`no player ${name}`)
  return p.id
}
const nameOf = (s: Session, id: string) => s.players.find((p) => p.id === id)!.name
const names = (s: Session, ids: readonly string[]) => ids.map((id) => nameOf(s, id))
const statusOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.status
const sorted = (list: readonly string[]) => [...list].sort()

const playing = (s: Session) => s.games.filter((g) => g.status === 'playing')
const onCourt = (s: Session, court: number): Game => {
  const g = playing(s).find((x) => x.court === court)
  if (!g) throw new Error(`nothing on court ${court}`)
  return g
}
const gameById = (s: Session, id: string): Game => s.games.find((g) => g.id === id)!

function start(format: Format, courts: number, count: number, play: Play = 'doubles'): Session {
  return fillCourts(createSession({ format, courts, play, names: NAMES.slice(0, count) }))
}

/** Fair rotation, 1 court, Ana & Ben locked (on court as team A against Cy & Dee), then `rest` waiting. */
function pairOnCourt(rest: string[], locks: [string, string][] = []): Session {
  const s = fillCourts(
    createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee', ...rest], locks: [['Ana', 'Ben'], ...locks] }),
  )
  const g = onCourt(s, 1)
  // Sanity: the pair is one team on court.
  expect(sorted(names(s, g.teamA))).toEqual(['Ana', 'Ben'])
  expect(names(s, g.teamB)).toEqual(['Cy', 'Dee'])
  return s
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

const snapshotOf = (s: Session) => JSON.parse(JSON.stringify(s)) as Session

/** Fair rotation doubles, 1 court, 6 players: Ana & Cy (A) vs Ben & Dee (B) on court 1, Eli and Fay waiting. */
function six(): Session {
  const s = start('fair', 1, 6)
  const g = onCourt(s, 1)
  expect(names(s, g.teamA)).toEqual(['Ana', 'Cy'])
  expect(names(s, g.teamB)).toEqual(['Ben', 'Dee'])
  expect(names(s, s.line)).toEqual(['Eli', 'Fay'])
  return s
}

// ---------- a solo replaced by the next in line ----------

describe('replacing a solo with the next in line (T9.5)', () => {
  it('with no pick, the first waiting solo in line comes in and takes the same team spot (same team, same index)', () => {
    const s = six()
    const g = onCourt(s, 1)
    const next = replacePlayer(s, g.id, idOf(s, 'Cy'), undefined, 'front')
    const after = gameById(next, g.id)
    expect(names(next, after.teamA)).toEqual(['Ana', 'Eli'])
    expect(names(next, after.teamB)).toEqual(['Ben', 'Dee'])
  })

  it('a player on team B index 0 is replaced at team B index 0', () => {
    const s = six()
    const g = onCourt(s, 1)
    const next = replacePlayer(s, g.id, idOf(s, 'Ben'), undefined, 'front')
    const after = gameById(next, g.id)
    expect(names(next, after.teamA)).toEqual(['Ana', 'Cy'])
    expect(names(next, after.teamB)).toEqual(['Eli', 'Dee'])
  })

  it('the game keeps its id, its court and stays playing with no score; no game is added', () => {
    const s = six()
    const g = onCourt(s, 1)
    const next = replacePlayer(s, g.id, idOf(s, 'Cy'), undefined, 'front')
    expect(next.games).toHaveLength(s.games.length)
    const after = gameById(next, g.id)
    expect(after.id).toBe(g.id)
    expect(after.court).toBe(1)
    expect(after.status).toBe('playing')
    expect(after.scoreA).toBeUndefined()
    expect(after.scoreB).toBeUndefined()
    expect(after.winner).toBeUndefined()
    expect(playing(next)).toHaveLength(1)
  })

  it('the incoming player leaves the line and is playing', () => {
    const s = six()
    const next = replacePlayer(s, onCourt(s, 1).id, idOf(s, 'Cy'), undefined, 'front')
    expect(statusOf(next, 'Eli')).toBe('playing')
    expect(next.line).not.toContain(idOf(s, 'Eli'))
  })

  it('records the outgoing player in game.replaced', () => {
    const s = six()
    const g = onCourt(s, 1)
    expect(g.replaced).toBeUndefined()
    const next = replacePlayer(s, g.id, idOf(s, 'Cy'), undefined, 'front')
    expect(gameById(next, g.id).replaced).toEqual([idOf(s, 'Cy')])
  })

  it('a waiting pair is never split for a solo: the default skips it and takes the first waiting solo behind it', () => {
    // Line: Eli & Fay (locked), then Gus, Hal.
    const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 8), locks: [['Eli', 'Fay']] }))
    const g = onCourt(s, 1)
    expect(names(s, s.line)).toEqual(['Eli', 'Fay', 'Gus', 'Hal'])
    const next = replacePlayer(s, g.id, idOf(s, 'Cy'), undefined, 'front')
    expect(names(next, gameById(next, g.id).teamA)).toEqual(['Ana', 'Gus'])
    expect(statusOf(next, 'Eli')).toBe('waiting')
    expect(statusOf(next, 'Fay')).toBe('waiting')
  })

  it('works in singles: the next waiting player takes the side', () => {
    const s = start('fair', 1, 3, 'singles')
    const g = onCourt(s, 1)
    expect(names(s, g.teamA)).toEqual(['Ana'])
    expect(names(s, g.teamB)).toEqual(['Ben'])
    const next = replacePlayer(s, g.id, idOf(s, 'Ana'), undefined, 'front')
    expect(names(next, gameById(next, g.id).teamA)).toEqual(['Cy'])
    expect(names(next, gameById(next, g.id).teamB)).toEqual(['Ben'])
    expect(names(next, next.line)).toEqual(['Ana'])
  })
})

// ---------- a picked player ----------

describe('replacing a solo with a picked waiting player (T9.5)', () => {
  it('the picked solo comes in at the same spot, ahead of anyone in front of them in line', () => {
    const s = six()
    const g = onCourt(s, 1)
    const next = replacePlayer(s, g.id, idOf(s, 'Cy'), idOf(s, 'Fay'), 'front')
    expect(names(next, gameById(next, g.id).teamA)).toEqual(['Ana', 'Fay'])
    expect(statusOf(next, 'Fay')).toBe('playing')
    // Eli keeps waiting; Cy is at the front of the line ahead of Eli.
    expect(names(next, next.line)).toEqual(['Cy', 'Eli'])
  })
})

// ---------- destinations ----------

describe('where the replaced player goes (T9.5)', () => {
  it("'front': the replaced player waits at the front of the line", () => {
    const s = six()
    const next = replacePlayer(s, onCourt(s, 1).id, idOf(s, 'Cy'), undefined, 'front')
    expect(statusOf(next, 'Cy')).toBe('waiting')
    expect(names(next, next.line)).toEqual(['Cy', 'Fay'])
  })

  it("'front' keeps them next: when the game ends they are the first to go back on", () => {
    const s = six()
    const g = onCourt(s, 1)
    let next = replacePlayer(s, g.id, idOf(s, 'Ana'), undefined, 'front')
    next = fillCourts(recordScore(next, g.id, 11, 6))
    const g2 = onCourt(next, 1)
    expect(g2.id).not.toBe(g.id)
    // Ana stood first in line, so she is in the next game, as team A's first player (Fair rotation).
    expect(nameOf(next, g2.teamA[0])).toBe('Ana')
  })

  it("'out': the replaced player is on a time out, not in the line", () => {
    const s = six()
    const next = replacePlayer(s, onCourt(s, 1).id, idOf(s, 'Cy'), undefined, 'out')
    expect(statusOf(next, 'Cy')).toBe('out')
    expect(next.line).not.toContain(idOf(s, 'Cy'))
    expect(names(next, next.line)).toEqual(['Fay'])
  })

  it("'out' lasts until Back in line: courts refill without them, then Back in line puts them at the back", () => {
    const s = six()
    const g = onCourt(s, 1)
    let next = replacePlayer(s, g.id, idOf(s, 'Cy'), undefined, 'out')
    next = fillCourts(skipGame(next, g.id))
    const g2 = onCourt(next, 1)
    expect([...g2.teamA, ...g2.teamB]).not.toContain(idOf(s, 'Cy'))
    expect(statusOf(next, 'Cy')).toBe('out')
    const lineBefore = [...next.line]
    next = backInLine(next, idOf(s, 'Cy'))
    expect(statusOf(next, 'Cy')).toBe('waiting')
    expect(next.line).toEqual([...lineBefore, idOf(s, 'Cy')])
  })
})

// ---------- several swaps ----------

describe('game.replaced keeps everyone who left, in the order they left (T9.5)', () => {
  it('two swaps in one game append both, first out first', () => {
    const s = six()
    const g = onCourt(s, 1)
    let next = replacePlayer(s, g.id, idOf(s, 'Cy'), undefined, 'out')
    next = replacePlayer(next, g.id, idOf(s, 'Ana'), undefined, 'out')
    const after = gameById(next, g.id)
    expect(names(next, after.teamA)).toEqual(['Fay', 'Eli'])
    expect(after.replaced).toEqual([idOf(s, 'Cy'), idOf(s, 'Ana')])
  })

  it('a replaced player who comes straight back in leaves a session that still saves and loads as it is', () => {
    const s = six()
    const g = onCourt(s, 1)
    // Cy goes to the front, so the next default for Ana is Cy again.
    let next = replacePlayer(s, g.id, idOf(s, 'Cy'), undefined, 'front')
    next = replacePlayer(next, g.id, idOf(s, 'Ana'), undefined, 'front')
    const after = gameById(next, g.id)
    expect(names(next, after.teamA)).toEqual(['Cy', 'Eli'])
    expect(deserialize(serialize(next))).toEqual(next)
  })
})

// ---------- locked pairs ----------

describe('a locked pair is replaced as one side (T9.5, the user\'s call 2026-12-07)', () => {
  it('either partner going out takes the pair off together; by default the next two solos come in', () => {
    const s = pairOnCourt(['Eli', 'Fay', 'Gus'])
    const g = onCourt(s, 1)
    const next = replacePlayer(s, g.id, idOf(s, 'Ben'), undefined, 'front')
    const after = gameById(next, g.id)
    expect(names(next, after.teamA)).toEqual(['Eli', 'Fay'])
    expect(names(next, after.teamB)).toEqual(['Cy', 'Dee'])
    expect(after.id).toBe(g.id)
    expect(after.status).toBe('playing')
    expect(statusOf(next, 'Eli')).toBe('playing')
    expect(statusOf(next, 'Fay')).toBe('playing')
  })

  it("'front': the pair waits together at the front of the line, still locked", () => {
    const s = pairOnCourt(['Eli', 'Fay', 'Gus'])
    const next = replacePlayer(s, onCourt(s, 1).id, idOf(s, 'Ana'), undefined, 'front')
    expect(sorted(names(next, next.line.slice(0, 2)))).toEqual(['Ana', 'Ben'])
    expect(names(next, next.line.slice(2))).toEqual(['Gus'])
    expect(statusOf(next, 'Ana')).toBe('waiting')
    expect(statusOf(next, 'Ben')).toBe('waiting')
    expect(next.players.find((p) => p.name === 'Ana')!.partner).toBe(idOf(s, 'Ben'))
  })

  it("'out': both partners go on a time out", () => {
    const s = pairOnCourt(['Eli', 'Fay', 'Gus'])
    const next = replacePlayer(s, onCourt(s, 1).id, idOf(s, 'Ana'), undefined, 'out')
    expect(statusOf(next, 'Ana')).toBe('out')
    expect(statusOf(next, 'Ben')).toBe('out')
    expect(next.line).not.toContain(idOf(s, 'Ana'))
    expect(next.line).not.toContain(idOf(s, 'Ben'))
  })

  it('both partners are appended to game.replaced', () => {
    const s = pairOnCourt(['Eli', 'Fay'])
    const g = onCourt(s, 1)
    const next = replacePlayer(s, g.id, idOf(s, 'Ana'), undefined, 'front')
    expect(sorted(gameById(next, g.id).replaced ?? [])).toEqual(sorted([idOf(s, 'Ana'), idOf(s, 'Ben')]))
  })

  it('by default a waiting pair at the front of the line comes in as the team', () => {
    // Line: Eli & Fay (locked), Gus, Hal.
    const s = pairOnCourt(['Eli', 'Fay', 'Gus', 'Hal'], [['Eli', 'Fay']])
    expect(names(s, s.line)).toEqual(['Eli', 'Fay', 'Gus', 'Hal'])
    const g = onCourt(s, 1)
    const next = replacePlayer(s, g.id, idOf(s, 'Ana'), undefined, 'front')
    expect(sorted(names(next, gameById(next, g.id).teamA))).toEqual(['Eli', 'Fay'])
    expect(statusOf(next, 'Gus')).toBe('waiting')
  })

  it('a picked partner of a waiting pair brings in that pair', () => {
    // Line: Eli, Fay, then Gus & Hal (locked).
    const s = pairOnCourt(['Eli', 'Fay', 'Gus', 'Hal'], [['Gus', 'Hal']])
    const g = onCourt(s, 1)
    const next = replacePlayer(s, g.id, idOf(s, 'Ana'), idOf(s, 'Hal'), 'front')
    expect(sorted(names(next, gameById(next, g.id).teamA))).toEqual(['Gus', 'Hal'])
    expect(statusOf(next, 'Eli')).toBe('waiting')
    expect(statusOf(next, 'Fay')).toBe('waiting')
  })

  it('a picked solo comes in with the next waiting solo in line', () => {
    // Line: Eli & Fay (locked), Gus, Hal, Ida. Picking Gus brings Gus and Hal, not the pair at the front.
    const s = pairOnCourt(['Eli', 'Fay', 'Gus', 'Hal', 'Ida'], [['Eli', 'Fay']])
    const g = onCourt(s, 1)
    const next = replacePlayer(s, g.id, idOf(s, 'Ana'), idOf(s, 'Gus'), 'front')
    expect(names(next, gameById(next, g.id).teamA)).toEqual(['Gus', 'Hal'])
    expect(statusOf(next, 'Eli')).toBe('waiting')
    expect(statusOf(next, 'Ida')).toBe('waiting')
  })

  it('after Unlock on court, one former partner can be replaced alone', () => {
    const s = unlockPair(pairOnCourt(['Eli', 'Fay']), 'p1')
    const g = onCourt(s, 1)
    const next = replacePlayer(s, g.id, idOf(s, 'Ana'), undefined, 'front')
    expect(names(next, gameById(next, g.id).teamA)).toEqual(['Eli', 'Ben'])
    expect(statusOf(next, 'Ben')).toBe('playing')
    expect(names(next, next.line)).toEqual(['Ana', 'Fay'])
  })
})

// ---------- candidates and the default ----------

describe('replaceCandidates and nextIn (T9.5)', () => {
  it('a solo out: waiting solos only, in line order; nextIn is the first of them', () => {
    // Line: Eli, Fay & Gus (locked), Hal.
    const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 8), locks: [['Fay', 'Gus']] }))
    const g = onCourt(s, 1)
    const out = idOf(s, 'Cy')
    expect(replaceCandidates(s, g.id, out)).toEqual([[idOf(s, 'Eli')], [idOf(s, 'Hal')]])
    expect(nextIn(s, g.id, out)).toEqual([idOf(s, 'Eli')])
  })

  it('a pair out: pairs and, with two or more waiting solos, solos, in line order; nextIn is a solo plus the next solo', () => {
    // Line: Eli, Fay, Gus & Hal (locked).
    const s = pairOnCourt(['Eli', 'Fay', 'Gus', 'Hal'], [['Gus', 'Hal']])
    const g = onCourt(s, 1)
    const out = idOf(s, 'Ana')
    const candidates = replaceCandidates(s, g.id, out)
    expect(candidates).toHaveLength(3)
    expect(candidates[0]).toEqual([idOf(s, 'Eli')])
    expect(candidates[1]).toEqual([idOf(s, 'Fay')])
    expect(sorted(candidates[2])).toEqual(sorted([idOf(s, 'Gus'), idOf(s, 'Hal')]))
    expect(nextIn(s, g.id, out)).toEqual([idOf(s, 'Eli'), idOf(s, 'Fay')])
  })

  it('a pair out with a pair at the front: nextIn is that pair', () => {
    const s = pairOnCourt(['Eli', 'Fay', 'Gus', 'Hal'], [['Eli', 'Fay']])
    const g = onCourt(s, 1)
    expect(sorted(nextIn(s, g.id, idOf(s, 'Ben')) ?? [])).toEqual(sorted([idOf(s, 'Eli'), idOf(s, 'Fay')]))
  })

  it('a pair out with only one waiting solo: only pairs are candidates', () => {
    // Line: Eli, Gus & Hal (locked).
    const s = pairOnCourt(['Eli', 'Gus', 'Hal'], [['Gus', 'Hal']])
    const g = onCourt(s, 1)
    const candidates = replaceCandidates(s, g.id, idOf(s, 'Ana'))
    expect(candidates).toHaveLength(1)
    expect(sorted(candidates[0])).toEqual(sorted([idOf(s, 'Gus'), idOf(s, 'Hal')]))
  })

  it('nobody eligible: no candidates and nextIn is null', () => {
    const s = start('fair', 1, 4)
    const g = onCourt(s, 1)
    expect(replaceCandidates(s, g.id, idOf(s, 'Ana'))).toEqual([])
    expect(nextIn(s, g.id, idOf(s, 'Ana'))).toBeNull()
  })

  it('players on a time out are not candidates', () => {
    const s = timeOut(six(), 'p5')
    const g = onCourt(s, 1)
    expect(replaceCandidates(s, g.id, idOf(s, 'Ana'))).toEqual([[idOf(s, 'Fay')]])
    expect(nextIn(s, g.id, idOf(s, 'Ana'))).toEqual([idOf(s, 'Fay')])
  })
})

// ---------- refusals ----------

describe('refusals leave the session unchanged (T9.5)', () => {
  const refuse = (s: Session, fn: (s: Session) => unknown, code: string) => {
    deepFreeze(s)
    const before = snapshotOf(s)
    expectCode(() => fn(s), code)
    expect(s).toEqual(before)
  }

  it("nobody waiting: 'nobody-waiting'", () => {
    const s = start('fair', 1, 4)
    const g = onCourt(s, 1)
    refuse(s, (x) => replacePlayer(x, g.id, idOf(s, 'Ana'), undefined, 'front'), 'nobody-waiting')
  })

  it("a solo out with only a pair waiting: 'nobody-waiting' (the pair isn't split)", () => {
    const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 6), locks: [['Eli', 'Fay']] }))
    const g = onCourt(s, 1)
    expect(names(s, s.line)).toEqual(['Eli', 'Fay'])
    refuse(s, (x) => replacePlayer(x, g.id, idOf(s, 'Ana'), undefined, 'front'), 'nobody-waiting')
  })

  it("a pair out with a single solo waiting: 'nobody-waiting'", () => {
    const s = pairOnCourt(['Eli'])
    const g = onCourt(s, 1)
    refuse(s, (x) => replacePlayer(x, g.id, idOf(s, 'Ana'), undefined, 'out'), 'nobody-waiting')
  })

  it("a game already over: 'game-over'", () => {
    let s = six()
    const g = onCourt(s, 1)
    s = recordScore(s, g.id, 11, 4)
    refuse(s, (x) => replacePlayer(x, g.id, g.teamA[0], undefined, 'front'), 'game-over')
  })

  it("an unknown game: 'not-found'", () => {
    const s = six()
    refuse(s, (x) => replacePlayer(x, 'g99', idOf(s, 'Ana'), undefined, 'front'), 'not-found')
  })

  it("a player not in that game: 'not-found'", () => {
    const s = six()
    const g = onCourt(s, 1)
    refuse(s, (x) => replacePlayer(x, g.id, idOf(s, 'Eli'), undefined, 'front'), 'not-found')
  })

  it("a player on another court's game: 'not-found'", () => {
    const s = start('fair', 2, 10)
    const g1 = onCourt(s, 1)
    const g2 = onCourt(s, 2)
    refuse(s, (x) => replacePlayer(x, g1.id, g2.teamA[0], undefined, 'front'), 'not-found')
  })

  it("a pick that is playing: 'not-waiting'", () => {
    const s = six()
    const g = onCourt(s, 1)
    refuse(s, (x) => replacePlayer(x, g.id, idOf(s, 'Ana'), idOf(s, 'Ben'), 'front'), 'not-waiting')
  })

  it("a pick on a time out: 'not-waiting'", () => {
    const s = timeOut(six(), 'p5')
    const g = onCourt(s, 1)
    expect(statusOf(s, 'Eli')).toBe('out')
    refuse(s, (x) => replacePlayer(x, g.id, idOf(s, 'Ana'), idOf(s, 'Eli'), 'front'), 'not-waiting')
  })

  it("a pick from a waiting pair for a solo: 'bad-pair'", () => {
    const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 8), locks: [['Eli', 'Fay']] }))
    const g = onCourt(s, 1)
    refuse(s, (x) => replacePlayer(x, g.id, idOf(s, 'Ana'), idOf(s, 'Fay'), 'front'), 'bad-pair')
  })

  it("a destination other than 'front' or 'out': 'bad-combo'", () => {
    const s = six()
    const g = onCourt(s, 1)
    refuse(s, (x) => replacePlayer(x, g.id, idOf(s, 'Ana'), undefined, 'back' as 'front'), 'bad-combo')
  })
})

describe('replacePlayer is pure (T9.5)', () => {
  it('does not change its input, including a game that already has a replaced list', () => {
    const s = six()
    const g = onCourt(s, 1)
    const once = deepFreeze(replacePlayer(s, g.id, idOf(s, 'Cy'), undefined, 'out'))
    const before = snapshotOf(once)
    const twice = replacePlayer(once, g.id, idOf(s, 'Ana'), undefined, 'out')
    expect(once).toEqual(before)
    expect(gameById(once, g.id).replaced).toEqual([idOf(s, 'Cy')])
    expect(gameById(twice, g.id).replaced).toEqual([idOf(s, 'Cy'), idOf(s, 'Ana')])
  })
})

// ---------- Winners stay ----------

describe("Winners stay's cap after a swap (T9.5)", () => {
  /**
   * Winners stay, 1 court, 8 players. Game 1: Ana & Cy beat Ben & Dee 11–5. Game 2: winner 1 + next 1 against winner 2 +
   * next 2, so Ana & Eli vs Cy & Fay, with Gus, Hal, Ben, Dee waiting. Then Cy (a staying winner on a run of 1) is
   * replaced by the next in line, Gus, and goes to the front.
   */
  function swapped() {
    let s = fillCourts(createSession({ format: 'winners-split', courts: 1, names: NAMES.slice(0, 8) }))
    s = recordScore(s, onCourt(s, 1).id, 11, 5)
    const g2 = onCourt(s, 1)
    expect(names(s, g2.teamA)).toEqual(['Ana', 'Eli'])
    expect(names(s, g2.teamB)).toEqual(['Cy', 'Fay'])
    expect(names(s, s.line)).toEqual(['Gus', 'Hal', 'Ben', 'Dee'])
    s = replacePlayer(s, g2.id, idOf(s, 'Cy'), undefined, 'front')
    expect(names(s, gameById(s, g2.id).teamB)).toEqual(['Gus', 'Fay'])
    expect(names(s, s.line)).toEqual(['Cy', 'Hal', 'Ben', 'Dee'])
    return { s, g2 }
  }

  it('the winner still on court keeps their run: Ana reaching WIN_CAP sends all four off, losers first', () => {
    expect(WIN_CAP).toBe(2)
    const { s, g2 } = swapped()
    const next = recordScore(s, g2.id, 11, 3)
    // Ana's second win in a row on this court: nobody stays.
    expect(playing(next)).toHaveLength(0)
    expect(names(next, next.line)).toEqual(['Cy', 'Hal', 'Ben', 'Dee', 'Gus', 'Fay', 'Ana', 'Eli'])
  })

  it("the incoming player's run starts at 0: Gus & Fay winning stay on and split with the next two", () => {
    const { s, g2 } = swapped()
    const next = recordScore(s, g2.id, 3, 11)
    const g3 = onCourt(next, 1)
    expect(g3.id).not.toBe(g2.id)
    expect(names(next, g3.teamA)).toEqual(['Gus', 'Cy'])
    expect(names(next, g3.teamB)).toEqual(['Fay', 'Hal'])
    expect(names(next, next.line)).toEqual(['Ben', 'Dee', 'Ana', 'Eli'])
  })
})

// ---------- Round Robin ----------

describe('Round Robin: the swapped game carries on (T9.5)', () => {
  it('no pairs: a replaced player comes in, the game is scored and the court refills', () => {
    const s = start('round-robin', 1, 6)
    const g = onCourt(s, 1)
    const out = g.teamA[0]
    let next = replacePlayer(s, g.id, out, undefined, 'front')
    expect(gameById(next, g.id).status).toBe('playing')
    expect(gameById(next, g.id).teamA).not.toContain(out)
    next = fillCourts(recordScore(next, g.id, 11, 7))
    expect(gameById(next, g.id).status).toBe('scored')
    expect(playing(next)).toHaveLength(1)
    expect(onCourt(next, 1).id).not.toBe(g.id)
  })

  it('all pairs: a partner out takes the pair off and the next waiting pair comes in', () => {
    const s = fillCourts(
      createSession({
        format: 'round-robin',
        courts: 1,
        pairs: [
          ['Ana', 'Ben'],
          ['Cy', 'Dee'],
          ['Eli', 'Fay'],
        ],
      }),
    )
    const g = onCourt(s, 1)
    const waiting = sorted(s.line)
    expect(waiting).toHaveLength(2)
    const outPair = sorted(g.teamA)
    let next = replacePlayer(s, g.id, g.teamA[0], undefined, 'front')
    expect(sorted(gameById(next, g.id).teamA)).toEqual(waiting)
    expect(sorted(next.line)).toEqual(outPair)
    next = fillCourts(recordScore(next, g.id, 11, 9))
    expect(gameById(next, g.id).status).toBe('scored')
    expect(playing(next)).toHaveLength(1)
  })
})

// ---------- saving ----------

describe('saves carry game.replaced in version 4 (T9.5)', () => {
  const swappedSave = () => {
    const s = six()
    const g = onCourt(s, 1)
    return { s: replacePlayer(s, g.id, idOf(s, 'Cy'), undefined, 'front'), g }
  }
  const edit = (s: Session, fn: (d: { version: number; session: Record<string, unknown> & { games: Record<string, unknown>[] } }) => void) => {
    const d = JSON.parse(serialize(s))
    fn(d)
    return deserialize(JSON.stringify(d))
  }

  it('a swapped session round-trips with replaced kept (version 6 since T10.2)', () => {
    const { s, g } = swappedSave()
    const json = serialize(s)
    expect(JSON.parse(json).version).toBe(6)
    const back = deserialize(json)
    expect(back).toEqual(s)
    expect(gameById(back!, g.id).replaced).toEqual([idOf(s, 'Cy')])
  })

  it('replaced stays on the game once it is scored', () => {
    const { s, g } = swappedSave()
    const scored = recordScore(s, g.id, 11, 8)
    expect(gameById(scored, g.id).replaced).toEqual([idOf(s, 'Cy')])
    expect(gameById(deserialize(serialize(scored))!, g.id).replaced).toEqual([idOf(s, 'Cy')])
  })

  it('a session with no swap saves no replaced field', () => {
    const s = six()
    const d = JSON.parse(serialize(s))
    expect(d.session.games.every((g: Record<string, unknown>) => !('replaced' in g))).toBe(true)
  })

  it.each([
    ['not an array', (g: Record<string, unknown>) => (g.replaced = 'p3')],
    ['a non-string id', (g: Record<string, unknown>) => (g.replaced = [3])],
    ['an unknown player id', (g: Record<string, unknown>) => (g.replaced = ['p99'])],
    ['the same id twice', (g: Record<string, unknown>) => (g.replaced = ['p3', 'p3'])],
    ['a player in that game\'s teams', (g: Record<string, unknown>) => (g.replaced = [(g.teamA as string[])[0]])],
  ])('refuses replaced that is %s', (_label, change) => {
    const { s, g } = swappedSave()
    const index = s.games.findIndex((x) => x.id === g.id)
    expect(edit(s, () => {})).not.toBeNull()
    expect(edit(s, (d) => change(d.session.games[index]))).toBeNull()
  })

  it('refuses replaced in a version 3 save', () => {
    const { s } = swappedSave()
    const plain = six()
    // Sanity: the same session without replaced loads as version 3.
    expect(edit(plain, (d) => (d.version = 3))).not.toBeNull()
    expect(edit(s, (d) => (d.version = 3))).toBeNull()
  })

  it('refuses replaced in a version 2 save', () => {
    const { s } = swappedSave()
    const plain = six()
    const toV2 = (d: { version: number; session: Record<string, unknown> }) => {
      d.version = 2
      d.session.teams = 'open'
    }
    expect(edit(plain, toV2)).not.toBeNull()
    expect(edit(s, toV2)).toBeNull()
  })

  it('refuses replaced in a version 1 save', () => {
    const { s } = swappedSave()
    const plain = six()
    const toV1 = (d: { version: number; session: Record<string, unknown> }) => {
      d.version = 1
      delete d.session.title
      delete d.session.play
    }
    expect(edit(plain, toV1)).not.toBeNull()
    expect(edit(s, toV1)).toBeNull()
  })
})
