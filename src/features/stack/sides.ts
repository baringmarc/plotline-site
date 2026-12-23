import type { FixedMatch, Player, Session, Team } from './types'

/** Players grouped as sides, in the given order: one player, or a locked pair whose partners are both listed. */
export function sidesOf(session: Session, ids: readonly string[]): Player[][] {
  const byId = new Map(session.players.map((p) => [p.id, p]))
  const seen = new Set<string>()
  const out: Player[][] = []
  for (const id of ids) {
    if (seen.has(id)) continue
    const p = byId.get(id)!
    const partner = p.partner !== undefined && ids.includes(p.partner) ? byId.get(p.partner) : undefined
    const side = partner ? [p, partner] : [p]
    for (const x of side) seen.add(x.id)
    out.push(side)
  }
  return out
}

/** Names joined as a team reads: "Ana & Ben". */
export const sideLabel = (side: readonly Player[]) => side.map((p) => p.name).join(' & ')

/** A player's name by id; '' for an id the session doesn't know. */
export const namer = (session: Session) => {
  const names = new Map(session.players.map((p) => [p.id, p.name]))
  return (id: string) => names.get(id) ?? ''
}

/** A team's names: "Ana & Ben" (one name in singles). */
export const teamLabel = (session: Session, team: Team) => team.map(namer(session)).join(' & ')

/** Up next, front first (T9.6): a waiting fixed match is one entry at its place; everyone else by side. */
export type LineEntry = { match: FixedMatch; key: string } | { side: Player[]; key: string }

export function lineEntries(session: Session): LineEntry[] {
  const out: LineEntry[] = []
  const done = new Set<FixedMatch>()
  const free: string[] = []
  const flush = () => {
    for (const side of sidesOf(session, free)) out.push({ side, key: side[0].id })
    free.length = 0
  }
  for (const id of session.line) {
    const match = session.matches?.find((m) => [...m.teamA, ...m.teamB].includes(id))
    if (!match) {
      free.push(id)
      continue
    }
    flush()
    if (done.has(match)) continue
    done.add(match)
    out.push({ match, key: `match-${id}` })
  }
  flush()
  return out
}
