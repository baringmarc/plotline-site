/**
 * Changes made on this device before another host's board arrived (T12.5; SPEC §4 "Several hosts"), applied again on
 * top of it. Ids are counted from the list's length, so two devices can give one id to different games or players: a
 * game is found by its court and its players, a player by name.
 */
import { isClosing, openCourts, serialize, StackError } from '../engine'
import type { FixedMatch, Game, Player, Session, Team } from '../types'

/** The id, on the board a change is applied to, of the player or game this id names on the board it was made on. Throws when there is none. */
export type IdOf = (id: string) => string

/** An action, or an undo `back` to the board its change was made on. `text` is the board message it came with. */
export type Change =
  | { from: Session; run: (s: Session, id: IdOf) => Session; text?: string }
  | { from: Session; back: Session; text?: string }

/** On the board a change was made on, every id is its own. */
export const sameId: IdOf = (id) => id

const nameKey = (name: string) => name.toLocaleLowerCase()
const namesOf = (s: Session, ids: readonly string[]) => ids.map((id) => nameKey(s.players.find((p) => p.id === id)?.name ?? ''))

/** The same court, everyone it started with (a player replaced since was still in it), and nobody on opposite sides. */
function isSameMeeting(a: Session, g: Game, b: Session, h: Game): boolean {
  if (g.court !== h.court) return false
  const everyone = (s: Session, x: Game) => namesOf(s, [...x.teamA, ...x.teamB, ...(x.replaced ?? [])])
  const inBoth = new Set(everyone(b, h))
  if (new Set(everyone(a, g).filter((n) => inBoth.has(n))).size < g.teamA.length + g.teamB.length) return false
  const crossed = (t: Team, u: Team) => {
    const others = namesOf(b, u)
    return namesOf(a, t).some((n) => others.includes(n))
  }
  return !crossed(g.teamA, h.teamB) && !crossed(g.teamB, h.teamA)
}

/**
 * This game on another board: the one that started at the same moment, or else, when each device put it on itself, the
 * same meeting of these players on this court (their second there is the second). Not simply the latest: with few
 * players, that can be a rematch.
 */
export function findGame(from: Session, g: Game, onto: Session): Game | undefined {
  const same = (s: Session) => s.games.filter((h) => isSameMeeting(from, g, s, h))
  const there = same(onto)
  const started = g.startedAt === undefined ? undefined : there.find((h) => h.startedAt === g.startedAt)
  return started ?? there[same(from).findIndex((h) => h.id === g.id)]
}

/** Whether these are one game, whatever their ids. */
export const isSameGame = (a: Session, g: Game, b: Session, h: Game): boolean => findGame(a, g, b) === h

/** This player on another board, by name. Someone who left isn't found: names are unique only among those still in. */
export function findPlayer(from: Session, id: string, onto: Session): Player | undefined {
  const [name] = namesOf(from, [id])
  return onto.players.find((p) => p.status !== 'removed' && nameKey(p.name) === name)
}

/** `IdOf` from one board to another. */
export const idsOn =
  (from: Session, onto: Session): IdOf =>
  (id) => {
    const game = from.games.find((g) => g.id === id)
    const found = game ? findGame(from, game, onto) : findPlayer(from, id, onto)
    if (!found) throw new StackError('not-found', `No ${id} on this board`)
    return found.id
  }

const isOver = (g: Game) => g.status === 'scored' || g.status === 'skipped'

/** The game this change scored or skipped, with its result; undefined for any other change. */
function resultOf({ from }: Change, after: Session): Game | undefined {
  const playing = new Set(from.games.filter((g) => g.status === 'playing').map((g) => g.id))
  return after.games.find((g) => playing.has(g.id) && isOver(g))
}

/** Who plays whom, in names. */
const lineUp = (s: Session, { teamA, teamB }: { teamA: Team; teamB: Team }) =>
  JSON.stringify(['match', ...[teamA, teamB].map((t) => namesOf(s, t).sort())])

/** Whether these are one fixed match. */
export const isSameMatch = (a: Session, m: FixedMatch, b: Session, n: FixedMatch): boolean => lineUp(a, m) === lineUp(b, n)

/** What a board says besides its games and the order of the line, in names: who is in, on a break or paired, the levels, the courts, the matches. */
function factsOf(s: Session): Set<string> {
  return new Set([
    ...s.players
      .filter((p) => p.status !== 'removed')
      .flatMap((p) => [
        JSON.stringify(['here', nameKey(p.name)]),
        JSON.stringify([p.status === 'out' ? 'out' : 'in', nameKey(p.name)]),
        JSON.stringify(['level', nameKey(p.name), p.level ?? null]),
        ...(p.partner ? [JSON.stringify(['pair', ...namesOf(s, [p.id, p.partner]).sort()])] : []),
      ]),
    ...openCourts(s).filter((c) => !isClosing(s, c)).map((c) => `court ${c}`),
    ...(s.matches ?? []).map((m) => lineUp(s, m)),
  ])
}

/** Whether this board already has what the change did: the same result, or everything it added and took away. */
export function isIn(change: Change, onto: Session): boolean {
  if ('back' in change) return false
  const { from } = change
  const after = change.run(from, sameId)
  const result = resultOf(change, after)
  if (result) {
    const there = findGame(from, from.games.find((g) => g.id === result.id)!, onto)
    return there?.status === result.status && there.scoreA === result.scoreA && there.scoreB === result.scoreB && there.winner === result.winner
  }
  const [before, now, there] = [factsOf(from), factsOf(after), factsOf(onto)]
  // A fixed match that has gone on court is still there: it can't be cancelled any more, nor set up again.
  for (const g of onto.games) if (g.status === 'playing') there.add(lineUp(onto, g))
  const added = [...now].filter((f) => !before.has(f))
  const gone = [...before].filter((f) => !now.has(f))
  // A player replaced: the game has to have the same player in.
  const swapped = from.games.filter((g) => {
    const then = after.games.find((h) => h.id === g.id)
    return g.status === 'playing' && then?.status === 'playing' && lineUp(from, g) !== lineUp(after, then)
  })
  const swappedThere = (g: Game) => {
    const game = findGame(from, g, onto)
    return game !== undefined && lineUp(onto, game) === lineUp(after, after.games.find((h) => h.id === g.id)!)
  }
  return (
    added.length + gone.length + swapped.length > 0 &&
    added.every((f) => there.has(f)) &&
    gone.every((f) => !there.has(f)) &&
    swapped.every(swappedThere)
  )
}

/**
 * The change on another board, or null when it no longer fits. What the board already has isn't done twice (a court
 * both hosts opened), except a result: a game has only one, so a second never fits.
 */
export function applyAgain(change: Change, onto: Session): Session | null {
  if ('back' in change) return serialize(change.from) === serialize(onto) ? change.back : null
  const { from, run } = change
  try {
    if (!resultOf(change, run(from, sameId)) && isIn(change, onto)) return onto
    const after = run(onto, idsOn(from, onto))
    // Nothing came of it: a pair to add, one of them there with somebody else.
    return serialize(after) === serialize(onto) ? null : after
  } catch (err) {
    if (err instanceof StackError) return null
    throw err
  }
}
