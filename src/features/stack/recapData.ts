/** What a finished session is remembered by (T10.6b), worked out from its games. Pure. */
import { gameWinner, standings } from './engine'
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

export interface Highlights {
  /** The most wins in a row, from 2; everyone who did it. */
  streak: { wins: number; names: string[] } | null
  /** The partners with the most wins together (fewest losses breaks a tie), from 2 games together and more wins than losses. */
  pair: { wins: number; losses: number; pairs: [string, string][] } | null
  /** The smallest winning margin; among those the highest score, then the latest. */
  closest: PlayedGame | null
}

/** Players who were removed are left out of the streak and the pairs, as they are of the standings. */
export function highlights(session: Session): Highlights {
  const nameOf = namer(session)
  const here = new Set(session.players.filter((p) => p.status !== 'removed').map((p) => p.id))
  const run = new Map<string, number>()
  const best = new Map<string, number>()
  const pairs = new Map<string, { ids: [string, string]; wins: number; losses: number }>()
  for (const g of session.games) {
    const winner = gameWinner(g)
    if (!winner) continue
    for (const [team, won] of [
      [g.teamA, winner === 'A'],
      [g.teamB, winner === 'B'],
    ] as const) {
      for (const id of team) {
        const now = won ? (run.get(id) ?? 0) + 1 : 0
        run.set(id, now)
        best.set(id, Math.max(best.get(id) ?? 0, now))
      }
      const [a, b] = team
      if (b === undefined || !here.has(a) || !here.has(b)) continue
      const ids = [a, b].sort() as [string, string]
      const pair = pairs.get(ids.join()) ?? { ids: [a, b], wins: 0, losses: 0 }
      if (won) pair.wins++
      else pair.losses++
      pairs.set(ids.join(), pair)
    }
  }

  const long = Math.max(0, ...[...best].filter(([id]) => here.has(id)).map(([, n]) => n))
  const good = [...pairs.values()].filter((p) => p.wins + p.losses >= 2 && p.wins > p.losses).sort((x, y) => y.wins - x.wins || x.losses - y.losses)
  let closest: PlayedGame | null = null
  for (const g of playedGames(session)) {
    if (!g.score) continue
    const margin = g.score[0] - g.score[1]
    if (!closest?.score || margin < closest.score[0] - closest.score[1] || (margin === closest.score[0] - closest.score[1] && g.score[0] >= closest.score[0])) closest = g
  }
  return {
    streak: long >= 2 ? { wins: long, names: session.players.filter((p) => here.has(p.id) && best.get(p.id) === long).map((p) => p.name) } : null,
    pair: good.length
      ? {
          wins: good[0].wins,
          losses: good[0].losses,
          pairs: good.filter((p) => p.wins === good[0].wins && p.losses === good[0].losses).map((p) => [nameOf(p.ids[0]), nameOf(p.ids[1])]),
        }
      : null,
    closest,
  }
}
