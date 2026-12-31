// T12.5, edges found while building (SPEC §4 "Several hosts"): the same replacement or level on both devices, and
// names that leave and come back.
import { describe, expect, it } from 'vitest'
import { addPlayers, createSession, fillCourts, recordScore, removePlayer, replacePlayer, serialize, setLevel } from '../engine'
import type { Level, Session } from '../types'
import { applyAgain, findPlayer, isIn, type Change, type IdOf } from './changes'

const T0 = Date.parse('2026-12-30T20:00:00+08:00')
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu']
const twelve = () => fillCourts(createSession({ format: 'fair', courts: 2, names: NAMES }), T0)
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name && p.status !== 'removed')!.id
const change = (from: Session, fn: (s: Session, id: IdOf) => Session): Change => ({ from, run: (s, id) => fillCourts(fn(s, id), T0) })
const same: IdOf = (id) => id
const replaces = (from: Session, out: string, comesIn: string, to: 'front' | 'out') =>
  change(from, (s, id) => replacePlayer(s, id('g1'), id(idOf(from, out)), id(idOf(from, comesIn)), to))
const ran = (c: Change) => ('run' in c ? c.run(c.from, same) : c.back)

describe('a player replaced on both devices (T12.5)', () => {
  it.each(['front', 'out'] as const)('by the same player, to the %s: it is there once, and fits as done', (to) => {
    const base = twelve()
    const mine = replaces(base, 'Ana', 'Ida', to)
    const there = ran(mine)
    expect(isIn(mine, there)).toBe(true)
    expect(serialize(applyAgain(mine, there)!)).toBe(serialize(there))
  })

  it('by two different players: the second doesn’t fit', () => {
    const base = twelve()
    const mine = replaces(base, 'Ana', 'Jo', 'out')
    const there = ran(replaces(base, 'Ana', 'Ida', 'out'))
    expect(isIn(mine, there)).toBe(false)
    expect(applyAgain(mine, there)).toBeNull()
  })

  it('on two courts: both are made', () => {
    const base = twelve()
    const mine = replaces(base, 'Ana', 'Ida', 'out')
    const there = ran(change(base, (s, id) => replacePlayer(s, id('g2'), id(idOf(base, 'Eli')), id(idOf(base, 'Jo')), 'out')))
    const both = applyAgain(mine, there)!
    const on = both.games.filter((g) => g.status === 'playing').map((g) => [...g.teamA, ...g.teamB].map((p) => both.players.find((x) => x.id === p)!.name))
    expect(on[0]).toContain('Ida')
    expect(on[1]).toContain('Jo')
  })
})

describe('a level set on both devices (T12.5)', () => {
  const sets = (from: Session, level: Level) => change(from, (s, id) => setLevel(s, id(idOf(from, 'Ida')), level))
  it('the same one is there already; another one is set on top', () => {
    const base = twelve()
    const there = ran(sets(base, 2))
    expect(isIn(sets(base, 2), there)).toBe(true)
    const after = applyAgain(sets(base, 3), there)!
    expect(after.players.find((p) => p.name === 'Ida')!.level).toBe(3)
  })
})

describe('findPlayer (T12.5)', () => {
  it('finds a player by name, whatever the capitals, and never one who left', () => {
    const base = twelve()
    const left = removePlayer(base, idOf(base, 'Lu'))
    expect(findPlayer(base, idOf(base, 'Lu'), left)).toBeUndefined()
    const back = addPlayers(left, ['LU'])
    expect(findPlayer(base, idOf(base, 'Lu'), back)).toMatchObject({ name: 'LU' })
    expect(findPlayer(base, 'p99', back)).toBeUndefined()
  })
})

describe('a change that comes to nothing on the newest board (T12.5)', () => {
  it('is dropped, not kept as if it were made', () => {
    const base = fillCourts(createSession({ format: 'round-robin', courts: 1, pairs: [['Ana', 'Ben'], ['Cy', 'Dee']] }), T0)
    const scored = change(base, (s, id) => recordScore(s, id('g1'), 11, 7, T0))
    // The board has the very same game scored another way.
    const there = fillCourts(recordScore(base, 'g1', 7, 11, T0), T0)
    expect(applyAgain(scored, there)).toBeNull()
  })
})
