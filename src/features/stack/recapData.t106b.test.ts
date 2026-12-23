// T10.6b Session recap: what it's worked out from (TASKS.md Milestone 10, T10.6b; SPEC §4 "Standings", "Players").
// Do: "the top three as a podium of paddles; Highlights (longest win streak, best pair, closest game, each worked out
// from the games and left out when there isn't one) … Ties on the podium share a place, as in the standings. A Winner
// only session has no closest game." Acceptance: "each highlight and its ties, no scored games, 2 players, podium ties,
// removed players, Winner only, singles".
//
// Plan names, in `recapData.ts` (pure): `podium(session)`: the standings' rows with a game and place 1–3;
// `playedGames(session)`: `{ id, number, court, winners, losers, score }`, names as lists, winner's points first, in the
// order the games went on; `highlights(session)`: `{ streak: { wins, names }, pair: { wins, losses, pairs }, closest }`,
// each null when there is none. The order of tied names isn't set, so it isn't checked.
import { describe, expect, it } from 'vitest'
import { createSession, fillCourts, recordScore, standings } from './engine'
import { highlights, playedGames, podium } from './recapData'
import type { Game, Session, Team } from './types'

// ---------- helpers ----------

/** A result: the points (team A's first), the winner of a Winner only game, or how a game without one ended. */
type Result = [number, number] | 'A' | 'B' | 'skipped' | 'cancelled' | 'playing'
type Row = [teamA: string[], teamB: string[], result: Result, court?: number]

const ALL = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu']

/** An ended session with exactly these games, in the order they went on court. */
function sessionOf(rows: Row[], over: Partial<Session> & { names?: string[]; removed?: string[] } = {}): Session {
  const { names = ALL, removed = [], ...more } = over
  const id = (name: string) => `p${names.indexOf(name) + 1}`
  const players = names.map((name) => ({ id: id(name), name, status: removed.includes(name) ? ('removed' as const) : ('waiting' as const) }))
  const games = rows.map(([a, b, result, court = 1], i): Game => {
    const game = { id: `g${i + 1}`, court, teamA: a.map(id) as Team, teamB: b.map(id) as Team }
    if (result === 'A' || result === 'B') return { ...game, status: 'scored', winner: result }
    if (typeof result === 'string') return { ...game, status: result }
    return { ...game, status: 'scored', scoreA: result[0], scoreB: result[1] }
  })
  return {
    title: 'Friday night',
    play: rows.some(([a]) => a.length === 2) ? 'doubles' : 'singles',
    format: 'fair',
    courts: 2,
    players,
    line: players.filter((p) => p.status === 'waiting').map((p) => p.id),
    games,
    ...more,
  }
}

const W: Result = [11, 5]
const L: Result = [5, 11]
const winnerOnly = { scoring: 'winner' as const }

const places = (s: Session) => podium(s).map((r) => `${r.place} ${r.name} ${r.wins}–${r.losses}`)
/** The streak and the pairs with their names in a fixed order. */
const streak = (s: Session) => {
  const x = highlights(s).streak
  return x && { wins: x.wins, names: [...x.names].sort() }
}
const pair = (s: Session) => {
  const x = highlights(s).pair
  return x && { wins: x.wins, losses: x.losses, pairs: x.pairs.map((p) => [...p].sort().join(' & ')).sort() }
}

// ---------- the podium ----------

describe('podium (T10.6b)', () => {
  it('is the standings’ first three places, in order', () => {
    // Singles: Ana wins 3, Ben 2, Cy 1, Dee none.
    const s = sessionOf([
      [['Ana'], ['Ben'], W],
      [['Ana'], ['Cy'], W],
      [['Ana'], ['Dee'], W],
      [['Ben'], ['Cy'], W],
      [['Ben'], ['Dee'], W],
      [['Cy'], ['Dee'], W],
    ])
    expect(places(s)).toEqual(['1 Ana 3–0', '2 Ben 2–1', '3 Cy 1–2'])
    expect(podium(s)).toEqual(standings(s).slice(0, 3))
  })

  it('players who tie share a place, so it can hold more than three', () => {
    // One doubles game: two winners and two losers.
    expect(places(sessionOf([[['Ana', 'Ben'], ['Cy', 'Dee'], 'A']], winnerOnly))).toEqual(['1 Ana 1–0', '1 Ben 1–0', '3 Cy 0–1', '3 Dee 0–1'])
  })

  it('a tie for second leaves nobody in third', () => {
    const s = sessionOf([
      [['Ana'], ['Ben'], W],
      [['Ana'], ['Cy'], W],
      [['Ben'], ['Dee'], W],
      [['Cy'], ['Eli'], W],
    ])
    expect(places(s)).toEqual(['1 Ana 2–0', '2 Ben 1–1', '2 Cy 1–1'])
  })

  it('a player with no game isn’t on it, even level with one in third', () => {
    // Winner only: 0–1 and 0–0 are equal in the standings, so Eli to Lu are "third" there too.
    const s = sessionOf([[['Ana', 'Ben'], ['Cy', 'Dee'], 'A'], [['Eli', 'Fay'], ['Gus', 'Hal'], 'skipped']], winnerOnly)
    expect(standings(s).find((r) => r.name === 'Eli')!.place).toBe(3)
    expect(podium(s).map((r) => r.name)).toEqual(['Ana', 'Ben', 'Cy', 'Dee'])
  })

  it('2 players: first and second only', () => {
    expect(places(sessionOf([[['Ana'], ['Ben'], W], [['Ben'], ['Ana'], W], [['Ana'], ['Ben'], W]], { names: ['Ana', 'Ben'] }))).toEqual(['1 Ana 2–1', '2 Ben 1–2'])
  })

  it('a removed player isn’t on it, and the places close up', () => {
    const s = sessionOf([[['Ana'], ['Ben'], W], [['Ana'], ['Cy'], W], [['Ben'], ['Cy'], W]], { names: ['Ana', 'Ben', 'Cy'], removed: ['Ana'] })
    expect(places(s)).toEqual(['1 Ben 1–1', '2 Cy 0–2'])
  })

  it('is empty with no scored games', () => {
    expect(podium(sessionOf([]))).toEqual([])
    expect(podium(sessionOf([[['Ana', 'Ben'], ['Cy', 'Dee'], 'skipped'], [['Ana', 'Cy'], ['Ben', 'Dee'], 'playing']]))).toEqual([])
  })
})

// ---------- the games ----------

describe('playedGames (T10.6b)', () => {
  it('each game: its number, court, winners and losers by name, and the winner’s points first', () => {
    const s = sessionOf([
      [['Ana', 'Ben'], ['Cy', 'Dee'], [11, 7], 1],
      [['Eli', 'Fay'], ['Gus', 'Hal'], [9, 11], 2],
    ])
    expect(playedGames(s)).toEqual([
      { id: 'g1', number: 1, court: 1, winners: ['Ana', 'Ben'], losers: ['Cy', 'Dee'], score: [11, 7] },
      { id: 'g2', number: 2, court: 2, winners: ['Gus', 'Hal'], losers: ['Eli', 'Fay'], score: [11, 9] },
    ])
  })

  it('are in the order they went on court, not the order they finished', () => {
    let s = fillCourts(createSession({ format: 'fair', play: 'singles', courts: 2, names: ['Ana', 'Ben', 'Cy', 'Dee'] }))
    const [first, second] = s.games
    s = recordScore(s, second.id, 11, 3)
    s = recordScore(s, first.id, 11, 8)
    expect(playedGames(s).map((g) => g.id)).toEqual([first.id, second.id])
  })

  it('leaves out games with no winner: no score, cancelled, or still on court at the end', () => {
    const s = sessionOf([
      [['Ana', 'Ben'], ['Cy', 'Dee'], 'skipped'],
      [['Eli', 'Fay'], ['Gus', 'Hal'], W],
      [['Ana', 'Cy'], ['Ben', 'Dee'], 'cancelled'],
      [['Ana', 'Dee'], ['Ben', 'Cy'], 'playing'],
    ])
    expect(playedGames(s).map((g) => g.id)).toEqual(['g2'])
  })

  it('Winner only: the winners, with no score', () => {
    const s = sessionOf([[['Ana', 'Ben'], ['Cy', 'Dee'], 'B', 2]], winnerOnly)
    expect(playedGames(s)).toEqual([{ id: 'g1', number: 1, court: 2, winners: ['Cy', 'Dee'], losers: ['Ana', 'Ben'], score: null }])
  })

  it('singles: one name a side', () => {
    expect(playedGames(sessionOf([[['Ana'], ['Ben'], L]]))[0]).toMatchObject({ winners: ['Ben'], losers: ['Ana'], score: [11, 5] })
  })

  it('keeps a removed player’s games, by name', () => {
    const s = sessionOf([[['Ana', 'Ben'], ['Cy', 'Dee'], W]], { removed: ['Ana', 'Dee'] })
    expect(playedGames(s)[0]).toMatchObject({ winners: ['Ana', 'Ben'], losers: ['Cy', 'Dee'] })
  })

  it('is empty with no games', () => {
    expect(playedGames(sessionOf([]))).toEqual([])
  })
})

// ---------- highlight: the longest win streak ----------

describe('highlights: the longest win streak (T10.6b)', () => {
  it('is the longest run of wins in a row, even one that ended', () => {
    // Ana: won 3, lost 1. Ben: won 2 at the end.
    const s = sessionOf([
      [['Ana'], ['Cy'], W],
      [['Ana'], ['Dee'], W],
      [['Ana'], ['Eli'], W],
      [['Ben'], ['Ana'], W],
      [['Ben'], ['Fay'], W],
    ])
    expect(streak(s)).toEqual({ wins: 3, names: ['Ana'] })
  })

  it('isn’t the total: a loss in between starts again', () => {
    // Ana won 4 of 5, never more than 2 in a row; Ben won 3 in a row.
    const s = sessionOf([
      [['Ana'], ['Cy'], W],
      [['Ana'], ['Dee'], W],
      [['Eli'], ['Ana'], W],
      [['Ana'], ['Cy'], W],
      [['Ana'], ['Dee'], W],
      [['Ben'], ['Fay'], W],
      [['Ben'], ['Gus'], W],
      [['Ben'], ['Hal'], W],
    ])
    expect(streak(s)).toEqual({ wins: 3, names: ['Ben'] })
  })

  it('a game with no score, or one cancelled, neither counts nor breaks it', () => {
    const s = sessionOf([
      [['Ana'], ['Ben'], W],
      [['Ana'], ['Cy'], 'skipped'],
      [['Ana'], ['Dee'], 'cancelled'],
      [['Ana'], ['Eli'], W],
      [['Ana'], ['Fay'], 'playing'],
    ])
    expect(streak(s)).toEqual({ wins: 2, names: ['Ana'] })
  })

  it('everyone who had it is named, each once', () => {
    // Doubles: Ana and Ben win twice together, Cy and Dee once each with others; Eli has two runs of 2.
    const s = sessionOf([
      [['Ana', 'Ben'], ['Cy', 'Dee'], W],
      [['Ana', 'Ben'], ['Fay', 'Gus'], W],
      [['Eli', 'Cy'], ['Hal', 'Ida'], W],
      [['Eli', 'Dee'], ['Jo', 'Kit'], W],
      [['Lu', 'Fay'], ['Eli', 'Gus'], W],
      [['Eli', 'Hal'], ['Cy', 'Ida'], W],
      [['Eli', 'Jo'], ['Dee', 'Kit'], W],
    ])
    expect(streak(s)).toEqual({ wins: 2, names: ['Ana', 'Ben', 'Eli'] })
  })

  it('one win isn’t a streak', () => {
    expect(highlights(sessionOf([[['Ana'], ['Ben'], W], [['Cy'], ['Dee'], W]])).streak).toBeNull()
  })

  it('a removed player’s doesn’t count: the next longest does', () => {
    const rows: Row[] = [
      [['Ana'], ['Cy'], W],
      [['Ana'], ['Dee'], W],
      [['Ana'], ['Eli'], W],
      [['Ben'], ['Fay'], W],
      [['Ben'], ['Gus'], W],
    ]
    expect(streak(sessionOf(rows))).toEqual({ wins: 3, names: ['Ana'] })
    expect(streak(sessionOf(rows, { removed: ['Ana'] }))).toEqual({ wins: 2, names: ['Ben'] })
  })

  it('Winner only has it too', () => {
    expect(streak(sessionOf([[['Ana'], ['Ben'], 'A'], [['Cy'], ['Ana'], 'B']], winnerOnly))).toEqual({ wins: 2, names: ['Ana'] })
  })
})

// ---------- highlight: the best pair ----------

describe('highlights: the best pair (T10.6b)', () => {
  it('is the partners with the most wins together, whichever way round and on either team', () => {
    const s = sessionOf([
      [['Ana', 'Ben'], ['Cy', 'Dee'], W],
      [['Eli', 'Fay'], ['Ben', 'Ana'], L],
      [['Gus', 'Hal'], ['Ana', 'Ben'], L],
      [['Cy', 'Dee'], ['Eli', 'Fay'], W],
      [['Cy', 'Dee'], ['Gus', 'Hal'], W],
    ])
    expect(pair(s)).toEqual({ wins: 3, losses: 0, pairs: ['Ana & Ben'] })
  })

  it('more wins come before fewer losses', () => {
    // Ana & Ben 3–1, Cy & Dee 2–0.
    const s = sessionOf([
      [['Ana', 'Ben'], ['Eli', 'Fay'], W],
      [['Ana', 'Ben'], ['Gus', 'Hal'], W],
      [['Ana', 'Ben'], ['Ida', 'Jo'], W],
      [['Kit', 'Lu'], ['Ana', 'Ben'], W],
      [['Cy', 'Dee'], ['Eli', 'Gus'], W],
      [['Cy', 'Dee'], ['Fay', 'Hal'], W],
    ])
    expect(pair(s)).toEqual({ wins: 3, losses: 1, pairs: ['Ana & Ben'] })
  })

  it('the same wins: the fewest losses', () => {
    // Ana & Ben 2–1, Cy & Dee 2–0.
    const s = sessionOf([
      [['Ana', 'Ben'], ['Eli', 'Fay'], W],
      [['Ana', 'Ben'], ['Gus', 'Hal'], W],
      [['Kit', 'Lu'], ['Ana', 'Ben'], W],
      [['Cy', 'Dee'], ['Eli', 'Gus'], W],
      [['Cy', 'Dee'], ['Fay', 'Hal'], W],
    ])
    expect(pair(s)).toEqual({ wins: 2, losses: 0, pairs: ['Cy & Dee'] })
  })

  it('pairs with the same wins and losses are all named', () => {
    const s = sessionOf([
      [['Ana', 'Ben'], ['Eli', 'Fay'], W],
      [['Cy', 'Dee'], ['Gus', 'Hal'], W],
      [['Ana', 'Ben'], ['Eli', 'Gus'], W],
      [['Cy', 'Dee'], ['Fay', 'Hal'], W],
    ])
    expect(pair(s)).toEqual({ wins: 2, losses: 0, pairs: ['Ana & Ben', 'Cy & Dee'] })
  })

  it('a pair that lost as many as it won isn’t it, even with the most wins', () => {
    // Ana & Ben 3–3, Cy & Dee 2–1.
    const s = sessionOf([
      ...([W, W, W, L, L, L] as Result[]).map((r, i): Row => [['Ana', 'Ben'], [['Eli', 'Fay'], ['Gus', 'Hal'], ['Ida', 'Jo'], ['Eli', 'Gus'], ['Fay', 'Hal'], ['Kit', 'Lu']][i], r]),
      [['Cy', 'Dee'], ['Eli', 'Hal'], W],
      [['Cy', 'Dee'], ['Fay', 'Gus'], W],
      [['Cy', 'Dee'], ['Ida', 'Kit'], L],
    ])
    expect(pair(s)).toEqual({ wins: 2, losses: 1, pairs: ['Cy & Dee'] })
  })

  it('one win together isn’t enough: it takes 2 games', () => {
    expect(highlights(sessionOf([[['Ana', 'Ben'], ['Cy', 'Dee'], W], [['Ana', 'Cy'], ['Ben', 'Dee'], W]])).pair).toBeNull()
  })

  it('a game with no score isn’t a game together', () => {
    expect(highlights(sessionOf([[['Ana', 'Ben'], ['Cy', 'Dee'], W], [['Ana', 'Ben'], ['Eli', 'Fay'], 'skipped']])).pair).toBeNull()
  })

  it('a pair with a removed player isn’t it: the next best is', () => {
    const rows: Row[] = [
      [['Ana', 'Ben'], ['Eli', 'Fay'], W],
      [['Ana', 'Ben'], ['Gus', 'Hal'], W],
      [['Ana', 'Ben'], ['Ida', 'Jo'], W],
      [['Cy', 'Dee'], ['Eli', 'Gus'], W],
      [['Cy', 'Dee'], ['Fay', 'Hal'], W],
    ]
    expect(pair(sessionOf(rows, { removed: ['Ben'] }))).toEqual({ wins: 2, losses: 0, pairs: ['Cy & Dee'] })
  })

  it('singles never has one', () => {
    expect(highlights(sessionOf([[['Ana'], ['Ben'], W], [['Ana'], ['Cy'], W], [['Ana'], ['Dee'], W]])).pair).toBeNull()
  })

  it('Winner only has it too', () => {
    const s = sessionOf([[['Ana', 'Ben'], ['Cy', 'Dee'], 'A'], [['Eli', 'Fay'], ['Ana', 'Ben'], 'B']], winnerOnly)
    expect(pair(s)).toEqual({ wins: 2, losses: 0, pairs: ['Ana & Ben'] })
  })

  it('someone who left and a newcomer with the same name are two players', () => {
    // The first Ana left after two wins with Ben; another Ana came and won once with him.
    const s = sessionOf([
      [['Ana', 'Ben'], ['Cy', 'Dee'], W],
      [['Ana', 'Ben'], ['Eli', 'Fay'], W],
      [['Lu', 'Ben'], ['Gus', 'Hal'], W],
    ], { removed: ['Ana'] })
    s.players.find((p) => p.name === 'Lu')!.name = 'Ana'
    expect(highlights(s).pair).toBeNull()
    expect(streak(s)).toEqual({ wins: 3, names: ['Ben'] })
  })
})

// ---------- highlight: the closest game ----------

describe('highlights: the closest game (T10.6b)', () => {
  const closest = (...scores: Result[]) => highlights(sessionOf(scores.map((r, i): Row => [[ALL[i]], [ALL[i + 1]], r]))).closest

  it('is the smallest margin, with everything the games list has', () => {
    const s = sessionOf([
      [['Ana', 'Ben'], ['Cy', 'Dee'], [11, 4], 1],
      [['Eli', 'Fay'], ['Gus', 'Hal'], [9, 11], 2],
      [['Ana', 'Cy'], ['Ben', 'Dee'], [11, 8], 1],
    ])
    expect(highlights(s).closest).toEqual({ id: 'g2', number: 2, court: 2, winners: ['Gus', 'Hal'], losers: ['Eli', 'Fay'], score: [11, 9] })
    expect(highlights(s).closest).toEqual(playedGames(s)[1])
  })

  it('a smaller margin comes before a higher score', () => {
    expect(closest([15, 13], [11, 10], [21, 19])).toMatchObject({ id: 'g2', score: [11, 10] })
  })

  it('the same margin: the highest score', () => {
    expect(closest([11, 9], [13, 15], [12, 10])).toMatchObject({ id: 'g2', score: [15, 13] })
  })

  it('the same score too: the latest', () => {
    expect(closest([11, 9], [9, 11], [11, 3])).toMatchObject({ id: 'g2' })
  })

  it('Winner only has none', () => {
    expect(highlights(sessionOf([[['Ana'], ['Ben'], 'A'], [['Ana'], ['Cy'], 'A']], winnerOnly)).closest).toBeNull()
  })

  it('a removed player’s game still counts', () => {
    const s = sessionOf([[['Ana'], ['Ben'], [11, 10]], [['Cy'], ['Dee'], [11, 2]]], { removed: ['Ana'] })
    expect(highlights(s).closest).toMatchObject({ id: 'g1', winners: ['Ana'] })
  })
})

describe('highlights: nothing to show, and nothing changed (T10.6b)', () => {
  it('no scored games: none of the three', () => {
    expect(highlights(sessionOf([]))).toEqual({ streak: null, pair: null, closest: null })
    expect(highlights(sessionOf([[['Ana', 'Ben'], ['Cy', 'Dee'], 'skipped']]))).toEqual({ streak: null, pair: null, closest: null })
  })

  it('the session is left as it was', () => {
    const s = sessionOf([[['Ana', 'Ben'], ['Cy', 'Dee'], L], [['Ben', 'Ana'], ['Eli', 'Fay'], W]])
    const before = structuredClone(s)
    podium(s)
    playedGames(s)
    highlights(s)
    expect(s).toEqual(before)
  })
})
