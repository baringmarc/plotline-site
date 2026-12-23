import type { Game } from './types'

/**
 * Whole minutes a game has been on court at `now` (epoch ms; T10.2). Null when it has no start time (a stack from
 * before T10.2) or the clock is behind it (a phone with the wrong time), so nothing shows rather than a wrong number.
 */
export function minutesOnCourt(game: Game, now: number): number | null {
  if (game.startedAt === undefined || now < game.startedAt) return null
  return Math.floor((now - game.startedAt) / 60_000)
}
