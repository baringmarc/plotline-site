/** What a finished session is remembered by (T10.6b), worked out from its games. Pure. */
import { paddleStack } from '../../config/paddleStack'
import { gameWinner, scoringOf, standings } from './engine'
import { bestStreak } from './shareCards/cardData'
import { namer } from './sides'
import type { Session, StandingRow } from './types'

/** Players on places 1 to 3, first place first; ties share a place, so there can be more than three. */
export const podium = (session: Session): StandingRow[] => standings(session).filter((r) => r.games > 0 && r.place <= 3)

export interface PlayedGame {
  id: string
  /** 1 for the first game that ended with a winner… in the order they went on court. */
  number: number
  court: number
  winners: string[]
  losers: string[]
  /** Winner's points first; null in a Winner only session. */
  score: [number, number] | null
}

/** Every game with a winner, in the order they went on court. */
export function playedGames(session: Session): PlayedGame[] {
  const nameOf = namer(session)
  const out: PlayedGame[] = []
  for (const g of session.games) {
    const winner = gameWinner(g)
    if (!winner) continue
    const [won, lost] = winner === 'A' ? [g.teamA, g.teamB] : [g.teamB, g.teamA]
    const scored = g.scoreA !== undefined && g.scoreB !== undefined
    out.push({
      id: g.id,
      number: out.length + 1,
      court: g.court,
      winners: won.map(nameOf),
      losers: lost.map(nameOf),
      score: scored ? [Math.max(g.scoreA!, g.scoreB!), Math.min(g.scoreA!, g.scoreB!)] : null,
    })
  }
  return out
}

/** Fewer wins in a row than this isn't a streak. */
const MIN_STREAK = 2

export interface Highlights {
  /** The most wins in a row, from 2; everyone who did it. */
  streak: { wins: number; names: string[] } | null
  /** The partners with the most wins together (fewest losses breaks a tie), from 2 games together and more wins than losses. */
  pair: { wins: number; losses: number; pairs: [string, string][] } | null
  /** The smallest winning margin; among those the highest score, then the latest. */
  closest: PlayedGame | null
}

interface PairRecord {
  ids: [string, string]
  wins: number
  losses: number
}

/** How each two partners did together, in the order they first played; none in singles, nor with a player who was removed. */
function pairRecords(session: Session): PairRecord[] {
  const here = new Set(session.players.filter((p) => p.status !== 'removed').map((p) => p.id))
  const pairs = new Map<string, PairRecord>()
  for (const g of session.games) {
    const winner = gameWinner(g)
    if (!winner) continue
    for (const [team, won] of [
      [g.teamA, winner === 'A'],
      [g.teamB, winner === 'B'],
    ] as const) {
      const [a, b] = team
      if (b === undefined || !here.has(a) || !here.has(b)) continue
      const key = [a, b].sort().join()
      const pair = pairs.get(key) ?? { ids: [a, b], wins: 0, losses: 0 }
      if (won) pair.wins++
      else pair.losses++
      pairs.set(key, pair)
    }
  }
  return [...pairs.values()]
}

/** The best of these pairs, with everyone tied: the most wins, then the fewest losses, from 2 games together and more wins than losses. */
function bestPairs(pairs: PairRecord[]): PairRecord[] {
  const good = pairs.filter((p) => p.wins + p.losses >= 2 && p.wins > p.losses).sort((x, y) => y.wins - x.wins || x.losses - y.losses)
  return good.filter((p) => p.wins === good[0].wins && p.losses === good[0].losses)
}

/** Players who were removed are left out of the streak and the pairs, as they are of the standings. */
export function highlights(session: Session): Highlights {
  const nameOf = namer(session)
  const runs = session.players.filter((p) => p.status !== 'removed').map((p) => ({ name: p.name, wins: bestStreak(session, p.id) }))
  const long = Math.max(0, ...runs.map((r) => r.wins))
  const best = bestPairs(pairRecords(session))
  let closest: PlayedGame | null = null
  for (const g of playedGames(session)) {
    if (!g.score) continue
    const margin = g.score[0] - g.score[1]
    if (!closest?.score || margin < closest.score[0] - closest.score[1] || (margin === closest.score[0] - closest.score[1] && g.score[0] >= closest.score[0])) closest = g
  }
  return {
    streak: long >= MIN_STREAK ? { wins: long, names: runs.filter((r) => r.wins === long).map((r) => r.name) } : null,
    pair: best.length ? { wins: best[0].wins, losses: best[0].losses, pairs: best.map((p) => [nameOf(p.ids[0]), nameOf(p.ids[1])]) } : null,
    closest,
  }
}

export interface PlayerStats {
  /** Points per scored game, to one decimal; null with none, and in a Winner only session. */
  average: { scored: number; givenUp: number } | null
  /** Who they did best with, by the best pair's rule; everyone tied. */
  partner: { wins: number; losses: number; names: string[] } | null
  /** Their longest run of wins, from 2. */
  streak: number | null
}

/** What a player's own page says beside their games (T12.3), in the recap and on their phone. */
export function playerStats(session: Session, playerId: string): PlayerStats {
  const nameOf = namer(session)
  const row = standings(session).find((r) => r.playerId === playerId)
  // Times ten before dividing, so a half (8.35) is exact and goes up.
  const perGame = (points: number) => Math.round((points * 10) / row!.games) / 10
  const best = bestPairs(pairRecords(session).filter((p) => p.ids.includes(playerId)))
  const streak = bestStreak(session, playerId)
  return {
    average: row?.games && scoringOf(session) === 'points' ? { scored: perGame(row.pointsFor), givenUp: perGame(row.pointsAgainst) } : null,
    partner: best.length ? { wins: best[0].wins, losses: best[0].losses, names: best.map((p) => nameOf(p.ids[0] === playerId ? p.ids[1] : p.ids[0])) } : null,
    streak: streak >= MIN_STREAK ? streak : null,
  }
}

/** More tied names than this are counted, not listed. */
const MAX_NAMES = 3

/** "Bea, Carlo and 2 more" for something several share. */
export const someNames = (names: string[]): string =>
  names.length <= MAX_NAMES ? names.join(', ') : `${names.slice(0, MAX_NAMES - 1).join(', ')} ${paddleStack.recap.andMore(names.length - MAX_NAMES + 1)}`
