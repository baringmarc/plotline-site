// T9.3 Winner-only scoring: the engine (TASKS.md Milestone 9; SPEC §4 "Paddle Stack rules"; SPEC §6 rows of 2026-12-07).
// Do (the user's calls): a session-wide scoring mode picked at the start, Points (default, today's behavior) or Winner
// only. In Winner only a game holds `winner: 'A' | 'B'` and no scores. Every place that works out the winner from the
// scores (afterGame, Winners stay, Winners vs Losers pools, standings) goes through one helper. Standings rank by
// wins, then win rate (point difference and points are 0). The mode is fixed for the session. Saves go to version 4
// (older saves load as Points).
// Acceptance: "tests cover recording a winner (refused in a Points session and vice versa), each format's next game
// after a winner-only result (Winners stay's split and cap, Winners vs Losers pools, Mexicano's order), standings
// ranking, … version 3 → 4 loading and version 4 round trips".
//
// Names from the approved plan (engine.ts):
// - `Session.scoring?: 'points' | 'winner'` (absent means Points; a Points session never writes the field);
//   `Game.winner?: 'A' | 'B'` (only on a scored game of a Winner only session, which then has no scoreA/scoreB);
// - `createSession({ …, scoring? })`, default Points; an unknown value throws `StackError('bad-scoring')`;
// - `scoringOf(session)`: 'points' | 'winner' (absent → 'points');
// - `recordWinner(session, gameId, winner)`: refused with `bad-scoring` in a Points session; `recordScore` is refused
//   with `bad-scoring` in a Winner only session; a side other than 'A'/'B' → `bad-score`; unknown game → `not-found`;
//   finished game → `game-over`;
// - `gameWinner(game)`: 'A' | 'B' | null;
// - `serialize` writes version 4; `deserialize` reads 4 (scoring absent, 'points' or 'winner'; Winner only: scored
//   games have winner 'A'/'B' and no scores; Points: scored games keep the score rule and have no winner) and 1–3 as Points.
import { describe, expect, it } from 'vitest'
import {
  StackError,
  createSession,
  deserialize,
  fillCourts,
  gameWinner,
  recordScore,
  recordWinner,
  removePlayer,
  scoringOf,
  serialize,
  skipGame,
  standings,
  timeOut,
  addPlayers,
  backInLine,
} from './engine'
import type { Format, Game, Play, Session } from './types'

// ---------- helpers ----------

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo']

const byId = (s: Session, pid: string) => {
  const p = s.players.find((x) => x.id === pid)
  if (!p) throw new Error(`no player ${pid}`)
  return p
}
const id = (s: Session, name: string) => {
  const p = s.players.find((x) => x.name === name)
  if (!p) throw new Error(`no player ${name}`)
  return p.id
}
const names = (s: Session, ids: readonly string[]) => ids.map((x) => byId(s, x).name)
const playing = (s: Session) => s.games.filter((g) => g.status === 'playing')
const onCourt = (s: Session, court: number) => {
  const gs = playing(s).filter((g) => g.court === court)
  expect(gs, `one game on court ${court}`).toHaveLength(1)
  return gs[0]
}
/** Court n's teams as names, team A first. */
const teams = (s: Session, court: number) => {
  const g = onCourt(s, court)
  return [names(s, g.teamA), names(s, g.teamB)]
}
const lineNames = (s: Session) => names(s, s.line)

function expectCode(fn: () => unknown, code: string) {
  let caught: unknown
  try {
    fn()
  } catch (e) {
    caught = e
  }
  expect(caught, `expected StackError ${code}`).toBeInstanceOf(StackError)
  expect((caught as StackError).code).toBe(code)
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    for (const v of Object.values(o as object)) deepFreeze(v)
  }
  return o
}

const winnerSession = (format: Format, courts: number, n: number, opts: { play?: Play; locks?: [string, string][] } = {}) =>
  fillCourts(createSession({ format, courts, names: NAMES.slice(0, n), scoring: 'winner', ...opts }))
const pointsSession = (format: Format, courts: number, n: number, opts: { play?: Play; locks?: [string, string][] } = {}) =>
  fillCourts(createSession({ format, courts, names: NAMES.slice(0, n), ...opts }))

/** Records `side` as the winner of the game on `court`, then refills the courts (as the board does). */
const won = (s: Session, court: number, side: 'A' | 'B') => fillCourts(recordWinner(s, onCourt(s, court).id, side))

/** The same result in a Points session: the winning side 11–5. */
const scored = (s: Session, court: number, side: 'A' | 'B') =>
  fillCourts(recordScore(s, onCourt(s, court).id, side === 'A' ? 11 : 5, side === 'A' ? 5 : 11))

/** A session with every result field taken out, to compare a Winner only session with its Points twin. */
function bare(s: Session) {
  const copy = JSON.parse(JSON.stringify(s)) as Session & Record<string, unknown>
  delete copy.scoring
  for (const g of copy.games as (Game & Record<string, unknown>)[]) {
    delete g.scoreA
    delete g.scoreB
    delete g.winner
  }
  return copy
}

// ---------- the mode ----------

describe('createSession: the scoring mode (T9.3)', () => {
  it('defaults to Points and writes no scoring field', () => {
    const s = createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 4) })
    expect(scoringOf(s)).toBe('points')
    expect(s.scoring).toBeUndefined()
    expect(serialize(s)).not.toContain('"scoring"')
  })

  it("scoring: 'points' is a Points session that writes no scoring field either", () => {
    const s = createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 4), scoring: 'points' })
    expect(scoringOf(s)).toBe('points')
    expect(s.scoring).toBeUndefined()
    expect(serialize(s)).not.toContain('"scoring"')
  })

  it("scoring: 'winner' makes a Winner only session", () => {
    const s = createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 4), scoring: 'winner' })
    expect(scoringOf(s)).toBe('winner')
    expect(s.scoring).toBe('winner')
  })

  it.each<[string, unknown]>([
    ['sets', 'sets'],
    ['Winner (wrong case)', 'Winner'],
    ['empty', ''],
    ['a number', 1],
  ])('refuses an unknown scoring (%s) with bad-scoring', (_label, scoring) => {
    expectCode(() => createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 4), scoring: scoring as 'winner' }), 'bad-scoring')
  })

  it('scoringOf reads an absent field as Points', () => {
    const s: Session = { title: '', play: 'doubles', format: 'fair', courts: 1, players: [], line: [], games: [] }
    expect(scoringOf(s)).toBe('points')
  })

  it('the mode is fixed for the session: every action keeps it', () => {
    let s = winnerSession('fair', 1, 6)
    s = addPlayers(s, ['Gus'])
    s = timeOut(s, id(s, 'Gus'))
    s = backInLine(s, id(s, 'Gus'))
    s = won(s, 1, 'A')
    s = fillCourts(skipGame(s, onCourt(s, 1).id))
    s = removePlayer(s, id(s, 'Gus'))
    expect(scoringOf(s)).toBe('winner')
    expect(s.scoring).toBe('winner')
    const p = pointsSession('fair', 1, 6)
    expect(scoringOf(fillCourts(recordScore(p, onCourt(p, 1).id, 11, 3)))).toBe('points')
  })
})

// ---------- recording a winner ----------

describe('recordWinner (T9.3)', () => {
  it("marks the game scored with winner 'A' and no scores", () => {
    const s0 = winnerSession('fair', 1, 6)
    const g0 = onCourt(s0, 1)
    const s = recordWinner(s0, g0.id, 'A')
    const g = s.games.find((x) => x.id === g0.id)!
    expect(g.status).toBe('scored')
    expect(g.winner).toBe('A')
    expect('scoreA' in g).toBe(false)
    expect('scoreB' in g).toBe(false)
  })

  it("marks the game scored with winner 'B'", () => {
    const s0 = winnerSession('fair', 1, 6)
    const g0 = onCourt(s0, 1)
    const g = recordWinner(s0, g0.id, 'B').games.find((x) => x.id === g0.id)!
    expect([g.status, g.winner]).toEqual(['scored', 'B'])
  })

  it('never changes its input (pure)', () => {
    const s0 = deepFreeze(winnerSession('fair', 1, 6))
    const before = JSON.parse(JSON.stringify(s0))
    recordWinner(s0, onCourt(s0, 1).id, 'A')
    expect(s0).toEqual(before)
  })

  it('then moves the players as after a score (Fair rotation: all four to the back in the order they came on)', () => {
    const s0 = winnerSession('fair', 1, 6)
    expect(teams(s0, 1)).toEqual([
      ['Ana', 'Cy'],
      ['Ben', 'Dee'],
    ])
    const s = recordWinner(s0, onCourt(s0, 1).id, 'B')
    expect(lineNames(s)).toEqual(['Eli', 'Fay', 'Ana', 'Ben', 'Cy', 'Dee'])
    expect(playing(s)).toHaveLength(0)
    for (const n of ['Ana', 'Ben', 'Cy', 'Dee']) expect(byId(s, id(s, n)).status, n).toBe('waiting')
  })

  it('is refused in a Points session with bad-scoring, and nothing changes', () => {
    const s = deepFreeze(pointsSession('fair', 1, 6))
    const before = JSON.parse(JSON.stringify(s))
    expectCode(() => recordWinner(s, onCourt(s, 1).id, 'A'), 'bad-scoring')
    expect(s).toEqual(before)
  })

  it('recordScore is refused in a Winner only session with bad-scoring, and nothing changes', () => {
    const s = deepFreeze(winnerSession('fair', 1, 6))
    const before = JSON.parse(JSON.stringify(s))
    expectCode(() => recordScore(s, onCourt(s, 1).id, 11, 5), 'bad-scoring')
    expect(s).toEqual(before)
    expect(onCourt(s, 1).status).toBe('playing')
  })

  it.each<[string, unknown]>([
    ['C', 'C'],
    ['lowercase a', 'a'],
    ['empty', ''],
    ['null', null],
    ['undefined', undefined],
    ['a number', 1],
  ])('refuses a side other than A or B (%s) with bad-score, and nothing changes', (_label, side) => {
    const s = deepFreeze(winnerSession('fair', 1, 6))
    const before = JSON.parse(JSON.stringify(s))
    expectCode(() => recordWinner(s, onCourt(s, 1).id, side as 'A'), 'bad-score')
    expect(s).toEqual(before)
  })

  it('refuses an unknown game with not-found', () => {
    const s = winnerSession('fair', 1, 6)
    expectCode(() => recordWinner(s, 'g999', 'A'), 'not-found')
  })

  it('refuses a game already scored or skipped with game-over', () => {
    const s0 = winnerSession('fair', 1, 6)
    const g = onCourt(s0, 1).id
    const after = recordWinner(s0, g, 'A')
    expectCode(() => recordWinner(after, g, 'B'), 'game-over')
    const skipped = skipGame(s0, g)
    expectCode(() => recordWinner(skipped, g, 'A'), 'game-over')
  })

  it('a Winner only game can still be skipped (no winner, no score)', () => {
    const s0 = winnerSession('fair', 1, 6)
    const g0 = onCourt(s0, 1)
    const g = skipGame(s0, g0.id).games.find((x) => x.id === g0.id)!
    expect(g.status).toBe('skipped')
    expect(g.winner).toBeUndefined()
    expect(g.scoreA).toBeUndefined()
  })
})

// ---------- the one helper ----------

describe('gameWinner (T9.3)', () => {
  const base = { id: 'g1', court: 1, teamA: ['a', 'b'], teamB: ['c', 'd'] } as Pick<Game, 'id' | 'court' | 'teamA' | 'teamB'>

  it('reads a Winner only game from its winner', () => {
    expect(gameWinner({ ...base, status: 'scored', winner: 'A' })).toBe('A')
    expect(gameWinner({ ...base, status: 'scored', winner: 'B' })).toBe('B')
  })

  it('reads a Points game from its scores', () => {
    expect(gameWinner({ ...base, status: 'scored', scoreA: 11, scoreB: 5 })).toBe('A')
    expect(gameWinner({ ...base, status: 'scored', scoreA: 9, scoreB: 11 })).toBe('B')
    expect(gameWinner({ ...base, status: 'scored', scoreA: 7, scoreB: 5 })).toBe('A')
  })

  it('is null for a game on court, skipped or cancelled', () => {
    expect(gameWinner({ ...base, status: 'playing' })).toBeNull()
    expect(gameWinner({ ...base, status: 'skipped' })).toBeNull()
    expect(gameWinner({ ...base, status: 'cancelled' })).toBeNull()
  })
})

// ---------- each format's next game ----------

describe('Winners stay & split after a winner-only result (T9.3)', () => {
  it("team A won: the losers go to the back, the winners split with the next two (winner 1 + next 1 v winner 2 + next 2)", () => {
    let s = winnerSession('winners-split', 1, 6)
    expect(teams(s, 1)).toEqual([
      ['Ana', 'Cy'],
      ['Ben', 'Dee'],
    ])
    s = won(s, 1, 'A')
    expect(teams(s, 1)).toEqual([
      ['Ana', 'Eli'],
      ['Cy', 'Fay'],
    ])
    expect(lineNames(s)).toEqual(['Ben', 'Dee'])
  })

  it('team B won: B stays and splits, A goes to the back', () => {
    const s = won(winnerSession('winners-split', 1, 6), 1, 'B')
    expect(teams(s, 1)).toEqual([
      ['Ben', 'Eli'],
      ['Dee', 'Fay'],
    ])
    expect(lineNames(s)).toEqual(['Ana', 'Cy'])
  })

  it('the cap: a second win in a row sends all four off, losers first, and the court refills from the line', () => {
    let s = won(winnerSession('winners-split', 1, 6), 1, 'A')
    s = won(s, 1, 'A') // Ana & Eli beat Cy & Fay: Ana has 2 wins in a row
    expect(teams(s, 1)).toEqual([
      ['Ben', 'Cy'],
      ['Dee', 'Fay'],
    ])
    expect(lineNames(s)).toEqual(['Ana', 'Eli'])
  })
})

describe('Winners vs Losers after winner-only results (T9.3): pools from the winner', () => {
  // 10 players, 2 courts: court 1 Ana & Cy v Ben & Dee, court 2 Eli & Gus v Fay & Hal, Ivy and Jo waiting.
  it('court 1 won by A: the new group is the two without a pool and court 1’s winners', () => {
    let s = winnerSession('winners-losers', 2, 10)
    expect(teams(s, 1)).toEqual([
      ['Ana', 'Cy'],
      ['Ben', 'Dee'],
    ])
    expect(teams(s, 2)).toEqual([
      ['Eli', 'Gus'],
      ['Fay', 'Hal'],
    ])
    s = won(s, 1, 'A')
    expect(teams(s, 1)).toEqual([
      ['Ivy', 'Ana'],
      ['Jo', 'Cy'],
    ])
    expect(lineNames(s)).toEqual(['Ben', 'Dee'])
  })

  it('then court 2 won by B: the losers’ pool (Ben, Dee, Eli, Gus) takes court 2', () => {
    let s = won(winnerSession('winners-losers', 2, 10), 1, 'A')
    s = won(s, 2, 'B')
    expect(teams(s, 2)).toEqual([
      ['Ben', 'Eli'],
      ['Dee', 'Gus'],
    ])
    expect(lineNames(s)).toEqual(['Fay', 'Hal'])
  })

  it('or court 2 won by A: the losers’ pool is Ben, Dee, Fay, Hal', () => {
    let s = won(winnerSession('winners-losers', 2, 10), 1, 'A')
    s = won(s, 2, 'A')
    expect(teams(s, 2)).toEqual([
      ['Ben', 'Fay'],
      ['Dee', 'Hal'],
    ])
    expect(lineNames(s)).toEqual(['Eli', 'Gus'])
  })
})

describe('Mexicano after winner-only results (T9.3): ordered by the standings', () => {
  it('one court refills at once, its winners first, while the other plays (T10.6c)', () => {
    const s = winnerSession('mexicano', 2, 8)
    // Ben & Cy beat Ana & Dee; nobody else waits. The line is Ana, Ben, Dee, Cy; the order Ben, Cy, Ana, Dee.
    const next = won(s, 1, 'B')
    expect(teams(next, 1).map((t) => [...t].sort())).toEqual([
      ['Ben', 'Dee'],
      ['Ana', 'Cy'],
    ])
    expect(onCourt(next, 2)).toEqual(onCourt(s, 2))
  })

  it('courts filled together order the winners first (line order among equals), 1 & 4 against 2 & 3 on each', () => {
    let s = winnerSession('mexicano', 2, 8)
    expect(teams(s, 1)).toEqual([
      ['Ana', 'Dee'],
      ['Ben', 'Cy'],
    ])
    expect(teams(s, 2)).toEqual([
      ['Eli', 'Hal'],
      ['Fay', 'Gus'],
    ])
    // Both courts end before they are filled.
    s = recordWinner(s, onCourt(s, 1).id, 'B')
    expect(playing(s)).toHaveLength(1)
    s = won(s, 2, 'A')
    // Winners Ben, Cy, Eli, Hal (1–0); losers Ana, Dee, Fay, Gus (0–1).
    expect(teams(s, 1)).toEqual([
      ['Ben', 'Hal'],
      ['Cy', 'Eli'],
    ])
    expect(teams(s, 2)).toEqual([
      ['Ana', 'Gus'],
      ['Dee', 'Fay'],
    ])
  })
})

// ---------- the same moves as Points, in every format ----------

/** Plays the twins side by side: the same winners, as a score in one and as a winner in the other. */
function playTwins(format: Format, play: Play, n: number, courts: number, steps: number, opts: { skips: boolean; locks?: [string, string][] }) {
  let p = pointsSession(format, courts, n, { play, locks: opts.locks })
  let w = winnerSession(format, courts, n, { play, locks: opts.locks })
  expect(bare(w), 'same start').toEqual(bare(p))
  for (let i = 0; i < steps; i++) {
    const gp = playing(p)[0]
    const gw = playing(w)[0]
    if (!gp || !gw) break
    expect(gw.id, `step ${i}: same game`).toBe(gp.id)
    if (opts.skips && i % 5 === 4) {
      p = fillCourts(skipGame(p, gp.id))
      w = fillCourts(skipGame(w, gw.id))
    } else {
      const side = i % 3 === 1 ? 'B' : 'A'
      p = fillCourts(recordScore(p, gp.id, side === 'A' ? 11 : 5, side === 'A' ? 5 : 11))
      w = fillCourts(recordWinner(w, gw.id, side))
    }
    expect(bare(w), `${format} ${play}, step ${i}`).toEqual(bare(p))
  }
  for (const g of w.games.filter((x) => x.status === 'scored')) {
    expect(g.winner === 'A' || g.winner === 'B', `${g.id} has a winner`).toBe(true)
    expect(g.scoreA, `${g.id} has no score`).toBeUndefined()
    expect(g.scoreB, `${g.id} has no score`).toBeUndefined()
  }
  expect(scoringOf(w)).toBe('winner')
  // Every player has the same wins, losses and games (the order may differ: Points also ranks by point difference).
  const record = (x: Session) => standings(x).map((r) => [r.name, r.wins, r.losses, r.games]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))
  expect(record(w)).toEqual(record(p))
}

describe('a winner-only result moves players exactly as the same result with points (T9.3)', () => {
  it.each<[Format, Play, number, number]>([
    ['fair', 'doubles', 9, 2],
    ['fair', 'singles', 5, 2],
    ['winners-split', 'doubles', 7, 1],
    ['winners-split', 'doubles', 10, 2],
    ['winners-losers', 'doubles', 10, 2],
    ['winners-losers', 'singles', 6, 2],
    ['skill-groups', 'doubles', 9, 2],
    ['round-robin', 'doubles', 6, 1],
    ['round-robin', 'singles', 5, 2],
    ['americano', 'doubles', 9, 2],
  ])('%s %s, %i players on %i court(s), with skips', (format, play, n, courts) => {
    playTwins(format, play, n, courts, 30, { skips: true })
  })

  it('winners-split with a locked pair (a winning pair stays together)', () => {
    playTwins('winners-split', 'doubles', 8, 1, 30, { skips: true, locks: [['Ana', 'Ben']] })
  })

  it('winners-losers with a locked pair', () => {
    playTwins('winners-losers', 'doubles', 10, 2, 30, { skips: true, locks: [['Cy', 'Dee']] })
  })

  it('mexicano doubles, 8 players on 2 courts (nobody else waits, so each four goes straight back on)', () => {
    playTwins('mexicano', 'doubles', 8, 2, 24, { skips: false })
  })

  it('mexicano singles, 4 players on 2 courts', () => {
    playTwins('mexicano', 'singles', 4, 2, 24, { skips: false })
  })
})

// ---------- standings ----------

describe('standings in a Winner only session (T9.3): wins, then win rate; points stay 0', () => {
  /** Singles, hand-built: Ana 2–0, Ben 2–1, Eli 1–0, Cy 0–2, Dee 0–2, Fay only a skipped game. */
  function table(): Session {
    const player = (n: number, name: string) => ({ id: `p${n}`, name, status: 'waiting' as const })
    const g = (n: number, a: string, b: string, winner: 'A' | 'B'): Game => ({ id: `g${n}`, court: 1, teamA: [a], teamB: [b], status: 'scored', winner })
    return {
      title: '',
      play: 'singles',
      format: 'fair',
      courts: 1,
      scoring: 'winner',
      players: [player(1, 'Ana'), player(2, 'Ben'), player(3, 'Cy'), player(4, 'Dee'), player(5, 'Eli'), player(6, 'Fay')],
      line: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'],
      games: [
        g(1, 'p1', 'p2', 'A'), // Ana beats Ben
        g(2, 'p3', 'p1', 'B'), // Ana beats Cy
        g(3, 'p2', 'p4', 'A'), // Ben beats Dee
        g(4, 'p3', 'p2', 'B'), // Ben beats Cy
        g(5, 'p4', 'p5', 'B'), // Eli beats Dee
        { id: 'g6', court: 1, teamA: ['p6'], teamB: ['p5'], status: 'skipped' },
      ],
    }
  }

  it('counts wins, losses and games from the winner', () => {
    const rows = new Map(standings(table()).map((r) => [r.name, r]))
    expect([rows.get('Ana')!.wins, rows.get('Ana')!.losses, rows.get('Ana')!.games]).toEqual([2, 0, 2])
    expect([rows.get('Ben')!.wins, rows.get('Ben')!.losses, rows.get('Ben')!.games]).toEqual([2, 1, 3])
    expect([rows.get('Eli')!.wins, rows.get('Eli')!.losses, rows.get('Eli')!.games]).toEqual([1, 0, 1])
    expect([rows.get('Cy')!.wins, rows.get('Cy')!.losses, rows.get('Cy')!.games]).toEqual([0, 2, 2])
    expect([rows.get('Dee')!.wins, rows.get('Dee')!.losses, rows.get('Dee')!.games]).toEqual([0, 2, 2])
    expect([rows.get('Fay')!.wins, rows.get('Fay')!.losses, rows.get('Fay')!.games]).toEqual([0, 0, 0])
  })

  it('points for and against stay 0', () => {
    for (const r of standings(table())) {
      expect(r.pointsFor, r.name).toBe(0)
      expect(r.pointsAgainst, r.name).toBe(0)
    }
  })

  it('ranks by wins, then win rate; players equal on both share a place', () => {
    const rows = standings(table())
    expect(rows.map((r) => [r.name, r.place])).toEqual([
      ['Ana', 1], // 2 wins, 100%
      ['Ben', 2], // 2 wins, 67%
      ['Eli', 3], // 1 win
      ['Cy', 4], // no wins: Cy, Dee and Fay share 4th, in the order they joined
      ['Dee', 4],
      ['Fay', 4],
    ])
  })

  it('works from games recorded with recordWinner', () => {
    let s = winnerSession('fair', 1, 6)
    s = won(s, 1, 'B') // Ben & Dee beat Ana & Cy
    expect(teams(s, 1)).toEqual([
      ['Eli', 'Ana'],
      ['Fay', 'Ben'],
    ])
    s = won(s, 1, 'A') // Eli & Ana beat Fay & Ben
    expect(standings(s).map((r) => [r.name, r.wins, r.losses, r.place, r.pointsFor, r.pointsAgainst])).toEqual([
      ['Dee', 1, 0, 1, 0, 0],
      ['Eli', 1, 0, 1, 0, 0],
      ['Ana', 1, 1, 3, 0, 0],
      ['Ben', 1, 1, 3, 0, 0],
      ['Cy', 0, 1, 5, 0, 0],
      ['Fay', 0, 1, 5, 0, 0],
    ])
  })
})

// ---------- saving ----------

type SaveData = { version: number; session: Record<string, unknown> & { games: Record<string, unknown>[] } }

/** A Winner only session mid-play: two results and a skip, a game on court. */
function winnerPlayed(): Session {
  let s = winnerSession('fair', 2, 10)
  s = won(s, 1, 'A')
  s = won(s, 2, 'B')
  s = fillCourts(skipGame(s, onCourt(s, 1).id))
  return s
}

function pointsPlayed(): Session {
  let s = pointsSession('fair', 2, 10)
  s = scored(s, 1, 'A')
  s = scored(s, 2, 'B')
  return s
}

const saveOf = (s: Session): SaveData => JSON.parse(serialize(s)) as SaveData
const firstScored = (d: SaveData) => d.session.games.find((g) => g.status === 'scored')!

/** A version 3 save (T8.9–T9.2): Points, with a 7–5 game and one on court. */
function v3Save(): SaveData {
  return {
    version: 3,
    session: {
      title: 'Tuesday Open Play',
      play: 'doubles',
      format: 'fair',
      courts: 1,
      players: [
        { id: 'p1', name: 'Ana', status: 'playing' },
        { id: 'p2', name: 'Ben', status: 'playing' },
        { id: 'p3', name: 'Cy', status: 'waiting' },
        { id: 'p4', name: 'Dee', status: 'waiting' },
        { id: 'p5', name: 'Eli', status: 'playing' },
        { id: 'p6', name: 'Fay', status: 'playing' },
      ],
      line: ['p3', 'p4'],
      games: [
        { id: 'g1', court: 1, teamA: ['p1', 'p3'], teamB: ['p2', 'p4'], status: 'scored', scoreA: 11, scoreB: 5 },
        { id: 'g2', court: 1, teamA: ['p5', 'p1'], teamB: ['p6', 'p2'], status: 'playing' },
      ],
    },
  }
}

describe('serialize (T9.3): version 4 (6 since T10.2)', () => {
  it('writes the current version for a Points session, with no scoring field', () => {
    const d = saveOf(pointsPlayed())
    expect(d.version).toBe(6)
    expect('scoring' in d.session).toBe(false)
    for (const g of d.session.games) expect('winner' in g, String(g.id)).toBe(false)
  })

  it("writes the current version for a Winner only session, with scoring 'winner' and each scored game's winner", () => {
    const d = saveOf(winnerPlayed())
    expect(d.version).toBe(6)
    expect(d.session.scoring).toBe('winner')
    const scoredGames = d.session.games.filter((g) => g.status === 'scored')
    expect(scoredGames.map((g) => g.winner)).toEqual(['A', 'B'])
    for (const g of scoredGames) {
      expect('scoreA' in g).toBe(false)
      expect('scoreB' in g).toBe(false)
    }
  })
})

describe('deserialize version 4 (T9.3): round trips', () => {
  it('a Winner only session comes back equal, still Winner only, and plays on', () => {
    const s = winnerPlayed()
    const back = deserialize(serialize(s))
    expect(back).toEqual(s)
    expect(scoringOf(back!)).toBe('winner')
    const next = won(back!, 2, 'A')
    expect(next.games.filter((g) => g.status === 'scored').map((g) => g.winner)).toEqual(['A', 'B', 'A'])
    expectCode(() => recordScore(back!, onCourt(back!, 2).id, 11, 3), 'bad-scoring')
  })

  it('a Points session comes back equal, still Points', () => {
    const s = pointsPlayed()
    const back = deserialize(serialize(s))
    expect(back).toEqual(s)
    expect(scoringOf(back!)).toBe('points')
    expect(back!.scoring).toBeUndefined()
  })

  it("loads a version 4 save with scoring: 'points' as a Points session", () => {
    const d = saveOf(pointsPlayed())
    d.session.scoring = 'points'
    const back = deserialize(JSON.stringify(d))
    expect(back).not.toBeNull()
    expect(scoringOf(back!)).toBe('points')
    expect(back!.games).toEqual(pointsPlayed().games)
  })

  it('a winner session loaded and saved again is byte-for-byte the same save', () => {
    const json = serialize(winnerPlayed())
    expect(serialize(deserialize(json)!)).toBe(json)
  })
})

describe('deserialize version 4 (T9.3): refuses what the engine could never make', () => {
  it('an unknown scoring', () => {
    for (const scoring of ['sets', 'Winner', '', 1, null]) {
      const d = saveOf(winnerPlayed())
      d.session.scoring = scoring
      expect(deserialize(JSON.stringify(d)), String(scoring)).toBeNull()
    }
  })

  it('a Winner only scored game with scores (as well as or instead of a winner)', () => {
    const withBoth = saveOf(winnerPlayed())
    Object.assign(firstScored(withBoth), { scoreA: 11, scoreB: 5 })
    expect(deserialize(JSON.stringify(withBoth))).toBeNull()

    const scoresOnly = saveOf(winnerPlayed())
    const g = firstScored(scoresOnly)
    delete g.winner
    Object.assign(g, { scoreA: 11, scoreB: 5 })
    expect(deserialize(JSON.stringify(scoresOnly))).toBeNull()
  })

  it('a Winner only scored game with no winner, or a winner other than A or B', () => {
    const none = saveOf(winnerPlayed())
    delete firstScored(none).winner
    expect(deserialize(JSON.stringify(none))).toBeNull()
    for (const winner of ['C', 'a', '', 1, null]) {
      const d = saveOf(winnerPlayed())
      firstScored(d).winner = winner
      expect(deserialize(JSON.stringify(d)), String(winner)).toBeNull()
    }
  })

  it('a Winner only game on court or skipped that holds a winner', () => {
    const onCourtWithWinner = saveOf(winnerPlayed())
    onCourtWithWinner.session.games.find((g) => g.status === 'playing')!.winner = 'A'
    expect(deserialize(JSON.stringify(onCourtWithWinner))).toBeNull()
    const skippedWithWinner = saveOf(winnerPlayed())
    skippedWithWinner.session.games.find((g) => g.status === 'skipped')!.winner = 'B'
    expect(deserialize(JSON.stringify(skippedWithWinner))).toBeNull()
  })

  it('a Points scored game with a winner, or without its scores', () => {
    const withWinner = saveOf(pointsPlayed())
    firstScored(withWinner).winner = 'A'
    expect(deserialize(JSON.stringify(withWinner))).toBeNull()

    const noScores = saveOf(pointsPlayed())
    const g = firstScored(noScores)
    delete g.scoreA
    delete g.scoreB
    g.winner = 'A'
    expect(deserialize(JSON.stringify(noScores))).toBeNull()
  })

  it('an unknown version (7; 6 is current since T10.2)', () => {
    const d = saveOf(winnerPlayed())
    d.version = 7
    expect(deserialize(JSON.stringify(d))).toBeNull()
  })
})

describe('older saves load as Points (T9.3)', () => {
  it('a version 3 save loads unchanged, as Points, and takes scores', () => {
    const s = deserialize(JSON.stringify(v3Save()))
    expect(s).not.toBeNull()
    expect(s).toEqual(v3Save().session)
    expect(scoringOf(s!)).toBe('points')
    expect(s!.scoring).toBeUndefined()
    const next = recordScore(s!, 'g2', 11, 4)
    expect(next.games.find((g) => g.id === 'g2')).toMatchObject({ status: 'scored', scoreA: 11, scoreB: 4 })
    expectCode(() => recordWinner(s!, 'g2', 'A'), 'bad-scoring')
  })

  it('a version 3 save resaves as the current version (6 since T10.2) with no scoring field', () => {
    const d = saveOf(deserialize(JSON.stringify(v3Save()))!)
    expect(d.version).toBe(6)
    expect('scoring' in d.session).toBe(false)
  })

  it('a version 3 save whose game holds a winner is refused (version 3 has no winner-only games)', () => {
    const d = v3Save()
    const g = d.session.games[0]
    delete g.scoreA
    delete g.scoreB
    g.winner = 'A'
    expect(deserialize(JSON.stringify(d))).toBeNull()
  })

  it('a version 2 save loads as Points', () => {
    const v2 = {
      version: 2,
      session: {
        title: '',
        play: 'doubles',
        teams: 'open',
        format: 'fair',
        courts: 1,
        players: [
          { id: 'p1', name: 'Ana', status: 'playing' },
          { id: 'p2', name: 'Ben', status: 'playing' },
          { id: 'p3', name: 'Cy', status: 'playing', level: 3 },
          { id: 'p4', name: 'Dee', status: 'playing' },
          { id: 'p5', name: 'Eli', status: 'waiting' },
        ],
        line: ['p5'],
        games: [{ id: 'g1', court: 1, teamA: ['p1', 'p3'], teamB: ['p2', 'p4'], status: 'playing' }],
      },
    }
    const s = deserialize(JSON.stringify(v2))
    expect(s).not.toBeNull()
    expect(scoringOf(s!)).toBe('points')
    expect(s!.scoring).toBeUndefined()
  })

  it('a version 1 save loads as Points', () => {
    const v1 = {
      version: 1,
      session: {
        format: 'fair',
        courts: 1,
        players: [
          { id: 'p1', name: 'Ana', status: 'waiting' },
          { id: 'p2', name: 'Ben', status: 'waiting' },
          { id: 'p3', name: 'Cy', status: 'waiting' },
          { id: 'p4', name: 'Dee', status: 'waiting' },
        ],
        line: ['p1', 'p2', 'p3', 'p4'],
        games: [],
      },
    }
    const s = deserialize(JSON.stringify(v1))
    expect(s).not.toBeNull()
    expect(scoringOf(s!)).toBe('points')
    expect(s!.scoring).toBeUndefined()
  })
})
