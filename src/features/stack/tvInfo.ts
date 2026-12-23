/** What the TV and the board show beside a court: its colour, its last result, a side's win streak (SPEC §6, T8.6). */
import { gameWinner } from './engine'
import type { Session, Team } from './types'

/** Six court colours (`--court-1` … `--court-6`), cycled: court 7 is tone 1 again. */
export const COURT_TONES = 6

export function courtTone(court: number): number {
  const n = Math.max(1, Math.trunc(court))
  return ((n - 1) % COURT_TONES) + 1
}

/** The latest scored game on this court, winner's score first; null when it has none, or it has no score (Winner only, T9.3). */
export function lastResult(session: Session, court: number): { high: number; low: number } | null {
  for (let i = session.games.length - 1; i >= 0; i--) {
    const g = session.games[i]
    if (g.court !== court || g.status !== 'scored' || g.scoreA === undefined || g.scoreB === undefined) continue
    return { high: Math.max(g.scoreA, g.scoreB), low: Math.min(g.scoreA, g.scoreB) }
  }
  return null
}

const sameSide = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id) => b.includes(id))

/**
 * Wins in a row for this exact side: count back through the scored games any of its players played,
 * stopping at the first one where they weren't this side or didn't win. Skipped, cancelled and playing games don't count.
 */
export function teamStreak(session: Session, team: Team): number {
  let streak = 0
  for (let i = session.games.length - 1; i >= 0; i--) {
    const g = session.games[i]
    const winner = gameWinner(g)
    if (!winner) continue
    const ids = [...g.teamA, ...g.teamB]
    if (!team.some((id) => ids.includes(id))) continue
    const won = sameSide(g.teamA, team) ? winner === 'A' : sameSide(g.teamB, team) ? winner === 'B' : false
    if (!won) break
    streak++
  }
  return streak
}

/** A word longer than this is broken over two lines on the TV rather than shrinking the name to fit it (T10.5). */
const LONG_WORD = 12

/** A name's unbreakable pieces, in characters: a browser may break it at spaces and after hyphens. */
const pieces = (name: string) =>
  (name.trim().match(/[^\s-]*-+|[^\s-]+/g) ?? []).flatMap((w) => {
    const n = Array.from(w).length
    const parts = Math.ceil(n / LONG_WORD)
    return Array.from({ length: parts }, () => Math.ceil(n / parts))
  })

/** How many lines the pieces take when a line holds `width` characters. */
function linesAt(parts: number[], width: number): number {
  let lines = 1
  let used = 0
  for (const n of parts) {
    if (used > 0 && used + 1 + n > width) {
      lines++
      used = n
    } else used += used > 0 ? n + 1 : n
  }
  return lines
}

/** The narrowest a name can be set on the TV without breaking a piece: its longest line and how many lines it takes. */
export function nameFit(name: string): { longest: number; lines: number } {
  const parts = pieces(name)
  const longest = Math.max(1, ...parts)
  return { longest, lines: linesAt(parts, longest) }
}

/** The most lines a name is set in on the TV. */
export const NAME_LINES = 4

/**
 * The longest line of a name, in characters, when it may take 1, 2, 3 or 4 lines. The CSS sizes the name for each and
 * uses the largest, since which one wins depends on the box: a wide court wants few lines, a narrow one wants more.
 */
export function nameWraps(name: string): number[] {
  const parts = pieces(name)
  const { longest } = nameFit(name)
  return Array.from({ length: NAME_LINES }, (_, i) => {
    let width = longest
    while (linesAt(parts, width) > i + 1) width++
    return width
  })
}

/** Courts per row on the TV, on a wide and on an upright screen (T10.5). */
export function tvColumns(courts: number): { wide: number; tall: number } {
  const wide = courts <= 3 ? courts : courts === 4 ? 2 : courts <= 6 || courts === 9 ? 3 : 4
  return { wide, tall: courts <= 3 ? 1 : 2 }
}
