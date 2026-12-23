// T10.6a review: whatever pairs and fixed matches wait in the line, a phone can read the board the organizer publishes,
// and the numbers it shows are the games that really go on first.
import { describe, expect, it } from 'vitest'
import { addMatch, createSession, fillCourts, gamesAhead, lockPair, matchCandidates, nextGame, skipGame, timeOut } from '../engine'
import type { Session, Team } from '../types'
import { buildSnapshot, readSnapshot } from './snapshot'
import { whereIs } from './whereIs'

const NAMES = Array.from({ length: 24 }, (_, i) => `P${i + 1}`)
const id = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id

/** The first player of `line` with `ahead`, as the player's phone sees them. */
const onPhone = (s: Session, playerId: string) => whereIs(s, playerId, readSnapshot(buildSnapshot(s))?.ahead)

describe('a lone solo among locked pairs (T10.6a review)', () => {
  const locks: [string, string][] = [['P1', 'P2'], ['P3', 'P4']]
  it('has a place and no number, since only pairs can go on, and the board still reads', () => {
    const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 5), locks }))
    expect(gamesAhead(s)).toEqual([null])
    expect(readSnapshot(buildSnapshot(s))).not.toBeNull()
    expect(onPhone(s, id(s, 'P5'))).toEqual({ kind: 'line', place: 1, ahead: null })
  })

  it('gets a number when a solo on another court will come off', () => {
    // Court 1 holds two pairs, court 2 two solos and a pair: once court 2 ends there are three solos.
    const s = fillCourts(createSession({ format: 'fair', courts: 2, names: NAMES.slice(0, 9), locks }))
    expect(s.line).toHaveLength(1)
    expect(gamesAhead(s)[0]).toEqual(expect.any(Number))
    expect(readSnapshot(buildSnapshot(s))).not.toBeNull()
  })
})

describe('any Fair rotation line (T10.6a review)', () => {
  it('publishes a board that reads back, with 0 for exactly the waiting players in the next game', () => {
    // A fixed sequence, so a failure repeats.
    let seed = 7
    const rnd = (n: number) => (seed = (seed * 16807) % 2147483647) % n
    let nulls = 0
    let sent = 0
    for (let run = 0; run < 150; run++) {
      const singles = run % 5 === 4
      // Now and then everyone but one is in a pair, so that one can't go on.
      const names = NAMES.slice(0, run % 5 === 3 ? 5 + 2 * rnd(6) : 5 + rnd(18))
      const locks = run % 5 === 3 ? names.slice(1).flatMap((n, i, all): [string, string][] => (i % 2 === 0 ? [[n, all[i + 1]]] : [])) : []
      let s = fillCourts(createSession({ format: 'fair', courts: 1 + rnd(4), names, locks, ...(singles ? { play: 'singles' } : {}) }))
      for (let step = 0; step < 6; step++) {
        const free = s.line.filter((x) => s.players.find((p) => p.id === x)!.partner === undefined && !s.matches?.some((m) => [...m.teamA, ...m.teamB].includes(x)))
        const what = rnd(5)
        if (!singles && what <= 1 && free.length >= 2) s = lockPair(s, free[0], free[free.length - 1])
        else if (what === 2 && s.line.length > 1) s = timeOut(s, s.line[rnd(s.line.length)])
        else if (what === 3 && !singles) {
          const sides = matchCandidates(s).filter((x) => x.length === 1)
          if (sides.length >= 4) s = addMatch(s, [sides[0][0], sides[1][0]] as Team, [sides[2][0], sides[3][0]] as Team)
        }
        const on = s.games.filter((g) => g.status === 'playing')
        s = fillCourts(on.length > 0 ? skipGame(s, on[rnd(on.length)].id) : s)
        const label = `run ${run}, step ${step}`
        const read = readSnapshot(buildSnapshot(s))
        expect(read, label).not.toBeNull()
        if (read!.ahead) sent++
        const ahead = gamesAhead(s)
        if (ahead.includes(null)) nulls++
        expect(s.line.map((x) => onPhone(s, x)), label).toEqual(ahead.map((n, i) => ({ kind: 'line', place: i + 1, ahead: n })))
        const next = nextGame(s)
        if (next) {
          const inNext = [...next.teamA, ...next.teamB]
          expect(s.line.filter((_, i) => ahead[i] === 0), label).toEqual(s.line.filter((x) => inNext.includes(x)))
        }
      }
    }
    // The runs do reach the cases this is about.
    expect(sent).toBeGreaterThan(20)
    expect(nulls).toBeGreaterThan(5)
  })
})
