// T12.3 More about each player: what the stats are worked out from (TASKS.md Milestone 12, the user's calls, 2026-12-30;
// SPEC §4 "Session recap"). My choices: "averages are per scored game, to one decimal, and left out in Winner only. Best
// partner follows the recap's Best pair rule (the most wins together, then the fewest losses; from 2 games together and
// more wins than losses), doubles only … The streak shows from 2 wins in a row, as in Highlights … Players who were
// removed aren't named as partners." Acceptance: "each stat with none, one and several games, ties, singles, Winner only,
// a skipped and a cancelled game, a removed partner, a player replaced mid-game".
//
// Plan name, in `recapData.ts` (pure): `playerStats(session, playerId)`: `{ average: { scored, givenUp } | null, partner:
// { wins, losses, names } | null, streak: number | null }`; averages rounded to one decimal, halves up; `names` has
// everyone tied, uncut. The order of tied names isn't set, so it isn't checked. How they read is in
// live/MyStats.t123.test.tsx; the two pages are in Recap.t123.test.tsx and live/PlayerView.t123.test.tsx.
import { describe, expect, it } from 'vitest'
import { createSession, fillCourts, recordScore, replacePlayer } from './engine'
import * as recapData from './recapData'
import { highlights } from './recapData'
import type { Game, Session, Team } from './types'

// ---------- helpers ----------

/** A result: the points (team A's first), the winner of a Winner only game, or how a game without one ended. */
type Result = [number, number] | 'A' | 'B' | 'skipped' | 'cancelled' | 'playing'
/** `replaced`: who left the game mid-play; the teams are the ones that finished it. */
type Row = [teamA: string[], teamB: string[], result: Result, replaced?: string[]]

const ALL = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu']
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id

/** A session with exactly these games, in the order they went on court. */
function sessionOf(rows: Row[], over: Partial<Session> & { removed?: string[]; onBreak?: string[] } = {}): Session {
  const { removed = [], onBreak = [], ...more } = over
  const id = (name: string) => `p${ALL.indexOf(name) + 1}`
  const players = ALL.map((name) => ({
    id: id(name),
    name,
    status: removed.includes(name) ? ('removed' as const) : onBreak.includes(name) ? ('out' as const) : ('waiting' as const),
  }))
  const games = rows.map(([a, b, result, replaced], i): Game => {
    const game = { id: `g${i + 1}`, court: 1, teamA: a.map(id) as Team, teamB: b.map(id) as Team, ...(replaced ? { replaced: replaced.map(id) } : {}) }
    if (result === 'A' || result === 'B') return { ...game, status: 'scored', winner: result }
    if (typeof result === 'string') return { ...game, status: result }
    return { ...game, status: 'scored', scoreA: result[0], scoreB: result[1] }
  })
  return {
    title: 'Friday night',
    play: rows.some(([a]) => a.length === 2) ? 'doubles' : 'singles',
    format: 'fair',
    courts: 1,
    players,
    line: players.filter((p) => p.status === 'waiting').map((p) => p.id),
    games,
    ...more,
  }
}

const W: Result = [11, 5]
const L: Result = [5, 11]
const winnerOnly = { scoring: 'winner' as const }
const NOTHING = { average: null, partner: null, streak: null }

/** Read lazily so a missing function fails the test that uses it, not the whole file. Tied names in a fixed order. */
function stats(s: Session, name: string) {
  const x = recapData.playerStats(s, idOf(s, name))
  return { ...x, partner: x.partner && { ...x.partner, names: [...x.partner.names].sort() } }
}
const average = (s: Session, name = 'Ana') => stats(s, name).average
const partner = (s: Session, name = 'Ana') => stats(s, name).partner
const streak = (s: Session, name = 'Ana') => stats(s, name).streak

/** Ana's singles games, her points first. */
const singles = (...results: Result[]) => sessionOf(results.map((r): Row => [['Ana'], ['Ben'], r]))
/** Ana's games beside `mate`, against Kit and Lu, her side's points first. */
const beside = (mate: string, ...results: Result[]): Row[] => results.map((r) => [['Ana', mate], ['Kit', 'Lu'], r])

// ---------- nothing to say ----------

describe('playerStats: none of the three (T12.3)', () => {
  it('no games at all', () => {
    expect(stats(sessionOf([]), 'Ana')).toEqual(NOTHING)
  })

  it('only games with no winner: skipped, cancelled, or still on court', () => {
    const s = sessionOf([[['Ana', 'Ben'], ['Cy', 'Dee'], 'skipped'], [['Ana', 'Ben'], ['Eli', 'Fay'], 'cancelled'], [['Ana', 'Ben'], ['Gus', 'Hal'], 'playing']])
    expect(stats(s, 'Ana')).toEqual(NOTHING)
  })

  it('a player who only watched while others played', () => {
    const s = sessionOf(beside('Ben', W, W))
    expect(stats(s, 'Cy')).toEqual(NOTHING)
    expect(stats(s, 'Ana')).not.toEqual(NOTHING)
  })
})

// ---------- average points ----------

describe('playerStats: average points (T12.3)', () => {
  it('one game: its own score, their points first, on either team', () => {
    const s = sessionOf([[['Ana', 'Ben'], ['Cy', 'Dee'], [11, 7]]])
    for (const name of ['Ana', 'Ben']) expect(average(s, name), name).toEqual({ scored: 11, givenUp: 7 })
    for (const name of ['Cy', 'Dee']) expect(average(s, name), name).toEqual({ scored: 7, givenUp: 11 })
  })

  it('several games, won and lost, on both teams: per game, to one decimal', () => {
    // Ana: 11–5, 7–11 and 11–9: 29 and 25 over 3 games, 9.67 and 8.33.
    const s = sessionOf([[['Ana'], ['Ben'], [11, 5]], [['Cy'], ['Ana'], [11, 7]], [['Ana'], ['Dee'], [11, 9]]])
    expect(average(s)).toEqual({ scored: 9.7, givenUp: 8.3 })
  })

  it('a half goes up: 10.25 is 10.3 and 7.75 is 7.8', () => {
    expect(average(singles([11, 7], [11, 8], [8, 11], [11, 5]))).toEqual({ scored: 10.3, givenUp: 7.8 })
  })

  it('a half goes up over 20 games too: 8.35 is 8.4 and 10.45 is 10.5', () => {
    // `toFixed(1)` alone gives 8.3 and 10.4: neither half is exact in binary.
    const lost = [8, 8, 8, 8, 8, 8, 8, 7, 7, 7, 7, 7, 7, 7, 7].map((n): Result => [n, 11])
    const won = [9, 9, 9, 9, 8].map((n): Result => [11, n])
    expect(average(singles(...lost, ...won))).toEqual({ scored: 8.4, givenUp: 10.5 })
  })

  it('is per scored game: one skipped, cancelled or still on court isn’t counted', () => {
    expect(average(singles([11, 7], 'skipped', [11, 8], 'cancelled', 'playing'))).toEqual({ scored: 11, givenUp: 7.5 })
  })

  it('counts games with and against someone who left', () => {
    const s = sessionOf([[['Ana', 'Ben'], ['Cy', 'Dee'], [11, 3]], [['Ana', 'Eli'], ['Cy', 'Fay'], [4, 11]]], { removed: ['Ben', 'Cy'] })
    expect(average(s)).toEqual({ scored: 7.5, givenUp: 7 })
  })

  it('Winner only has none', () => {
    expect(average(sessionOf(beside('Ben', 'A', 'A', 'B'), winnerOnly))).toBeNull()
  })
})

// ---------- best partner ----------

describe('playerStats: best partner (T12.3)', () => {
  it('is who they won most with, whichever way round and on either team', () => {
    const s = sessionOf([
      [['Ana', 'Ben'], ['Cy', 'Dee'], W],
      [['Eli', 'Fay'], ['Ben', 'Ana'], L],
      [['Gus', 'Hal'], ['Ana', 'Ben'], L],
      [['Ana', 'Ben'], ['Ida', 'Jo'], W],
      [['Ana', 'Ben'], ['Kit', 'Lu'], L],
      [['Ana', 'Cy'], ['Kit', 'Lu'], W],
    ])
    expect(partner(s)).toEqual({ wins: 4, losses: 1, names: ['Ben'] })
  })

  it('is the player’s own, not the session’s best pair', () => {
    // Ana & Ben 3–0; Ben & Cy 1–1; Cy & Dee 2–0.
    const s = sessionOf([...beside('Ben', W, W, W), [['Ben', 'Cy'], ['Kit', 'Lu'], W], [['Ben', 'Cy'], ['Kit', 'Lu'], L], [['Cy', 'Dee'], ['Kit', 'Lu'], W], [['Dee', 'Cy'], ['Kit', 'Lu'], W]])
    expect(partner(s, 'Ben')).toEqual({ wins: 3, losses: 0, names: ['Ana'] })
    expect(partner(s, 'Cy')).toEqual({ wins: 2, losses: 0, names: ['Dee'] })
    expect(partner(s, 'Kit')).toBeNull()
  })

  it('more wins come before fewer losses', () => {
    expect(partner(sessionOf([...beside('Ben', W, W, W, L), ...beside('Cy', W, W)]))).toEqual({ wins: 3, losses: 1, names: ['Ben'] })
  })

  it('the same wins: the fewest losses', () => {
    expect(partner(sessionOf([...beside('Ben', W, W, L), ...beside('Cy', W, W)]))).toEqual({ wins: 2, losses: 0, names: ['Cy'] })
  })

  it('one who lost as often as they won isn’t it, even with the most wins', () => {
    expect(partner(sessionOf([...beside('Ben', W, W, W, L, L, L), ...beside('Cy', W, W, L)]))).toEqual({ wins: 2, losses: 1, names: ['Cy'] })
    expect(partner(sessionOf(beside('Ben', W, L)))).toBeNull()
    expect(partner(sessionOf(beside('Ben', L, L)))).toBeNull()
  })

  it('one win together isn’t enough: it takes 2 games', () => {
    expect(partner(sessionOf([...beside('Ben', W), ...beside('Cy', W)]))).toBeNull()
  })

  it('a skipped or cancelled game isn’t a game together', () => {
    expect(partner(sessionOf(beside('Ben', W, 'skipped', 'cancelled')))).toBeNull()
    expect(partner(sessionOf(beside('Ben', W, 'skipped', W, 'cancelled')))).toEqual({ wins: 2, losses: 0, names: ['Ben'] })
  })

  it.each([2, 3, 5])('%i tied: every one of them, none cut', (n) => {
    const tied = ALL.slice(1, n + 1)
    const s = sessionOf([...tied.flatMap((name) => beside(name, W, L, W)), ...beside('Jo', W, W, L, L)])
    expect(partner(s)).toEqual({ wins: 2, losses: 1, names: tied })
  })

  it('one who was removed isn’t named: the next best is', () => {
    const rows = [...beside('Ben', W, W, W), ...beside('Cy', W, W, L)]
    expect(partner(sessionOf(rows))).toEqual({ wins: 3, losses: 0, names: ['Ben'] })
    expect(partner(sessionOf(rows, { removed: ['Ben'] }))).toEqual({ wins: 2, losses: 1, names: ['Cy'] })
    expect(partner(sessionOf(rows, { removed: ['Ben', 'Cy'] }))).toBeNull()
  })

  it('one of two tied was removed: only the other is named', () => {
    expect(partner(sessionOf([...beside('Ben', W, W), ...beside('Cy', W, W)], { removed: ['Ben'] }))).toEqual({ wins: 2, losses: 0, names: ['Cy'] })
  })

  it('one on a break still is', () => {
    expect(partner(sessionOf(beside('Ben', W, W), { onBreak: ['Ben'] }))).toEqual({ wins: 2, losses: 0, names: ['Ben'] })
  })

  it('someone who left and a newcomer with the same name are two players', () => {
    // The first Ben left after two wins with Ana; another Ben came and won once with her.
    const s = sessionOf([...beside('Ben', W, W), ...beside('Cy', W)], { removed: ['Ben'] })
    s.players.find((p) => p.name === 'Cy')!.name = 'Ben'
    expect(partner(s)).toBeNull()
  })

  it('singles never has one', () => {
    expect(partner(singles(W, W, W))).toBeNull()
  })

  it('Winner only has it too', () => {
    expect(partner(sessionOf(beside('Ben', 'A', 'B', 'A'), winnerOnly))).toEqual({ wins: 2, losses: 1, names: ['Ben'] })
  })
})

// ---------- best win streak ----------

describe('playerStats: best win streak (T12.3)', () => {
  it('is their longest run of wins, even one that ended', () => {
    expect(streak(singles(W, W, W, L, W, W))).toBe(3)
  })

  it('isn’t the total: a loss in between starts again', () => {
    expect(streak(singles(W, W, L, W, W))).toBe(2)
  })

  it('runs over different partners and both teams', () => {
    const s = sessionOf([[['Ana', 'Ben'], ['Kit', 'Lu'], W], [['Kit', 'Lu'], ['Cy', 'Ana'], L], [['Ana', 'Dee'], ['Kit', 'Lu'], W]])
    expect(streak(s)).toBe(3)
    expect(streak(s, 'Ben')).toBeNull()
  })

  it('one win isn’t a streak, nor is a win between losses', () => {
    expect(streak(singles(W))).toBeNull()
    expect(streak(singles(L, W, L, W))).toBeNull()
    expect(streak(singles(L, L))).toBeNull()
  })

  it('a skipped or cancelled game neither counts nor breaks it', () => {
    expect(streak(singles(W, 'skipped', 'cancelled', W, 'playing'))).toBe(2)
  })

  it('Winner only has it too, in singles and doubles', () => {
    expect(streak(sessionOf([[['Ana'], ['Ben'], 'A'], [['Cy'], ['Ana'], 'B']], winnerOnly))).toBe(2)
    expect(streak(sessionOf(beside('Ben', 'B', 'A', 'A', 'A'), winnerOnly), 'Ben')).toBe(3)
  })
})

// ---------- a player replaced mid-game ----------

describe('playerStats: a player replaced mid-game (T12.3)', () => {
  it('the game is the one’s who finished it, not the one’s who left it', () => {
    let s = fillCourts(createSession({ format: 'fair', courts: 1, names: ALL.slice(0, 6) }))
    const nameOf = (id: string) => s.players.find((p) => p.id === id)!.name
    const game = s.games[0]
    const [stays, leaves] = game.teamA.map(nameOf)
    const comes = nameOf(s.line[0])
    s = replacePlayer(s, game.id, idOf(s, leaves), idOf(s, comes), 'out')
    s = recordScore(s, game.id, 11, 6)
    expect(stats(s, leaves)).toEqual(NOTHING)
    expect(average(s, comes)).toEqual({ scored: 11, givenUp: 6 })
    expect(average(s, stays)).toEqual({ scored: 11, givenUp: 6 })
  })

  it('it isn’t a game together, nor a win in a row, for the one who left', () => {
    // Ana & Ben win; then Ben leaves the next game and Cy comes in, and Ana & Cy win both that one and another.
    const s = sessionOf([[['Ana', 'Ben'], ['Kit', 'Lu'], [11, 5]], [['Ana', 'Cy'], ['Kit', 'Lu'], [11, 8], ['Ben']], [['Ana', 'Cy'], ['Kit', 'Lu'], [11, 2]]])
    expect(stats(s, 'Ana')).toEqual({ average: { scored: 11, givenUp: 5 }, partner: { wins: 2, losses: 0, names: ['Cy'] }, streak: 3 })
    expect(stats(s, 'Ben')).toEqual({ average: { scored: 11, givenUp: 5 }, partner: null, streak: null })
    expect(stats(s, 'Cy')).toEqual({ average: { scored: 11, givenUp: 5 }, partner: { wins: 2, losses: 0, names: ['Ana'] }, streak: 2 })
  })
})

// ---------- beside the recap ----------

describe('playerStats: beside the recap’s Highlights (T12.3)', () => {
  it('whoever has the longest streak and the best pair has the same numbers on their own page', () => {
    const s = sessionOf([...beside('Ben', W, W, L, W), ...beside('Cy', 'skipped', W), [['Cy', 'Dee'], ['Kit', 'Lu'], W], [['Cy', 'Dee'], ['Eli', 'Fay'], 'cancelled'], [['Cy', 'Dee'], ['Eli', 'Fay'], W]])
    expect(highlights(s)).toMatchObject({ streak: { wins: 3, names: ['Cy'] }, pair: { wins: 3, losses: 1, pairs: [['Ana', 'Ben']] } })
    expect(streak(s, 'Cy')).toBe(3)
    expect(partner(s, 'Ana')).toEqual({ wins: 3, losses: 1, names: ['Ben'] })
    expect(partner(s, 'Ben')).toEqual({ wins: 3, losses: 1, names: ['Ana'] })
  })

  it('the session is left as it was', () => {
    const s = sessionOf([...beside('Ben', W, L, W), ...beside('Cy', 'skipped')])
    const before = structuredClone(s)
    for (const p of s.players) recapData.playerStats(s, p.id)
    expect(s).toEqual(before)
  })
})
