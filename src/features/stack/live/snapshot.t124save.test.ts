// T12.4, the builder's own edge cases: which `save` numbers a page believes, and how it reads a newer page's board.
import { describe, expect, it } from 'vitest'
import { createSession, fillCourts, SESSION_VERSION } from '../engine'
import { buildSnapshot, hostSession, readSnapshot, sessionFromSnapshot } from './snapshot'

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal']
type Loose = Record<string, unknown> & { players: Record<string, unknown>[]; games: Record<string, unknown>[] }
const board = (): Loose =>
  JSON.parse(JSON.stringify(buildSnapshot(fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.map((name) => ({ name, level: 2 as const })) }))))) as Loose

describe('the save number on a board (T12.4)', () => {
  it.each([1, 2, 3, 4, 5])('%i is refused: no page ever sent it, so an old save’s rules never read a board', (save) => {
    expect(readSnapshot(board()), 'as built, it reads').not.toBeNull()
    expect(readSnapshot({ ...board(), save })).toBeNull()
  })

  it('a newer page’s board shows for a player even when its host fields mean something else there, and can’t be hosted from', () => {
    const newer = { ...board(), save: SESSION_VERSION + 1, closing: 'after-midnight', matches: { next: [] } }
    newer.players[0].level = 5
    newer.games[0].order = 'as-it-comes'
    const read = readSnapshot(newer)!
    expect(read.players).toEqual(NAMES.map((name, i) => ({ id: `p${i + 1}`, name, status: i < 4 ? 'playing' : 'waiting' })))
    for (const field of ['save', 'closing', 'matches']) expect(read).not.toHaveProperty(field)
    expect(read.games[0]).not.toHaveProperty('order')
    expect(hostSession(read)).toBeNull()
    expect(sessionFromSnapshot(read).line).toEqual(['p5', 'p6', 'p7', 'p8'])
  })
})
