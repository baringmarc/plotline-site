// T9.5 review blocker: a locked pair going off, with one solo at the front of the line and a pair behind it, gets
// the pair by default (TASKS T9.5 Do: "the next pair, or the next two solos, come in"; refused only when nobody
// eligible waits). The lone solo keeps its place.
import { describe, expect, it } from 'vitest'
import { createSession, fillCourts, nextIn, replacePlayer } from './engine'
import type { Session } from './types'

const nameOf = (s: Session, id: string) => s.players.find((p) => p.id === id)!.name
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id

function start(): Session {
  // Ana & Ben (locked) vs Cy & Dee on court 1; the line is Eli, then Gus & Hal (locked).
  return fillCourts(
    createSession({
      format: 'fair',
      courts: 1,
      names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Gus', 'Hal'],
      locks: [
        ['Ana', 'Ben'],
        ['Gus', 'Hal'],
      ],
    }),
  )
}

describe('a pair going off with a lone solo at the front and a pair behind (T9.5 review)', () => {
  it('nextIn is the waiting pair', () => {
    const s = start()
    const g = s.games[0]
    expect(nextIn(s, g.id, idOf(s, 'Ana'))!.map((id) => nameOf(s, id)).sort()).toEqual(['Gus', 'Hal'])
  })

  it('replacing by default brings the pair in, and Eli keeps his place at the front', () => {
    const s = start()
    const g = s.games[0]
    const next = replacePlayer(s, g.id, idOf(s, 'Ben'), undefined, 'front')
    const after = next.games.find((x) => x.id === g.id)!
    expect(after.teamA.map((id) => nameOf(next, id)).sort()).toEqual(['Gus', 'Hal'])
    expect(next.line.map((id) => nameOf(next, id))).toEqual(['Ana', 'Ben', 'Eli'])
  })
})
