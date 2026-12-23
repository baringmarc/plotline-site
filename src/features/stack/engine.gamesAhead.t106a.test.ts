// T10.6a Players' live view: how many games go on before a waiting player's (TASKS.md Milestone 10, T10.6a).
// Do: "'5th in line' with how many games go on first".
// Plan name: `gamesAhead(session): (number | null)[]` in src/features/stack/engine.ts, one number per place in
// `session.line` (Fair rotation), null for a player the line doesn't settle (SPEC §4 "Snapshot"); locked pairs and fixed
// matches go on whole. The numbers have to be true: they are checked here against
// the games the engine really puts on, and against `nextGame`, which the organizer's board and the TV show.
import { describe, expect, it } from 'vitest'
import { addMatch, addPlayers, createSession, fillCourts, gamesAhead, nextGame, skipGame } from './engine'
import type { Session, Team } from './types'

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu', 'Mo', 'Ned']

const start = (count: number, more: Partial<Parameters<typeof createSession>[0]> = {}) =>
  fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, count), ...more }))
const nameOf = (s: Session, id: string) => s.players.find((p) => p.id === id)!.name
const team = (s: Session, names: string[]) => names.map((n) => s.players.find((p) => p.name === n)!.id) as Team

/** `{ name: games ahead }`, in line order. */
const ahead = (s: Session) => {
  const list = gamesAhead(s)
  expect(list).toHaveLength(s.line.length)
  return Object.fromEntries(s.line.map((id, i) => [nameOf(s, id), list[i]]))
}

/** What really happens on one court when every game ends and nobody leaves: how many games go on before each one's. */
function played(session: Session): Record<string, number> {
  const line = [...session.line]
  const out = new Map<string, number>()
  let s = session
  for (let turn = 0; out.size < line.length && turn < 10; turn++) {
    s = fillCourts(skipGame(s, s.games.find((g) => g.status === 'playing')!.id))
    const on = s.games.find((g) => g.status === 'playing')!
    for (const id of [...on.teamA, ...on.teamB]) if (line.includes(id) && !out.has(id)) out.set(id, turn)
  }
  return Object.fromEntries(line.map((id) => [nameOf(session, id), out.get(id)!]))
}

describe('gamesAhead: solos, a court at a time (T10.6a)', () => {
  it('doubles: the first four are in the next game, the next four after one, and whoever is left after those', () => {
    const s = start(14)
    expect(ahead(s)).toEqual({ Eli: 0, Fay: 0, Gus: 0, Hal: 0, Ida: 1, Jo: 1, Kit: 1, Lu: 1, Mo: 2, Ned: 2 })
    expect(ahead(s)).toEqual(played(s))
  })

  it('singles: two at a time', () => {
    const s = start(7, { play: 'singles' })
    expect(ahead(s)).toEqual({ Cy: 0, Dee: 0, Eli: 1, Fay: 1, Gus: 2 })
    expect(ahead(s)).toEqual(played(s))
  })

  it('counts games, not courts: two courts change nothing for the same line', () => {
    const s = start(14, { courts: 2 })
    expect(ahead(s)).toEqual({ Ida: 0, Jo: 0, Kit: 0, Lu: 0, Mo: 1, Ned: 1 })
  })

  it('a line too short for a court waits for the next game; an empty line gives nothing', () => {
    expect(ahead(start(7))).toEqual({ Eli: 0, Fay: 0, Gus: 0 })
    expect(ahead(fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben'] })))).toEqual({ Ana: 0, Ben: 0 })
    expect(gamesAhead(start(4))).toEqual([])
  })

  it('works the same in a Winner only session', () => {
    expect(ahead(start(10, { scoring: 'winner' }))).toEqual({ Eli: 0, Fay: 0, Gus: 0, Hal: 0, Ida: 1, Jo: 1 })
  })

  it('doesn’t change the session', () => {
    const s = start(12, { locks: [['Eli', 'Fay']] })
    const before = JSON.stringify(s)
    gamesAhead(s)
    expect(JSON.stringify(s)).toBe(before)
  })
})

describe('gamesAhead: pairs and fixed matches go on whole (T10.6a)', () => {
  it('a pair that doesn’t fit waits a game, and the solo behind it goes on first', () => {
    const s = start(10, { locks: [['Eli', 'Fay'], ['Hal', 'Ida']] })
    expect(ahead(s)).toEqual({ Eli: 0, Fay: 0, Gus: 0, Hal: 1, Ida: 1, Jo: 0 })
    expect(ahead(s)).toEqual(played(s))
  })

  it('a fixed match waits whole, and the solo behind it goes on first', () => {
    const base = start(12)
    const s = addMatch(base, team(base, ['Hal', 'Ida']), team(base, ['Jo', 'Kit']))
    expect(ahead(s)).toEqual({ Eli: 0, Fay: 0, Gus: 0, Hal: 1, Ida: 1, Jo: 1, Kit: 1, Lu: 0 })
    expect(ahead(s)).toEqual(played(s))
  })

  // The waiting players alone can't make up the front solo's court, but the four coming off do: they are back in the
  // line before the court refills.
  it('a solo in front of two pairs is in the next game, as on the board', () => {
    const s = start(9, { locks: [['Fay', 'Gus'], ['Hal', 'Ida']] })
    expect(ahead(s)).toEqual({ Eli: 0, Fay: 0, Gus: 0, Hal: 1, Ida: 1 })
    expect(ahead(s)).toEqual(played(s))
  })

  it('two solos in front of a fixed match are in the next game, as on the board', () => {
    const base = start(10)
    const s = addMatch(base, team(base, ['Eli', 'Ida']), team(base, ['Fay', 'Jo']))
    expect(ahead(s)).toEqual({ Gus: 0, Hal: 0, Eli: 1, Fay: 1, Ida: 1, Jo: 1 })
    expect(ahead(s)).toEqual(played(s))
  })
})

// SPEC §4 "Sides": "a lone solo with only pairs behind it waits until another solo is free".
describe('gamesAhead: a lone solo among locked pairs (T10.6a)', () => {
  const locks: [string, string][] = [['Ana', 'Ben'], ['Cy', 'Dee'], ['Fay', 'Gus']]

  it('has no number, while the pairs around them have theirs', () => {
    // On court: Ana & Ben against Cy & Dee. In line: Eli, then the pair Fay & Gus.
    expect(ahead(start(7, { locks }))).toEqual({ Eli: null, Fay: 0, Gus: 0 })
    expect(ahead(start(5, { locks: locks.slice(0, 2) }))).toEqual({ Eli: null })
  })

  it('gets one once another solo is free', () => {
    const s = start(7, { locks })
    const eli = s.players.find((p) => p.name === 'Eli')!.id
    expect(ahead(s).Eli).toBeNull()
    expect(ahead(addPlayers(s, ['Hal'])).Eli).toBe(0)
    expect(s.line[0]).toBe(eli)
  })
})

describe('gamesAhead and the board’s Next game say the same (T10.6a)', () => {
  const withMatch = () => {
    const base = start(10)
    return addMatch(base, team(base, ['Eli', 'Ida']), team(base, ['Fay', 'Jo']))
  }
  it.each<[string, () => Session]>([
    ['solos', () => start(10)],
    ['singles', () => start(6, { play: 'singles' })],
    ['a pair that doesn’t fit', () => start(10, { locks: [['Eli', 'Fay'], ['Hal', 'Ida']] })],
    ['a solo in front of two pairs', () => start(9, { locks: [['Fay', 'Gus'], ['Hal', 'Ida']] })],
    ['two solos in front of a fixed match', withMatch],
  ])('%s: "in the next game" is told to exactly the waiting players in it', (_label, make) => {
    const s = make()
    const next = nextGame(s)
    expect(next, 'the board shows a next game here').not.toBeNull()
    const inNext = [...next!.teamA, ...next!.teamB]
    const list = gamesAhead(s)
    expect(s.line.filter((_, i) => list[i] === 0)).toEqual(s.line.filter((id) => inNext.includes(id)))
  })
})
