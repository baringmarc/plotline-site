// T12.5 Several hosts on one live session: a change made on one host's board, applied again on another's (TASKS.md
// Milestone 12; SPEC §4 "Several hosts", "A change made here and not published yet").
// Do: "A change made here that wasn't published yet is applied again on top of the newest board; if it no longer fits
// (that game was already scored), it is dropped". Watch out: "game and player ids are counted from the list's length, so
// two devices can give the same id to different games or players … or a score lands on the wrong court".
// SPEC: "The game it was for is found by its court and its players, and a player by name, never by the id alone".
//
// Plan names (live/changes.ts): `IdOf`, `Change` = { from, run(s, id), text? } (an action, `run` fills the courts too) or
// { from, back, text? } (an undo); `applyAgain(change, onto)`: the session, or null when it no longer fits;
// `isSameGame(a, g, b, h)`. An id with nobody behind it throws a StackError.
// What is told and what isn't, when a change is dropped, is the publisher's: publisher.hosts.t125.test.ts.
import { describe, expect, it } from 'vitest'
import {
  StackError,
  addCourt,
  addMatch,
  addPlayers,
  backInLine,
  cancelMatch,
  closeCourt,
  createSession,
  fillCourts,
  gameWinner,
  lockPair,
  recordScore,
  recordWinner,
  removePlayer,
  replacePlayer,
  serialize,
  setLevel,
  skipGame,
  timeOut,
  unlockPair,
} from '../engine'
import type { Format, Game, Play, Scoring, Session, Team } from '../types'
import { applyAgain, isSameGame, type Change, type IdOf } from './changes'

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu', 'Mo', 'Ned', 'Oli', 'Pia', 'Quin', 'Ray', 'Sol', 'Tom']
/** Times on the night of 30 December in Manila (UTC+8), late enough to run past midnight there. */
const T0 = Date.parse('2026-12-30T23:40:00+08:00')
const T1 = Date.parse('2026-12-30T23:58:00+08:00')
const T2 = Date.parse('2026-12-31T00:13:00+08:00')

type Do = (s: Session, now: number, id: IdOf) => Session
const same: IdOf = (id) => id

/** The change as the page makes it: the action and the courts filled after it, at `now`. */
const change = (from: Session, fn: Do, now = T1, text?: string): Change => ({ from, run: (s, id) => fillCourts(fn(s, now, id), now), text })
/** What the change made of the board it was made on. */
const done = (from: Session, fn: Do, now = T1) => fillCourts(fn(from, now, same), now)

const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name && p.status !== 'removed')!.id
const nameOf = (s: Session, id: string) => s.players.find((p) => p.id === id)!.name
const team = (s: Session, ...names: string[]) => names.map((n) => idOf(s, n)) as Team
const playing = (s: Session, court: number) => s.games.find((g) => g.status === 'playing' && g.court === court)!
const names = (s: Session, ids: readonly string[]) => ids.map((id) => nameOf(s, id)).sort()
/** Who is on court `court`, both teams. */
const four = (s: Session, court: number) => names(s, [...playing(s, court).teamA, ...playing(s, court).teamB])

/** Two sessions are the same one: the same saved text, said field by field when they aren't. */
function expectSame(got: Session | null, want: Session) {
  expect(got).not.toBeNull()
  if (serialize(got!) !== serialize(want)) expect(JSON.parse(serialize(got!))).toEqual(JSON.parse(serialize(want)))
}

/** Ends the game with this id for team A or B, however the session keeps results. */
const wins =
  (game: string, side: 'A' | 'B' = 'A', loser = 7): Do =>
  (s, now, id) =>
    s.scoring === 'winner' ? recordWinner(s, id(game), side, now) : recordScore(s, id(game), side === 'A' ? 11 : loser, side === 'A' ? loser : 11, now)

type Start = Partial<Parameters<typeof createSession>[0]>
const start = (count: number, more: Start = {}) => fillCourts(createSession({ format: 'fair', courts: 2, names: NAMES.slice(0, count), ...more }), T0)
/** 2 courts: g1 Ana & Cy v Ben & Dee, g2 Eli & Gus v Fay & Hal; Ida, Jo, Kit and Lu wait. */
const twelve = (more: Start = {}) => start(12, more)

/** The same board with every player and game under another id: what the names and the courts say is all that's left. */
function renumbered(s: Session): Session {
  const reversed = (ids: string[]) => new Map(ids.map((id, i) => [id, ids[ids.length - 1 - i]]))
  const p = reversed(s.players.map((x) => x.id))
  const g = reversed(s.games.map((x) => x.id))
  const text = (key: string, v: unknown) => (typeof v === 'string' && key !== 'name' && key !== 'title' ? (p.get(v) ?? g.get(v) ?? v) : v)
  return (JSON.parse(serialize(s), text) as { session: Session }).session
}

/** Every format in each play it's offered in, with points and with the winner only. */
const COMBOS: [Format, Play][] = [
  ['fair', 'doubles'],
  ['fair', 'singles'],
  ['winners-split', 'doubles'],
  ['americano', 'doubles'],
  ['americano', 'singles'],
  ['round-robin', 'doubles'],
  ['round-robin', 'singles'],
  ['mexicano', 'doubles'],
  ['mexicano', 'singles'],
  ['skill-groups', 'doubles'],
  ['skill-groups', 'singles'],
  ['winners-losers', 'doubles'],
  ['winners-losers', 'singles'],
]
const SETUPS = COMBOS.flatMap(([format, play]) => (['points', 'winner'] as const).map((scoring): [Format, Play, Scoring] => [format, play, scoring]))

// ---------- isSameGame ----------

describe('isSameGame (T12.5)', () => {
  it.each<[string, (s: Session) => Session]>([
    ['still on', (s) => addPlayers(s, ['Mo'])],
    ['scored', (s) => done(s, wins('g1'))],
    ['ended with no score', (s) => fillCourts(skipGame(s, 'g1'), T1)],
    ['cancelled, since a player left', (s) => fillCourts(removePlayer(s, idOf(s, 'Ana')), T1)],
  ])('a game is the same one on the other board when it is %s there', (_label, there) => {
    const here = twelve()
    const board = there(here)
    expect(isSameGame(here, here.games[0], board, board.games[0])).toBe(true)
    expect(isSameGame(board, board.games[0], here, here.games[0])).toBe(true)
    for (const other of board.games.slice(1)) expect(isSameGame(here, here.games[0], board, other), other.id).toBe(false)
  })

  it('one id and one start time, on two courts, with the very same players: two games', () => {
    // Both hosts scored at the same millisecond, on two courts: each filled its own from the front of the same line.
    const here = done(twelve(), wins('g1'))
    const there = done(twelve(), wins('g2'))
    const [g, h] = [playing(here, 1), playing(there, 2)]
    expect([g.id, g.startedAt, four(here, 1)]).toEqual([h.id, h.startedAt, four(there, 2)])
    expect(isSameGame(here, g, there, h)).toBe(false)
  })

  it('one id, one court and one start time, with different players: two games', () => {
    const base = twelve()
    // Here Ida took a break first, so she isn't in the game that followed.
    const here = done(done(base, (s, _, id) => timeOut(s, id(idOf(base, 'Ida')))), wins('g1'))
    const there = done(base, wins('g1'))
    const [g, h] = [playing(here, 1), playing(there, 1)]
    expect([g.id, g.court, g.startedAt]).toEqual([h.id, h.court, h.startedAt])
    expect(four(here, 1)).not.toEqual(four(there, 1))
    expect(isSameGame(here, g, there, h)).toBe(false)
  })

  it('the same in singles', () => {
    const here = done(start(6, { play: 'singles' }), wins('g1'))
    const there = done(start(6, { play: 'singles' }), wins('g2'))
    expect(playing(here, 1).id).toBe(playing(there, 2).id)
    expect(isSameGame(here, playing(here, 1), there, playing(there, 2))).toBe(false)
    expect(isSameGame(here, playing(here, 2), there, there.games[1])).toBe(true)
  })

  it('under other ids it is still the same game: it goes by the court and the names', () => {
    const here = done(done(twelve(), wins('g1')), wins('g2'), T2)
    const there = renumbered(here)
    expect(there.games.map((g) => g.id)).toEqual(['g4', 'g3', 'g2', 'g1'])
    here.games.forEach((g, i) => {
      expect(there.games.map((h) => isSameGame(here, g, there, h)), `game ${i + 1}`).toEqual(here.games.map((_, j) => i === j))
    })
  })

  it.each<[string, number | undefined]>([
    ['with start times', T0],
    ['with none, in a session from before them', undefined],
  ])('two games in a row between the same players on one court are two games (%s)', (_label, now) => {
    const before = fillCourts(createSession({ format: 'fair', play: 'singles', courts: 1, names: ['Ana', 'Ben'] }), now)
    const next = now === undefined ? undefined : T1
    const after = fillCourts(recordScore(before, 'g1', 11, 7, next), next)
    expect(after.games.map((g) => [g.court, names(after, g.teamA), names(after, g.teamB)])).toEqual([
      [1, ['Ana'], ['Ben']],
      [1, ['Ana'], ['Ben']],
    ])
    const [first, second] = after.games
    expect(isSameGame(before, before.games[0], after, first)).toBe(true)
    expect(isSameGame(before, before.games[0], after, second)).toBe(false)
    expect(isSameGame(after, second, before, before.games[0])).toBe(false)
    expect(isSameGame(after, first, after, second)).toBe(false)
  })

  it('a game both hosts put on, each at its own moment, is one game', () => {
    // Both scored the game before it, a few seconds apart, and got the same four from the same line.
    const here = done(twelve(), wins('g1'), T1 + 4_000)
    const there = done(twelve(), wins('g1'), T1)
    expect(four(here, 1)).toEqual(four(there, 1))
    expect(isSameGame(here, playing(here, 1), there, playing(there, 1))).toBe(true)
  })

  // SPEC: "When the same players met on that court more than once, it is the game that started at the same moment, else the
  // same meeting (their second there is the second), so a late result never lands on a rematch."
  it('the same players again and again, each host’s games at their own moments: their second there is the second', () => {
    const base = start(2, { play: 'singles', courts: 1 })
    const here = done(base, wins('g1'), T1 + 4_000)
    const there = done(done(base, wins('g1'), T1), wins('g2'), T2)
    expect(there.games.map((g) => [g.startedAt, four(there, 1)])).toEqual([T0, T1, T2].map((at) => [at, ['Ana', 'Ben']]))
    here.games.forEach((g, i) => {
      expect(there.games.map((h) => isSameGame(here, g, there, h)), `meeting ${i + 1}`).toEqual(there.games.map((_, j) => i === j))
    })
  })

  it('a game that started at the same moment is the same one, though they had met there once more here', () => {
    const base = start(2, { play: 'singles', courts: 1 })
    // Here they finished two games by T2, there one: both hosts put the next one on at that moment.
    const here = done(done(base, wins('g1'), T1), wins('g2'), T2)
    const there = done(base, wins('g1'), T2)
    expect([playing(here, 1).id, playing(there, 1).id]).toEqual(['g3', 'g2'])
    expect(isSameGame(here, playing(here, 1), there, playing(there, 1))).toBe(true)
    expect(isSameGame(there, playing(there, 1), here, playing(here, 1))).toBe(true)
    expect(isSameGame(here, playing(here, 1), there, there.games[0])).toBe(false)
  })

  it('a player replaced mid-game leaves it the same game, on either side', () => {
    const before = twelve()
    const after = replacePlayer(before, 'g1', idOf(before, 'Ana'), idOf(before, 'Ida'), 'out')
    expect(four(after, 1)).toEqual(['Ben', 'Cy', 'Dee', 'Ida'])
    expect(isSameGame(before, before.games[0], after, after.games[0])).toBe(true)
    expect(isSameGame(after, after.games[0], before, before.games[0])).toBe(true)
    expect(isSameGame(before, before.games[1], after, after.games[0])).toBe(false)
  })
})

// ---------- applyAgain: results ----------

describe('applyAgain: scores on two courts at the same moment, both kept (T12.5)', () => {
  it.each(SETUPS)('%s, %s, %s', (format, play, scoring) => {
    const base = start(14, { format, play, scoring })
    const theirs = done(base, wins('g2', 'B', 9))
    const mine = change(base, wins('g1'))
    const both = applyAgain(mine, theirs)
    // The other host's board, with ours on top: theirs stands, and the courts fill from their line.
    expectSame(both, done(theirs, wins('g1')))
    expect(both!.games.slice(0, 2).map(gameWinner)).toEqual(['A', 'B'])
  })

  it('it leaves both boards as they were', () => {
    const base = twelve()
    const theirs = done(base, wins('g2'))
    const before = [serialize(base), serialize(theirs)]
    applyAgain(change(base, wins('g1')), theirs)
    expect([serialize(base), serialize(theirs)]).toEqual(before)
  })

  it('with pairs, levels, a fixed match and a closing court', () => {
    let base = start(20, { courts: 3 })
    base = lockPair(base, idOf(base, 'Mo'), idOf(base, 'Oli'))
    base = addMatch(base, team(base, 'Quin', 'Sol'), team(base, 'Ray', 'Tom'))
    base = setLevel(closeCourt(base, 2), idOf(base, 'Pia'), 3)
    // Theirs puts the locked pair on court 1; ours ends the game on the closing court, then the one on court 3.
    const theirs = done(base, wins('g1'))
    const once = applyAgain(change(base, wins('g2', 'B')), theirs)
    expectSame(once, done(theirs, wins('g2', 'B')))
    expect(once!.closed).toEqual([2])
    const twice = applyAgain(change(base, wins('g3')), once!)
    expectSame(twice, done(once!, wins('g3')))
    // The fixed match went on as it was picked.
    expect([names(twice!, playing(twice!, 3).teamA), names(twice!, playing(twice!, 3).teamB)]).toEqual([
      ['Quin', 'Sol'],
      ['Ray', 'Tom'],
    ])
  })
})

describe('applyAgain: the same game twice (T12.5)', () => {
  it.each(SETUPS)('%s, %s, %s: a game that has ended takes no second result', (format, play, scoring) => {
    const base = start(14, { format, play, scoring })
    const theirs = done(base, wins('g1', 'A'))
    expect(applyAgain(change(base, wins('g1', 'B')), theirs)).toBeNull()
    expect(applyAgain(change(base, wins('g1', 'A')), theirs)).toBeNull()
  })

  it.each<[string, Do]>([
    ['they kept no score', (s) => skipGame(s, 'g1')],
    ['a player left, which cancelled it', (s) => removePlayer(s, idOf(s, 'Dee'))],
  ])('nor when %s', (_label, theirs) => {
    const base = twelve()
    expect(applyAgain(change(base, wins('g1')), done(base, theirs))).toBeNull()
  })

  it.each(COMBOS)('%s, %s, nobody waiting: it never lands on the game the same players went on to', (format, play) => {
    const base = start(play === 'singles' ? 2 : 4, { format, play, courts: 1 })
    const theirs = done(base, wins('g1'))
    expect(theirs.games).toHaveLength(2)
    expect(four(theirs, 1)).toEqual(four(base, 1))
    expect(applyAgain(change(base, wins('g1')), theirs)).toBeNull()
  })
})

describe('applyAgain: the same players met on that court more than once (T12.5)', () => {
  it.each<[string, Start, number]>([
    ['singles', { play: 'singles' }, 2],
    ['doubles', {}, 4],
    ['Winner only', { scoring: 'winner' }, 4],
  ])('%s: a late result for their second game counts while that one is on, and never for their third', (_label, more, count) => {
    const base = start(count, { courts: 1, ...more })
    const here = done(base, wins('g1'), T1 + 4_000)
    const second = change(here, wins('g2', 'B', 5), T2)
    const there = done(base, wins('g1'), T1)
    expectSame(applyAgain(second, there), done(there, wins('g2', 'B', 5), T2))
    const later = done(there, wins('g2', 'A'), T2)
    expect(four(later, 1)).toEqual(four(here, 1))
    expect(applyAgain(second, later)).toBeNull()
    expect(applyAgain(change(base, wins('g1')), later)).toBeNull()
  })
})

describe('applyAgain: one id for two games (T12.5)', () => {
  it.each<[string, Start, number]>([
    ['doubles', {}, 12],
    ['singles', { play: 'singles' }, 6],
    ['Winner only', { scoring: 'winner' }, 12],
  ])('%s: a result for the game that followed ours never lands on the other court', (_label, more, count) => {
    const base = start(count, more)
    const here = done(base, wins('g1'))
    const theirs = done(base, wins('g2'))
    expect(playing(here, 1).id).toBe('g3')
    expect(playing(theirs, 2).id).toBe('g3')
    const merged = applyAgain(change(base, wins('g1')), theirs)!
    // On court 1 there is another game now, with the players next in their line: ours went on there and is gone.
    const g3 = change(here, wins('g3'), T2)
    expect(applyAgain(g3, merged)).toBeNull()
    expect(applyAgain(g3, theirs)).toBeNull()
  })

  it.each<[string, Do]>([
    ['No score', (s, _now, id) => skipGame(s, id('g3'))],
    ['a replacement', (s, _now, id) => replacePlayer(s, id('g3'), id('p9'), undefined, 'front')],
  ])('%s doesn’t either', (_label, fn) => {
    const base = twelve()
    const here = done(base, wins('g1'))
    const merged = applyAgain(change(base, wins('g1')), done(base, wins('g2')))!
    expect(applyAgain(change(here, fn, T2), merged)).toBeNull()
  })

  it('a game that kept its players but got another id is found: here g3 is there under another number', () => {
    const base = twelve()
    const here = done(base, wins('g1'))
    const there = renumbered(here)
    const id = playing(there, 1).id
    expect(id).not.toBe('g3')
    expectSame(applyAgain(change(here, wins('g3', 'B'), T2), there), done(there, wins(id, 'B'), T2))
  })
})

describe('applyAgain: a result goes to the side that won it (T12.5)', () => {
  /** Who won the game, by name. */
  const winners = (s: Session, g: Game) => names(s, gameWinner(g) === 'A' ? g.teamA : g.teamB)

  it('Mexicano singles: each host scored the first game its own way, so the next one has its sides the other way round', () => {
    const base = start(2, { format: 'mexicano', play: 'singles', courts: 1 })
    const theirs = done(base, wins('g1', 'A'))
    const here = done(base, wins('g1', 'B'))
    expect(names(theirs, playing(theirs, 1).teamA)).toEqual(['Ana'])
    expect(names(here, playing(here, 1).teamA)).toEqual(['Ben'])
    // Ben won the second game here. Kept or not, it is never Ana's.
    const again = applyAgain(change(here, wins('g2', 'A', 5), T2), theirs)
    if (again) expect(winners(again, again.games[1])).toEqual(['Ben'])
    else expect(again).toBeNull()
  })

  it('Mexicano doubles: the same four on the same court with other partners is no place for it', () => {
    const base = start(5, { format: 'mexicano', courts: 1 })
    const theirs = done(base, wins('g1', 'A'))
    const here = done(base, wins('g1', 'B', 2))
    expect(four(here, 1)).toEqual(four(theirs, 1))
    expect(names(here, playing(here, 1).teamA)).toEqual(['Ben', 'Dee'])
    expect([names(theirs, playing(theirs, 1).teamA), names(theirs, playing(theirs, 1).teamB)]).toEqual([
      ['Ana', 'Ben'],
      ['Dee', 'Eli'],
    ])
    expect(applyAgain(change(here, wins('g2', 'A', 5), T2), theirs)).toBeNull()
  })

  it('a player replaced meanwhile: the score counts for who is on court now', () => {
    const base = twelve()
    const theirs = done(base, (s) => replacePlayer(s, 'g1', idOf(s, 'Ana'), idOf(s, 'Ida'), 'out'))
    const both = applyAgain(change(base, wins('g1')), theirs)
    expectSame(both, done(theirs, wins('g1')))
    expect(winners(both!, both!.games[0])).toEqual(['Cy', 'Ida'])
  })
})

// ---------- applyAgain: players ----------

describe('applyAgain: one id for two players (T12.5)', () => {
  /** Here: Mo is added (p13). There: Nia is (p13 as well). */
  const base = twelve()
  const here = done(base, (s) => addPlayers(s, ['Mo']))
  const theirs = done(base, (s) => addPlayers(s, ['Nia']))
  const merged = applyAgain(change(base, (s) => addPlayers(s, ['Mo'])), theirs)!
  const mo = idOf(here, 'Mo')

  it('both are on the board, each once', () => {
    expect(mo).toBe(idOf(theirs, 'Nia'))
    expect(merged.players.slice(12).map((p) => p.name)).toEqual(['Nia', 'Mo'])
    expect(merged.line.map((id) => nameOf(merged, id)).slice(-2)).toEqual(['Nia', 'Mo'])
  })

  const lu = idOf(base, 'Lu')
  const [ida, jo, kit] = ['Ida', 'Jo', 'Kit'].map((n) => idOf(base, n))
  it.each<[string, Do, (s: Session) => Session]>([
    ['a break', (s, _, id) => timeOut(s, id(mo)), (s) => timeOut(s, idOf(s, 'Mo'))],
    ['leaving', (s, _, id) => removePlayer(s, id(mo)), (s) => removePlayer(s, idOf(s, 'Mo'))],
    ['a level', (s, _, id) => setLevel(s, id(mo), 3), (s) => setLevel(s, idOf(s, 'Mo'), 3)],
    ['a pair', (s, _, id) => lockPair(s, id(lu), id(mo)), (s) => lockPair(s, lu, idOf(s, 'Mo'))],
    ['a replacement', (s, _, id) => replacePlayer(s, id('g1'), id('p1'), id(mo), 'front'), (s) => replacePlayer(s, 'g1', 'p1', idOf(s, 'Mo'), 'front')],
    [
      'a fixed match',
      (s, _, id) => addMatch(s, [id(ida), id(mo)], [id(jo), id(kit)]),
      (s) => addMatch(s, team(s, 'Ida', 'Mo'), team(s, 'Jo', 'Kit')),
    ],
  ])('%s is for the player it was made for, not the one with the id', (_label, fn, want) => {
    const again = applyAgain(change(here, fn, T2), merged)
    expectSame(again, fillCourts(want(merged), T2))
    const before = merged.players.find((p) => p.name === 'Nia')
    expect(again!.players.find((p) => p.name === 'Nia')).toEqual(before)
  })

  it('Unlock, Cancel match and Back in line too', () => {
    const paired = lockPair(here, lu, mo)
    const theirPair = lockPair(merged, lu, idOf(merged, 'Mo'))
    expectSame(applyAgain(change(paired, (s, _, id) => unlockPair(s, id(mo))), theirPair), done(theirPair, (s) => unlockPair(s, idOf(s, 'Mo'))))
    const matched = addMatch(here, [mo, ida], [jo, kit])
    const theirMatch = addMatch(merged, team(merged, 'Mo', 'Ida'), team(merged, 'Jo', 'Kit'))
    expectSame(applyAgain(change(matched, (s, _, id) => cancelMatch(s, id(mo))), theirMatch), done(theirMatch, (s) => cancelMatch(s, idOf(s, 'Mo'))))
    const resting = timeOut(here, mo)
    const theirRest = timeOut(merged, idOf(merged, 'Mo'))
    expectSame(applyAgain(change(resting, (s, _, id) => backInLine(s, id(mo))), theirRest), done(theirRest, (s) => backInLine(s, idOf(s, 'Mo'))))
  })

  it('someone who left and came back under the same name: the one who is here now', () => {
    const left = done(base, (s) => removePlayer(s, ida))
    const back = done(left, (s) => addPlayers(s, ['Ida']))
    const now = idOf(back, 'Ida')
    expect(now).not.toBe(ida)
    const other = done(back, (s) => addPlayers(s, ['Nia']))
    const again = applyAgain(change(back, (s, _, id) => timeOut(s, id(now))), other)
    expectSame(again, done(other, (s) => timeOut(s, now)))
    expect(again!.players.find((p) => p.id === now)!.status).toBe('out')
  })
})

describe('applyAgain: a player no longer where the change needs them (T12.5)', () => {
  const base = twelve()
  const id = (name: string) => idOf(base, name)
  it.each<[string, Do, Do]>([
    ['a break, once they have left', (s) => removePlayer(s, id('Ida')), (s, _, to) => timeOut(s, to(id('Ida')))],
    ['a break, once they are on court', wins('g1'), (s, _, to) => timeOut(s, to(id('Ida')))],
    ['a pair, with one on court', wins('g1'), (s, _, to) => lockPair(s, to(id('Ida')), to(id('Kit')))],
    ['a fixed match, with one on a break', (s) => timeOut(s, id('Lu')), (s, _, to) => addMatch(s, [to(id('Ida')), to(id('Jo'))], [to(id('Kit')), to(id('Lu'))])],
    ['coming in for someone, once they are on court', wins('g2'), (s, _, to) => replacePlayer(s, to('g1'), to(id('Ana')), to(id('Ida')), 'front')],
    ['going off, once somebody else came in for them', (s) => replacePlayer(s, 'g1', id('Ana'), id('Ida'), 'out'), (s, _, to) => replacePlayer(s, to('g1'), to(id('Ana')), to(id('Jo')), 'front')],
    ['the last open court closed, once they closed the other', (s) => closeCourt(s, 1), (s) => closeCourt(s, 2)],
  ])('%s: it no longer fits', (_label, theirs, mine) => {
    expect(applyAgain(change(base, mine), done(base, theirs))).toBeNull()
  })
})

// ---------- applyAgain: what the board has already ----------

describe('applyAgain: both hosts did the same, and the board has it once (T12.5)', () => {
  const free = () => start(6)
  /** Court 1 of 2 closed before anyone went on. */
  const reopened = () => fillCourts(closeCourt(createSession({ format: 'fair', courts: 2, names: NAMES.slice(0, 12) }), 1), T0)
  it.each<[string, () => Session, Do]>([
    ['a player added', twelve, (s) => addPlayers(s, ['Mo'])],
    ['the next court opened', twelve, (s) => addCourt(s)],
    ['the closed court opened again', reopened, (s) => addCourt(s)],
    ['a free court closed', free, (s) => closeCourt(s, 2)],
    ['a busy court closed', twelve, (s) => closeCourt(s, 2)],
  ])('%s', (_label, base, fn) => {
    const from = base()
    const theirs = done(from, fn, T1)
    // Half a second later, on the board they hadn't heard about yet.
    const again = applyAgain(change(from, fn, T1 + 500), theirs)
    expectSame(again ?? theirs, theirs)
  })

  it('a player each host typed their own way is there once', () => {
    const base = twelve()
    const theirs = done(base, (s) => addPlayers(s, ['Mo']))
    expectSame(applyAgain(change(base, (s) => addPlayers(s, [' mo '])), theirs) ?? theirs, theirs)
  })

  it('two names added, one of them there already: the other goes in', () => {
    const base = twelve()
    const theirs = done(base, (s) => addPlayers(s, ['Mo']))
    const both = applyAgain(change(base, (s) => addPlayers(s, ['Mo', 'Ned'])), theirs)
    expectSame(both, done(theirs, (s) => addPlayers(s, ['Ned'])))
  })

  it('two courts opened here, one of them there already: two are open more, not three', () => {
    const base = start(20)
    const here = done(base, (s) => addCourt(s))
    const theirs = done(base, (s) => addCourt(s), T1 + 200)
    const once = applyAgain(change(base, (s) => addCourt(s)), theirs) ?? theirs
    expectSame(once, theirs)
    const twice = applyAgain(change(here, (s) => addCourt(s), T2), once)
    expectSame(twice, done(theirs, (s) => addCourt(s), T2))
    expect(twice!.courts).toBe(4)
  })
})

// ---------- applyAgain: undo, and the ids ----------

describe('applyAgain: an undo (T12.5)', () => {
  it('fits no board another host has changed', () => {
    const base = twelve()
    const scored = done(base, wins('g1'))
    const undo: Change = { from: scored, back: base, text: 'Undone' }
    expect(applyAgain(undo, done(scored, (s) => addPlayers(s, ['Mo'])))).toBeNull()
    expect(applyAgain(undo, done(base, wins('g2')))).toBeNull()
  })
})

describe('applyAgain: the ids a change is given (T12.5)', () => {
  const base = twelve()
  const here = done(base, (s) => addPlayers(s, ['Mo']))
  const theirs = done(base, (s) => addPlayers(s, ['Nia', 'Mo']))

  it('are those of the board it is applied to', () => {
    let given: string[] = []
    const run = (s: Session, id: IdOf) => {
      if (serialize(s) === serialize(theirs)) given = [id('p13'), id('p1'), id('g2')]
      return addPlayers(s, ['Zed'])
    }
    expectSame(applyAgain({ from: here, run }, theirs), addPlayers(theirs, ['Zed']))
    expect(given).toEqual(['p14', 'p1', 'g2'])
  })

  it.each<[string, string, Session]>([
    ['a player who isn’t on it', 'p13', base],
    ['a game that isn’t on it', 'g3', base],
    ['an id the change’s own board never had', 'p99', theirs],
  ])('%s: a StackError, and the change doesn’t fit', (_label, wanted, onto) => {
    const from = done(here, wins('g1'))
    let thrown: unknown
    const run = (s: Session, id: IdOf) => {
      try {
        id(wanted)
      } catch (e) {
        thrown = e
        throw e
      }
      return addPlayers(s, ['Zed'])
    }
    expect(applyAgain({ from, run }, onto)).toBeNull()
    expect(thrown).toBeInstanceOf(StackError)
  })
})
