// T9.3 Winner-only scoring: the share cards' data (TASKS.md Milestone 9; SPEC §6 rows of 2026-12-07).
// Do: "Every place that works out the winner from the scores (… `cardData`'s `won`) goes through one helper … the
// points columns are hidden … on both share cards in a Winner only session".
// Plan names (shareCards/cardData.ts): `GroupCardData.points` is false for a Winner only session (optional: absent
// counts as true, so T9.1's fixtures stay valid); `bestStreak` and `playerCardData` read wins through `gameWinner`.
import { describe, expect, it } from 'vitest'
import type { Game, Player, Session } from '../types'
import { bestStreak, groupCardPages, playerCardData, type CardSize } from './cardData'

const DATE = new Date('2026-12-07T04:00:00Z')
const SIZES: CardSize[] = ['story', 'post']

const player = (id: string, name: string): Player => ({ id, name, status: 'waiting' })
let n = 0
const won = (a: string, b: string, winner: 'A' | 'B'): Game => ({ id: `g${++n}`, court: 1, teamA: [a], teamB: [b], status: 'scored', winner })
const skipped = (a: string, b: string): Game => ({ id: `g${++n}`, court: 1, teamA: [a], teamB: [b], status: 'skipped' })

/** Singles, Winner only: Ana beats Ben, Ana beats Cy, (skip), Ana beats Ben, Ben beats Ana, Ana beats Cy. */
function winnerSession(count = 3): Session {
  const players = [player('p1', 'Ana'), player('p2', 'Ben'), player('p3', 'Cy')]
  for (let i = 4; i <= count; i++) players.push(player(`p${i}`, `Player ${i}`))
  return {
    title: 'Friday Open Play',
    play: 'singles',
    format: 'fair',
    courts: 1,
    scoring: 'winner',
    players,
    line: players.map((p) => p.id),
    games: [won('p1', 'p2', 'A'), won('p3', 'p1', 'B'), skipped('p1', 'p3'), won('p2', 'p1', 'B'), won('p1', 'p2', 'B'), won('p1', 'p3', 'A')],
  }
}

function pointsSession(): Session {
  const s = winnerSession()
  delete s.scoring
  s.games = s.games.map((g) => {
    if (g.status !== 'scored') return g
    const { winner, ...rest } = g
    return { ...rest, scoreA: winner === 'A' ? 11 : 6, scoreB: winner === 'A' ? 6 : 11 }
  })
  return s
}

describe('groupCardPages: points (T9.3)', () => {
  it.each(SIZES)('is false on every page of a Winner only session (%s)', (size) => {
    for (const count of [3, 40, 80]) {
      const pages = groupCardPages(winnerSession(count), { date: DATE, size })
      expect(pages.length).toBeGreaterThan(0)
      for (const p of pages) expect(p.points, `${count} players`).toBe(false)
    }
  })

  it.each(SIZES)('is true (or absent, which counts as true) for a Points session (%s)', (size) => {
    for (const p of groupCardPages(pointsSession(), { date: DATE, size })) expect(p.points ?? true).toBe(true)
  })

  it('the rows of a Winner only session carry the right records (Ana 4–1, Ben 1–2, Cy 0–2)', () => {
    const [page] = groupCardPages(winnerSession(), { date: DATE, size: 'story' })
    // T10.7a: the top three are on the podium.
    expect([...page.podium, ...page.rows].map((r) => [r.place, r.name, r.record])).toEqual([
      [1, 'Ana', '4–1'],
      [2, 'Ben', '1–2'],
      [3, 'Cy', '0–2'],
    ])
  })
})

describe('the player card in a Winner only session (T9.3): wins from the winner', () => {
  it('bestStreak counts winner-only wins (Ana: W W (skip) W L W → 3)', () => {
    const s = winnerSession()
    expect(bestStreak(s, 'p1')).toBe(3)
    expect(bestStreak(s, 'p2')).toBe(1)
    expect(bestStreak(s, 'p3')).toBe(0)
  })

  it('playerCardData has the record, win rate and streak from the winners', () => {
    const d = playerCardData(winnerSession(), 'p1', { date: DATE })!
    expect([d.place, d.of, d.wins, d.losses, d.games, d.record, d.winRate, d.streak]).toEqual([1, 3, 4, 1, 5, '4–1', 80, 3])
  })

  it('matches the same results kept as points (apart from the point difference)', () => {
    const w = playerCardData(winnerSession(), 'p2', { date: DATE })!
    const p = playerCardData(pointsSession(), 'p2', { date: DATE })!
    expect({ ...w, diff: '' }).toEqual({ ...p, diff: '' })
  })
})
