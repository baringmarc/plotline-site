// T9.6 review (minor): fixed matches came with save version 5, so a save of any older version with a `matches` field is
// refused (SPEC §4 "Saving": nothing the engine could never make). Mine, next to the test-writer's engine.t96.test.ts.
import { describe, expect, it } from 'vitest'
import { addMatch, createSession, deserialize, fillCourts, serialize } from './engine'
import type { Session, Team } from './types'

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo']
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const team = (s: Session, list: string[]) => list.map((n) => idOf(s, n)) as Team

describe('a matches field in a save older than version 5 is refused', () => {
  const save = () => {
    const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES }))
    return JSON.parse(serialize(addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal'])))) as {
      version: number
      session: Record<string, unknown>
    }
  }

  it.each([5, 6])('version %i with the match loads (6 is written since T10.2)', (version) => {
    const d = save()
    d.version = version
    expect(deserialize(JSON.stringify(d))?.matches).toEqual(d.session.matches)
  })

  it('version 3 with the same match is refused', () => {
    const d = save()
    d.version = 3
    expect(deserialize(JSON.stringify(d))).toBeNull()
  })

  it('version 2 (open queue) with the same match is refused', () => {
    const d = save()
    d.version = 2
    d.session.teams = 'open'
    expect(deserialize(JSON.stringify(d))).toBeNull()
  })

  it('version 1 with the same match is refused', () => {
    const d = save()
    d.version = 1
    delete d.session.title
    delete d.session.play
    expect(deserialize(JSON.stringify(d))).toBeNull()
  })
})
