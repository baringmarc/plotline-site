/** Where one player stands on a live board, and the games they have played (T10.6a). Pure: worked out on their phone. */
import { gameWinner, picksByTurns } from '../engine'
import { namer } from '../sides'
import type { Session } from '../types'

export type Where =
  | { kind: 'court'; court: number; with: string[]; against: string[] }
  /** `ahead`: how many games go on before theirs; null when the line doesn't settle it (another format, or a lone solo among pairs). */
  | { kind: 'line'; place: number; ahead: number | null }
  /** Waiting in a format that doesn't play in line order (Americano, Mexicano, Round Robin). */
  | { kind: 'waiting' }
  | { kind: 'break' }

/**
 * Where `playerId` is now; null for a player the board doesn't know or who left. `ahead` is the snapshot's, sent when
 * pairs or fixed matches change who goes on (`gamesAhead`); without it the line is counted by the courtful.
 */
export function whereIs(session: Session, playerId: string, ahead?: readonly (number | null)[]): Where | null {
  const player = session.players.find((p) => p.id === playerId)
  if (!player || player.status === 'removed') return null
  if (player.status === 'out') return { kind: 'break' }
  const nameOf = namer(session)
  const game = session.games.find((g) => g.status === 'playing' && [...g.teamA, ...g.teamB].includes(playerId))
  if (game) {
    const [mine, theirs] = game.teamA.includes(playerId) ? [game.teamA, game.teamB] : [game.teamB, game.teamA]
    return { kind: 'court', court: game.court, with: mine.filter((id) => id !== playerId).map(nameOf), against: theirs.map(nameOf) }
  }
  const at = session.line.indexOf(playerId)
  if (at < 0 || picksByTurns(session.format) || session.format === 'round-robin') return { kind: 'waiting' }
  const perCourt = session.play === 'singles' ? 2 : 4
  return { kind: 'line', place: at + 1, ahead: session.format !== 'fair' ? null : ahead ? ahead[at] : Math.floor(at / perCourt) }
}

export interface MyGame {
  id: string
  won: boolean
  /** Their own points first; null in a Winner only game. */
  score: [number, number] | null
  with: string[]
  against: string[]
}

/** The player's games with a winner, newest first. */
export function gamesOf(session: Session, playerId: string): MyGame[] {
  const nameOf = namer(session)
  const out: MyGame[] = []
  for (const g of session.games) {
    const winner = gameWinner(g)
    const side = g.teamA.includes(playerId) ? 'A' : g.teamB.includes(playerId) ? 'B' : null
    if (!winner || !side) continue
    const [mine, theirs] = side === 'A' ? [g.teamA, g.teamB] : [g.teamB, g.teamA]
    const [own, other] = side === 'A' ? [g.scoreA, g.scoreB] : [g.scoreB, g.scoreA]
    out.push({
      id: g.id,
      won: winner === side,
      score: own !== undefined && other !== undefined ? [own, other] : null,
      with: mine.filter((id) => id !== playerId).map(nameOf),
      against: theirs.map(nameOf),
    })
  }
  return out.reverse()
}
