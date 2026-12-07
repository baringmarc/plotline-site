// T9.4 review finding (minor): a Winners stay run lasts only while every winner stays on the court. A winner who
// left (a closing court, no next team) and later plays there again starts a new run, not the old one plus one.
import { describe, expect, it } from 'vitest'
import { createSession, fillCourts, recordScore } from './engine'
import type { Session } from './types'

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal']

describe('Winners stay runs reset when a winner leaves the court (T9.4 review)', () => {
  it('one winner back on the court with new partners has a run of 1, so a win keeps them on', () => {
    let s = fillCourts(createSession({ format: 'winners-split', courts: 1, names: NAMES }))
    const g1 = s.games[0]
    s = recordScore(s, g1.id, 11, 5)
    const [w1, w2] = g1.teamA as unknown as [string, string]
    const g2 = s.games[1]
    expect(g2.status).toBe('playing')
    // Swap the second winner out for someone from the line, as if they had left and come back separately.
    const x = s.line[0]!
    const swap = (t: readonly string[]) => t.map((id) => (id === w2 ? x : id)) as typeof g2.teamA
    const edited: Session = {
      ...s,
      games: s.games.map((g) => (g.id === g2.id ? { ...g, teamA: swap(g.teamA), teamB: swap(g.teamB) } : g)),
      players: s.players.map((p) => (p.id === x ? { ...p, status: 'playing' } : p.id === w2 ? { ...p, status: 'waiting' } : p)),
      line: [w2, ...s.line.slice(1)],
    }
    const g2e = edited.games[1]
    const w1Side = g2e.teamA.includes(w1) ? 'A' : 'B'
    const next = recordScore(edited, g2e.id, w1Side === 'A' ? 11 : 4, w1Side === 'A' ? 4 : 11)
    const g3 = next.games.find((g) => g.status === 'playing' && g.court === 1)
    expect(g3).toBeDefined()
    expect([...g3!.teamA, ...g3!.teamB]).toContain(w1)
  })
})
