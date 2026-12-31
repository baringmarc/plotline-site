// T12.5 Several hosts on one live session: the publisher (TASKS.md Milestone 12; SPEC §4 "Several hosts"; court-booking-
// system docs/PLATFORM.md §4 "Live stacks", Hosts). What it did before T12.5 is in publisher.test.ts.
// Acceptance: "scores on two courts at the same moment (both kept); the same game scored twice (the first kept, the second
// told); a player added on both at once; a score on a game whose id both gave out; undo after the other's change; one
// device offline for several changes, then back; End session while the other has a change waiting; `too_fast` between two
// hosts; a reload with and without unsent changes".
//
// Plan names: `createLivePublisher({ key, saved?, onStatus, onVersion, onBoard? })` gives `submit(session, change?)`,
// `end(session)`, `receive(board)` (a board from the channel or a read), `gone()` and `stop()`. `onBoard({ session, ended,
// dropped })`: the board this device must now show, and the changes dropped that have to be told. `OTHERS_GAP_MS` (1100).
// `stopped` has one more reason, `cannot_follow`.
//
// The other host is the test itself: it stores its board on a server in memory, which checks as the database does, and
// this device hears of it when the test says so (`receive`), or only when its own publish is refused.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addCourt,
  addMatch,
  addPairs,
  addPlayers,
  backInLine,
  cancelMatch,
  closeCourt,
  createSession,
  fillCourts,
  keepCourt,
  lockPair,
  recordScore,
  recordWinner,
  removePlayer,
  replacePlayer,
  serialize,
  skipGame,
  timeOut,
  unlockPair,
} from '../engine'
import type { Session, Team } from '../types'
import { LiveError, type LiveBroadcast, type LiveErrorCode, type LiveStackView, type PublishInput, type PublishReply } from './api'
import type { Change, IdOf } from './changes'
import { MIN_PUBLISH_GAP_MS, OTHERS_GAP_MS, RETRY_AFTER_NETWORK_MS, createLivePublisher, type HostBoard, type LiveStatus } from './publisher'
import { buildSnapshot, hostSession, readSnapshot, snapshotFits, type LiveSnapshot } from './snapshot'

const publishLiveStack = vi.fn<(input: PublishInput) => Promise<PublishReply>>()
const getLiveStack = vi.fn<(code: string) => Promise<LiveStackView | null>>()

vi.mock('./api', async () => {
  const actual = await vi.importActual<typeof import('./api')>('./api')
  return {
    ...actual,
    publishLiveStack: (input: PublishInput) => publishLiveStack(input),
    getLiveStack: (code: string) => getLiveStack(code),
    goLive: vi.fn(),
  }
})

// ---------- the server ----------

const KEY = { code: 'CODE123', secret: 'SECRET456' }
const EXPIRES = '2026-12-31T15:00:00Z'
/** A board as it comes back from the database: other objects, the same content. */
const fromDb = (s: LiveSnapshot): LiveSnapshot => readSnapshot(JSON.parse(JSON.stringify(s)))!
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** `publish_live_stack` and `get_live_stack` in memory: the checks in PLATFORM.md's order, for one stack. */
class Server {
  board: LiveBroadcast
  /** Every board stored after the first one. */
  stored: LiveBroadcast[] = []
  refused: LiveErrorCode[] = []
  lastAt = -Infinity
  /** Our next publishes: `lost` never arrives, `unanswered` is stored but its answer is lost. */
  trouble: ('lost' | 'unanswered')[] = []
  /** How long our request takes to arrive, and its answer after that. */
  latency = 0
  constructor(session: Session | null, version: number) {
    this.board = { version, snapshot: session && fromDb(buildSnapshot(session)), ended: false }
  }
  session = () => hostSession(this.board.snapshot!)!
  store(version: number, snapshot: LiveSnapshot, end = false): LiveBroadcast {
    const refuse = (code: LiveErrorCode) => {
      this.refused.push(code)
      throw new LiveError(code)
    }
    if (this.board.ended) refuse('ended')
    if (version <= this.board.version) refuse('stale_version')
    if (Date.now() - this.lastAt < 1000) refuse('too_fast')
    this.lastAt = Date.now()
    this.board = { version, snapshot: fromDb(snapshot), ended: end }
    this.stored.push(this.board)
    return this.board
  }
  publish = async (input: PublishInput): Promise<PublishReply> => {
    expect(input).toMatchObject(KEY)
    const trouble = this.trouble.shift()
    if (this.latency) await wait(this.latency)
    if (trouble === 'lost') throw new TypeError('Failed to fetch')
    const { version } = this.store(input.version, input.snapshot, input.end)
    if (trouble === 'unanswered') throw new TypeError('Failed to fetch')
    if (this.latency) await wait(this.latency)
    return { version, expiresAt: EXPIRES }
  }
  read = async (code: string): Promise<LiveStackView> => {
    expect(code).toBe(KEY.code)
    const { version, snapshot, ended } = this.board
    return { title: '', courts: 2, version, snapshot: snapshot && fromDb(snapshot), ended, expiresAt: EXPIRES, venue: null }
  }
  /** The other host changes the newest board and publishes it. */
  other(fn: Do, end = false): LiveBroadcast {
    const s = this.session()
    return this.store(this.board.version + 1, buildSnapshot(fillCourts(fn(s, Date.now(), same), Date.now())), end)
  }
}

// ---------- this device ----------

type Do = (s: Session, now: number, id: IdOf) => Session
const same: IdOf = (id) => id

/** This device as the page drives it: one session on screen, its changes handed to the publisher, its undo steps. */
function hostDevice(session: Session, version: number, saved?: { session: Session; ended: boolean } | null) {
  const steps: Session[] = []
  const statuses: LiveStatus[] = []
  const versions: number[] = []
  const boards: HostBoard[] = []
  const d = {
    session,
    ended: saved?.ended ?? false,
    statuses,
    versions,
    boards,
    /** What the organizer was told about, in order. */
    told: [] as (string | undefined)[],
    publisher: createLivePublisher({
      key: { ...KEY, version },
      ...(saved === undefined ? {} : { saved }),
      onStatus: (s) => statuses.push(s),
      onVersion: (v) => versions.push(v),
      onBoard: (b) => {
        boards.push(b)
        d.session = b.session
        d.ended = b.ended
        d.told.push(...b.dropped.map((c) => c.text))
        steps.length = 0
      },
    }),
    act(fn: Do, text?: string) {
      const from = d.session
      const now = Date.now()
      const run = (s: Session, id: IdOf) => fillCourts(fn(s, now, id), now)
      d.session = run(from, same)
      steps.push(from)
      const change: Change = { from, run, text }
      d.publisher.submit(d.session, change)
    },
    undo(text = 'Undone') {
      const from = d.session
      const back = steps.pop()!
      d.session = back
      const change: Change = { from, back, text }
      d.publisher.submit(back, change)
    },
    end() {
      steps.length = 0
      d.ended = true
      d.publisher.end(d.session)
    },
  }
  return d
}
type Device = ReturnType<typeof hostDevice>

let server: Server
let d: Device
let base: Session

/** Both devices show `session`, published as version 3 long ago. */
function setup(session: Session = twelve()) {
  base = session
  server = new Server(session, 3)
  d = hostDevice(server.session(), 3)
}
/** This page opened again: the key and the session it had saved. */
function reload(session: Session, version = 3, ended = false) {
  d.publisher.stop()
  d = hostDevice(session, version, { session, ended })
}

/** A board of the other host's, handed over without the server (which wouldn't take it so soon). */
const boardOf = (version: number, session: Session, ended = false): LiveBroadcast => ({ version, snapshot: fromDb(buildSnapshot(session)), ended })

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const flush = () => pass(0)
/** Long enough for everything waiting to go out, with a refusal or two on the way. */
const settle = () => pass(12_000)

// ---------- sessions ----------

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu', 'Mo', 'Ned', 'Oli', 'Pia']
/** Just before midnight in Manila (UTC+8): what follows runs into the next day there. */
const T0 = Date.parse('2026-12-30T23:20:00+08:00')
const T1 = Date.parse('2026-12-30T23:59:58+08:00')

type Start = Partial<Parameters<typeof createSession>[0]>
const start = (count: number, more: Start = {}) => fillCourts(createSession({ format: 'fair', courts: 2, names: NAMES.slice(0, count), ...more }), T0)
/** 2 courts: g1 Ana & Cy v Ben & Dee, g2 Eli & Gus v Fay & Hal; Ida, Jo, Kit and Lu wait. */
const twelve = (more: Start = {}) => start(12, more)
const pairs = () =>
  fillCourts(
    createSession({
      format: 'round-robin',
      courts: 1,
      pairs: [
        ['Ana', 'Ben'],
        ['Cy', 'Dee'],
        ['Eli', 'Fay'],
      ],
    }),
    T0,
  )

const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name && p.status !== 'removed')!.id
const team = (s: Session, ...names: string[]) => names.map((n) => idOf(s, n)) as Team
const has = (s: Session, name: string) => s.players.some((p) => p.name === name)

const scores =
  (game: string, a = 11, b = 7): Do =>
  (s, now, id) =>
    recordScore(s, id(game), a, b, now)
const won =
  (game: string, side: 'A' | 'B' = 'A'): Do =>
  (s, now, id) =>
    recordWinner(s, id(game), side, now)
const adds =
  (...names: string[]): Do =>
  (s) =>
    addPlayers(s, names)
/** A break for the player this device knows by `name` when the change is made. */
const rests = (name: string): Do => {
  const known = idOf(d.session, name)
  return (s, _now, id) => timeOut(s, id(known))
}
/** The change made on this board at this moment, and the courts filled after it. */
const after = (s: Session, now: number, ...fns: Do[]) => fns.reduce((x, fn) => fillCourts(fn(x, now, same), now), s)

/** The same session: the same saved text, said field by field when it isn't. */
function expectSame(got: Session, want: Session, label?: string) {
  if (serialize(got) !== serialize(want)) expect(JSON.parse(serialize(got)), label).toEqual(JSON.parse(serialize(want)))
}
/** This device shows `want`, and so does the server. */
function expectBoth(want: Session) {
  expectSame(d.session, want, 'on this device')
  expectSame(server.session(), want, 'on the server')
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(T1)
  setup()
  publishLiveStack.mockReset().mockImplementation((input) => server.publish(input))
  getLiveStack.mockReset().mockImplementation((code) => server.read(code))
})
afterEach(() => {
  d.publisher.stop()
  vi.useRealTimers()
})

// ---------- following ----------

describe('a board from another host (T12.5)', () => {
  it('waits 1.1 s after it, as planned', () => {
    expect(OTHERS_GAP_MS).toBe(1100)
  })

  it('replaces the one on this device, once, and publishes nothing', async () => {
    d.publisher.receive(server.other(scores('g2', 11, 9)))
    await settle()
    expect(d.boards).toHaveLength(1)
    expect(d.boards[0]).toMatchObject({ ended: false, dropped: [] })
    expectBoth(after(base, T1, scores('g2', 11, 9)))
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('its version is the one to continue from, and to save', async () => {
    d.publisher.receive(server.other(scores('g2')))
    await flush()
    expect(d.versions.at(-1)).toBe(4)
    d.act(scores('g1'))
    await settle()
    expect(publishLiveStack.mock.calls.map(([i]) => i.version)).toEqual([5])
    expect(d.versions.at(-1)).toBe(5)
    expect(server.refused).toEqual([])
  })

  it('a read of the stack does as well as a broadcast', async () => {
    server.other(adds('Mo'))
    d.publisher.receive(await server.read(KEY.code))
    await flush()
    expect(has(d.session, 'Mo')).toBe(true)
    expect(d.versions.at(-1)).toBe(4)
  })

  it.each([3, 2, 0])('version %i, not above the last one known (3), is ignored', async (version) => {
    const other = after(base, T1, adds('Mo'))
    d.publisher.receive(boardOf(version, other))
    d.publisher.receive(boardOf(version, other, true))
    await settle()
    expect(d.boards).toEqual([])
    expectSame(d.session, base)
    // And this device carries on.
    d.act(scores('g1'))
    await settle()
    expect(server.board.version).toBe(4)
    expect(d.statuses.at(-1)).toEqual({ state: 'live' })
  })

  it('the same board twice, from the channel and from a read, is handed over once', async () => {
    const board = server.other(scores('g2'))
    d.publisher.receive(board)
    d.publisher.receive(await server.read(KEY.code))
    await settle()
    expect(d.boards).toHaveLength(1)
  })

  it('boards that come in the wrong order: the newest stays', async () => {
    const first = server.other(adds('Mo'))
    await pass(1500)
    const second = server.other(adds('Ned'))
    d.publisher.receive(second)
    d.publisher.receive(first)
    await settle()
    expect(d.boards).toHaveLength(1)
    expectBoth(after(base, T1, adds('Mo', 'Ned')))
  })

  it('this device’s own board, heard before its answer, isn’t another host’s', async () => {
    server.latency = 200
    d.act(scores('g1'))
    await pass(300)
    d.publisher.receive(server.board)
    await settle()
    expect(d.boards).toEqual([])
    expect(d.versions.at(-1)).toBe(4)
    expect(server.stored).toHaveLength(1)
    expect(d.statuses.at(-1)).toEqual({ state: 'live' })
  })

  it('nor heard after it', async () => {
    d.act(scores('g1'))
    await flush()
    d.publisher.receive(server.board)
    await settle()
    expect(d.boards).toEqual([])
    expect(server.stored).toHaveLength(1)
  })

  it('a publisher with no onBoard still continues from its version', async () => {
    d.publisher.stop()
    const publisher = createLivePublisher({ key: { ...KEY, version: 3 }, onStatus: () => {}, onVersion: (v) => d.versions.push(v) })
    publisher.receive(server.other(adds('Mo')))
    await flush()
    expect(d.versions.at(-1)).toBe(4)
    publisher.stop()
  })
})

// ---------- changes that waited ----------

describe('a change made here and not published yet (T12.5)', () => {
  /** This device published a moment ago, so its next change waits for the 2 s gap. */
  const inTheGap = async () => {
    d.act(adds('Mo'))
    await flush()
    expect(server.board.version).toBe(4)
  }

  it('scores on two courts at the same moment: both kept, on both devices', async () => {
    server.other(scores('g2', 11, 9))
    d.act(scores('g1', 11, 7), 'Ana & Cy won 11–7')
    await settle()
    expect(server.refused[0]).toBe('stale_version')
    expectBoth(after(base, T1, scores('g2', 11, 9), scores('g1', 11, 7)))
    expect(d.told).toEqual([])
    expect(d.versions.at(-1)).toBe(server.board.version)
    expect(d.statuses.at(-1)).toEqual({ state: 'live' })
  })

  it.each<[string, Start, Do, Do]>([
    ['singles', { play: 'singles' }, scores('g2', 9, 11), scores('g1')],
    ['Winner only', { scoring: 'winner' }, won('g2', 'B'), won('g1')],
    ['Winners stay', { format: 'winners-split' }, scores('g2', 9, 11), scores('g1')],
    ['Mexicano', { format: 'mexicano' }, scores('g2', 9, 11), scores('g1')],
  ])('the same in %s', async (_label, more, theirs, mine) => {
    d.publisher.stop()
    setup(twelve(more))
    server.other(theirs)
    d.act(mine)
    await settle()
    expectBoth(after(base, T1, theirs, mine))
    expect(d.told).toEqual([])
  })

  it('heard of while the change waited for its gap: on screen at once, and published with it', async () => {
    await inTheGap()
    const before = d.session
    await pass(1200)
    const now = Date.now()
    d.act(scores('g1'))
    d.publisher.receive(server.other(scores('g2', 11, 9)))
    await flush()
    const want = after(before, now, scores('g2', 11, 9), scores('g1'))
    expect(d.boards).toHaveLength(1)
    expectSame(d.session, want)
    await settle()
    expectBoth(want)
    expect(server.refused).toEqual([])
  })

  it('several changes go on in the order they were made', async () => {
    await inTheGap()
    const now = Date.now()
    d.act(scores('g1'))
    d.act(adds('Ned'))
    // Ana came off court 1 with the first change.
    const onBreak = rests('Ana')
    d.act(onBreak)
    await pass(1200)
    server.other(adds('Pia'))
    await settle()
    expectBoth(after(base, now, adds('Mo'), adds('Pia'), scores('g1'), adds('Ned'), onBreak))
    expect(d.told).toEqual([])
  })

  it('one id for two games, given out in the same millisecond: the score stays off the other court', async () => {
    // Here g1 ends and g3 goes on court 1; there g2 ends and g3 goes on court 2, with the same four.
    server.other(scores('g2', 11, 9))
    d.act(scores('g1', 11, 7), 'first')
    d.act(scores('g3', 11, 3), 'second')
    await settle()
    expectBoth(after(base, T1, scores('g2', 11, 9), scores('g1', 11, 7)))
    expect(server.session().games.map((g) => [g.id, g.court, g.status])).toEqual([
      ['g1', 1, 'scored'],
      ['g2', 2, 'scored'],
      ['g3', 2, 'playing'],
      ['g4', 1, 'playing'],
    ])
    expect(d.told).toEqual(['second'])
  })

  it('the same in singles, with the winner only', async () => {
    d.publisher.stop()
    setup(start(6, { play: 'singles', scoring: 'winner' }))
    server.other(won('g2'))
    d.act(won('g1'), 'first')
    d.act(won('g3', 'B'), 'second')
    await settle()
    expectBoth(after(base, T1, won('g2'), won('g1')))
    expect(d.told).toEqual(['second'])
  })

  it('one id for two players: the break is for the one it was made for', async () => {
    server.other(adds('Nia'))
    d.act(adds('Mo'))
    expect(idOf(d.session, 'Mo')).toBe(idOf(server.session(), 'Nia'))
    d.act(rests('Mo'))
    await settle()
    const statusOf = (name: string) => server.session().players.find((p) => p.name === name)?.status
    expect([statusOf('Nia'), statusOf('Mo')]).toEqual(['waiting', 'out'])
    expectSame(d.session, server.session())
    expect(d.told).toEqual([])
  })

  it('two boards in a row before ours goes out: it is applied on the newest', async () => {
    await inTheGap()
    const now = Date.now()
    d.act(scores('g1'))
    await pass(1100)
    const first = Date.now()
    d.publisher.receive(server.other(scores('g2', 11, 9)))
    await pass(1050)
    const second = Date.now()
    d.publisher.receive(server.other(adds('Ned')))
    await settle()
    const twice = after(after(after(base, T1, adds('Mo')), first, scores('g2', 11, 9)), second, adds('Ned'))
    expectBoth(after(twice, now, scores('g1')))
    expect(d.told).toEqual([])
  })

  it('refused twice in a row: read again each time, and nothing is lost', async () => {
    server.other(adds('Mo'))
    d.act(scores('g1'))
    await flush()
    expect(server.refused).toEqual(['stale_version'])
    // Another one goes in before the second try, unheard.
    await pass(1050)
    server.other(adds('Ned'))
    await settle()
    expect(server.refused).toEqual(['stale_version', 'stale_version'])
    expectSame(d.session, server.session())
    expect(server.session().games[0]).toMatchObject({ status: 'scored', scoreA: 11, scoreB: 7 })
    expect([has(server.session(), 'Mo'), has(server.session(), 'Ned')]).toEqual([true, true])
  })

  it('a board that comes while ours is on its way: ours is refused, and goes out on top of it', async () => {
    server.latency = 150
    d.act(scores('g1'))
    await pass(50)
    const board = server.other(scores('g2', 11, 9))
    await pass(20)
    d.publisher.receive(board)
    await settle()
    expect(server.refused[0]).toBe('stale_version')
    expect(server.session().games.slice(0, 2).map((g) => [g.scoreA, g.scoreB])).toEqual([
      [11, 7],
      [11, 9],
    ])
    expectSame(d.session, server.session())
    expect(d.told).toEqual([])
  })

  it('a board built on ours, heard before our answer: the version never goes back', async () => {
    server.latency = 1500
    d.act(scores('g1'), 'ours')
    await pass(1500)
    expect(server.board.version).toBe(4)
    await pass(1050)
    d.publisher.receive(server.other(adds('Mo')))
    await pass(1000)
    server.latency = 0
    expect(d.versions.at(-1)).toBe(5)
    expect(d.told).toEqual([])
    d.act(adds('Ned'))
    await settle()
    expect(server.refused).toEqual([])
    expect(server.board.version).toBe(6)
    expectSame(d.session, server.session())
    expect(server.session().games[0]).toMatchObject({ scoreA: 11, scoreB: 7 })
  })
})

// ---------- told, or not ----------

/** The other host did `theirs`; this device, which hasn't heard, does `mine` half a second later. */
async function atOnce(session: Session, theirs: Do, mine: Do, later = 500) {
  d.publisher.stop()
  setup(session)
  server.other(theirs)
  const board = server.session()
  await pass(later)
  d.act(mine, 'ours')
  await settle()
  return board
}

describe('a change that no longer fits is dropped and told, and the other host’s stands (T12.5)', () => {
  const s = twelve()
  const id = (name: string) => idOf(s, name)
  it.each<[string, () => Session, Do, Do]>([
    ['the same game, another score', twelve, scores('g1', 7, 11), scores('g1', 11, 7)],
    ['the same game, the same score: a result is always told', twelve, scores('g1'), scores('g1')],
    ['the same game, the same winner', () => twelve({ scoring: 'winner' }), won('g1'), won('g1')],
    ['the same game in singles, whose players are on court again', () => start(2, { play: 'singles', courts: 1 }), scores('g1', 11, 4), scores('g1', 11, 7)],
    ['a score, once they kept none', twelve, (x) => skipGame(x, 'g1'), scores('g1')],
    ['No score, once they scored it', twelve, scores('g1'), (x, _now, to) => skipGame(x, to('g1'))],
    ['a score, once a player left and the game was cancelled', twelve, (x) => removePlayer(x, id('Dee')), scores('g1')],
    ['a break for someone who left', twelve, (x) => removePlayer(x, id('Ida')), (x, _now, to) => timeOut(x, to(id('Ida')))],
    ['a break for someone now on court', twelve, scores('g2'), (x, _now, to) => timeOut(x, to(id('Ida')))],
    ['a pair, one of them now on court', twelve, scores('g2'), (x, _now, to) => lockPair(x, to(id('Ida')), to(id('Kit')))],
    [
      'a fixed match, one of them on a break',
      twelve,
      (x) => timeOut(x, id('Lu')),
      (x, _now, to) => addMatch(x, [to(id('Ida')), to(id('Jo'))], [to(id('Kit')), to(id('Lu'))]),
    ],
    [
      'a replacement, once somebody else came in for them',
      twelve,
      (x) => replacePlayer(x, 'g1', id('Ana'), id('Ida'), 'out'),
      (x, _now, to) => replacePlayer(x, to('g1'), to(id('Ana')), to(id('Jo')), 'out'),
    ],
    ['the only court that stays open, closed', twelve, (x) => closeCourt(x, 1), (x) => closeCourt(x, 2)],
    [
      'a pair for a Round Robin, one of the two there already with somebody else',
      pairs,
      (x) => addPairs(x, [['Gus', 'Hal']]),
      (x) => addPairs(x, [['Gus', 'Ivy']]),
    ],
  ])('%s', async (_label, session, theirs, mine) => {
    const board = await atOnce(session(), theirs, mine)
    expectBoth(board)
    expect(d.told).toEqual(['ours'])
    expect(d.statuses.at(-1)?.state).not.toBe('stopped')
  })

  it('the same score in the same millisecond is still told: ours was refused, so the one there isn’t ours', async () => {
    const board = await atOnce(twelve(), scores('g1'), scores('g1'), 0)
    expectBoth(board)
    expect(d.told).toEqual(['ours'])
  })

  it('told once, and the rest of what waited is kept', async () => {
    server.other(scores('g1', 7, 11))
    d.act(adds('Mo'), 'Mo in')
    d.act(scores('g1', 11, 7), 'the score')
    d.act(scores('g2', 11, 9), 'court 2')
    await settle()
    d.act(adds('Ned'), 'Ned in')
    await settle()
    expect(d.told).toEqual(['the score'])
    expect(server.session().games.slice(0, 2).map((g) => [g.scoreA, g.scoreB])).toEqual([
      [7, 11],
      [11, 9],
    ])
    expect([has(server.session(), 'Mo'), has(server.session(), 'Ned')]).toEqual([true, true])
    expectSame(d.session, server.session())
  })

  it('a change with no words of its own is handed over all the same', async () => {
    server.other(scores('g2'))
    d.act((s, _now, id) => lockPair(s, id(idOf(base, 'Ida')), id(idOf(base, 'Kit'))))
    await settle()
    expect(d.told).toEqual([undefined])
  })
})

describe('what the board has already is there once, and isn’t told (T12.5)', () => {
  const s = twelve()
  const id = (name: string) => idOf(s, name)
  /** The change, from either device: the ids are looked up where it is applied. */
  const on = (fn: (x: Session, to: (name: string) => string) => Session): Do => (x, _now, to) => fn(x, (name) => to(id(name)))
  it.each<[string, () => Session, Do]>([
    ['a player added', twelve, adds('Mo')],
    ['a pair added to a Round Robin', pairs, (x) => addPairs(x, [['Gus', 'Hal']])],
    ['a court opened, which filled at once', twelve, (x) => addCourt(x)],
    ['a closed court opened again', () => fillCourts(closeCourt(createSession({ format: 'fair', courts: 2, names: NAMES.slice(0, 12) }), 1), T0), (x) => addCourt(x)],
    ['a free court closed', () => start(6), (x) => closeCourt(x, 2)],
    ['a busy court closed', twelve, (x) => closeCourt(x, 2)],
    ['Keep court', () => closeCourt(twelve(), 2), (x) => keepCourt(x, 2)],
    ['a break', twelve, on((x, to) => timeOut(x, to('Ida')))],
    ['back in line', () => timeOut(s, id('Ida')), on((x, to) => backInLine(x, to('Ida')))],
    ['leaving the line for the day', twelve, on((x, to) => removePlayer(x, to('Ida')))],
    ['leaving mid-game', twelve, on((x, to) => removePlayer(x, to('Ana')))],
    ['a pair', twelve, on((x, to) => lockPair(x, to('Ida'), to('Kit')))],
    ['a pair unlocked', () => lockPair(s, id('Ida'), id('Kit')), on((x, to) => unlockPair(x, to('Ida')))],
    ['a fixed match', twelve, on((x, to) => addMatch(x, [to('Ida'), to('Kit')], [to('Jo'), to('Lu')]))],
    ['a fixed match cancelled', () => addMatch(s, team(s, 'Ida', 'Kit'), team(s, 'Jo', 'Lu')), on((x, to) => cancelMatch(x, to('Ida')))],
    ['the same replacement', twelve, (x, _now, to) => replacePlayer(x, to('g1'), to(id('Ana')), to(id('Ida')), 'out')],
  ])('%s', async (_label, session, both) => {
    // The other host did the same, and something else with it.
    const andMore: Do = (x, now, to) => (x.format === 'round-robin' ? addPairs(both(x, now, to), [['Zoe', 'Zed']]) : addPlayers(both(x, now, to), ['Zoe']))
    const board = await atOnce(session(), andMore, both)
    expect(has(board, 'Zoe')).toBe(true)
    expectBoth(board)
    expect(d.told).toEqual([])
  })

  it('two players added, one of them there already: the other goes in, and nothing is told', async () => {
    await atOnce(twelve(), adds('Mo', 'Zoe'), adds('Mo', 'Ned'))
    expect(server.session().players.slice(12).map((p) => p.name)).toEqual(['Mo', 'Zoe', 'Ned'])
    expectSame(d.session, server.session())
    expect(d.told).toEqual([])
  })
})

// ---------- undo ----------

describe('an undo not published yet, when another host’s board comes (T12.5)', () => {
  it('of a change that wasn’t published either: neither happens, and nothing is told', async () => {
    const board = server.other(adds('Mo'))
    d.act(scores('g1'), 'the score')
    d.undo()
    d.publisher.receive(board)
    await settle()
    expectBoth(hostSession(board.snapshot!)!)
    expect(d.told).toEqual([])
  })

  it('of a change that was published: it is dropped and told, and the change stands', async () => {
    d.act(scores('g1', 11, 7), 'the score')
    await flush()
    d.undo()
    await pass(1200)
    server.other(scores('g2', 11, 9))
    const board = server.session()
    await settle()
    expectBoth(board)
    expect(server.session().games[0]).toMatchObject({ status: 'scored', scoreA: 11, scoreB: 7 })
    expect(d.told).toEqual(['Undone'])
  })

  it('the changes around it stay: one before it is kept, one after it too', async () => {
    server.other(scores('g2', 11, 9))
    d.act(adds('Mo'), 'Mo in')
    d.act(scores('g1', 7, 11), 'the wrong way round')
    d.undo()
    d.act(scores('g1', 11, 7), 'right')
    await settle()
    expectBoth(after(base, T1, scores('g2', 11, 9), adds('Mo'), scores('g1', 11, 7)))
    expect(d.told).toEqual([])
  })

  it('several undone in a row, back into what was published: only the last one is told', async () => {
    d.act(adds('Mo'), 'Mo in')
    await flush()
    d.act(scores('g1'), 'one')
    d.act(scores('g2'), 'two')
    d.undo('undo two')
    d.undo('undo one')
    d.undo('undo Mo')
    await pass(1200)
    server.other(adds('Ned'))
    const board = server.session()
    await settle()
    expectBoth(board)
    expect(has(board, 'Mo')).toBe(true)
    expect(d.told).toEqual(['undo Mo'])
  })

  it('a published score undone and entered again: the board keeps the first, and both are told', async () => {
    d.act(scores('g1', 7, 11), 'wrong')
    await flush()
    d.undo('undo')
    d.act(scores('g1', 11, 7), 'right')
    await pass(1200)
    server.other(adds('Mo'))
    await settle()
    expect(server.session().games[0]).toMatchObject({ scoreA: 7, scoreB: 11 })
    expect(has(d.session, 'Mo')).toBe(true)
    expectSame(d.session, server.session())
    expect(d.told).toEqual(['undo', 'right'])
  })

  it('with nobody else about, it is published as the next version, as before', async () => {
    d.act(scores('g1'))
    await flush()
    d.undo()
    await settle()
    expectBoth(base)
    expect(server.board.version).toBe(5)
    expect(d.boards).toEqual([])
  })
})

// ---------- offline ----------

describe('one device offline for several changes, then back (T12.5)', () => {
  it('its changes go on top of what the others did meanwhile; what no longer fits is told', async () => {
    server.trouble = ['lost', 'lost', 'lost']
    d.act(scores('g1', 11, 7), 'court 1')
    await pass(3_000)
    expect(d.statuses.at(-1)).toEqual({ state: 'reconnecting' })
    d.act(adds('Mo'), 'Mo in')
    d.act(rests('Mo'), 'a break')
    server.other(scores('g2', 11, 9))
    await pass(2_500)
    d.act(scores('g2', 9, 11), 'court 2')
    d.act(adds('Oli'), 'Oli in')
    server.other(adds('Nia'))
    await pass(20_000)
    const s = server.session()
    expect(s.games.slice(0, 2).map((g) => [g.court, g.scoreA, g.scoreB])).toEqual([
      [1, 11, 7],
      [2, 11, 9],
    ])
    expect(s.players.slice(12).map((p) => p.name)).toEqual(['Nia', 'Mo', 'Oli'])
    expect(s.players.find((p) => p.name === 'Mo')!.status).toBe('out')
    expectSame(d.session, s)
    expect(d.told).toEqual(['court 2'])
    expect(d.statuses.at(-1)).toEqual({ state: 'live' })
  })

  it('a game it started and scored by itself is kept, when the others have it on too', async () => {
    // Both ended g1 and both put the same four on court 1; offline, this device went on to score that game.
    server.trouble = ['lost', 'lost']
    server.other(scores('g1', 11, 9))
    await pass(4_000)
    d.act(scores('g1', 11, 5), 'the first')
    d.act(scores('g3', 11, 2), 'the second')
    await pass(20_000)
    const s = server.session()
    expect(s.games.filter((g) => g.court === 1).map((g) => [g.status, g.scoreA, g.scoreB])).toEqual([
      ['scored', 11, 9],
      ['scored', 11, 2],
      ['playing', undefined, undefined],
    ])
    expectSame(d.session, s)
    expect(d.told).toEqual(['the first'])
  })
})

describe('an answer that never came (T12.5)', () => {
  /** Our score is stored as version 4, and this device doesn't know. */
  const unanswered = async () => {
    server.trouble = ['unanswered']
    d.act(scores('g1', 11, 7), 'the score')
    await flush()
    expect(server.board.version).toBe(4)
    expect(d.statuses.at(-1)).toEqual({ state: 'reconnecting' })
  }

  it('the same board comes on the channel: it counts as published', async () => {
    await unanswered()
    d.publisher.receive(server.board)
    await settle()
    expect(d.boards).toEqual([])
    expect(server.stored).toHaveLength(1)
    expect(d.versions.at(-1)).toBe(4)
    expect(d.statuses.at(-1)).toEqual({ state: 'live' })
  })

  it('nothing comes: the retry finds it there, and nothing is told or sent again', async () => {
    await unanswered()
    await settle()
    expect(d.told).toEqual([])
    expect(server.stored).toHaveLength(1)
    expect(d.versions.at(-1)).toBe(4)
    expect(d.statuses.at(-1)).toEqual({ state: 'live' })
    d.act(adds('Mo'))
    await settle()
    expect(server.board.version).toBe(5)
    expectBoth(d.session)
  })

  it('found on a later board, with the other host’s change on top: not told as dropped', async () => {
    await unanswered()
    d.act(adds('Mo'), 'Mo in')
    await pass(1200)
    d.publisher.receive(server.other(scores('g2', 11, 9)))
    await settle()
    expect(d.told).toEqual([])
    expect(server.session().games.slice(0, 2).map((g) => [g.scoreA, g.scoreB])).toEqual([
      [11, 7],
      [11, 9],
    ])
    expect(has(server.session(), 'Mo')).toBe(true)
    expectSame(d.session, server.session())
  })

  it('found on the final board, when the other host ended it: not told either', async () => {
    await unanswered()
    await pass(1200)
    d.publisher.receive(server.other((s) => s, true))
    await settle()
    expect(d.boards.at(-1)).toMatchObject({ ended: true, dropped: [] })
    expectSame(d.session, server.session())
  })

  it('undone meanwhile, with nobody else about: the undo goes out, as with one host', async () => {
    await unanswered()
    d.undo()
    await settle()
    expectBoth(base)
    expect(d.told).toEqual([])
    expect(server.board.version).toBe(5)
  })

  it('undone meanwhile, and the other host built on it: the score stands and the undo is told', async () => {
    await unanswered()
    d.undo()
    await pass(1200)
    d.publisher.receive(server.other(adds('Mo')))
    const board = server.session()
    await settle()
    expectBoth(board)
    expect(server.session().games[0]).toMatchObject({ status: 'scored', scoreA: 11 })
    expect(d.told).toEqual(['Undone'])
  })
})

// ---------- timing ----------

describe('when a host publishes (T12.5)', () => {
  it('1.1 s after another host’s board, not sooner and not after its usual 2 s', async () => {
    d.publisher.receive(server.other(scores('g2')))
    d.act(scores('g1'))
    await pass(OTHERS_GAP_MS - 1)
    expect(publishLiveStack).not.toHaveBeenCalled()
    await pass(1)
    expect(publishLiveStack).toHaveBeenCalledTimes(1)
    expect(server.refused).toEqual([])
  })

  it('a change made later than that goes out at once', async () => {
    d.publisher.receive(server.other(scores('g2')))
    await pass(OTHERS_GAP_MS)
    d.act(scores('g1'))
    await flush()
    expect(publishLiveStack).toHaveBeenCalledTimes(1)
  })

  it('never more than once every 2 s, however soon the other host’s board came', async () => {
    d.act(scores('g1'))
    await pass(500)
    // Its 1.1 s are over 0.4 s before our own 2 s are.
    d.publisher.receive(boardOf(5, after(d.session, Date.now(), adds('Mo'))))
    d.act(adds('Ned'))
    await pass(MIN_PUBLISH_GAP_MS - 501)
    expect(publishLiveStack).toHaveBeenCalledTimes(1)
    await pass(1)
    expect(publishLiveStack).toHaveBeenCalledTimes(2)
  })

  it('and still 1.1 s after a board that came late in those 2 s', async () => {
    d.act(scores('g1'))
    await pass(1500)
    d.publisher.receive(server.other(adds('Mo')))
    d.act(adds('Ned'))
    await pass(OTHERS_GAP_MS - 1)
    expect(publishLiveStack).toHaveBeenCalledTimes(1)
    await pass(1)
    expect(publishLiveStack).toHaveBeenCalledTimes(2)
    expect(server.refused).toEqual([])
  })

  it('refused as too fast, since the other host just published: it tries again after the gap, with everything', async () => {
    publishLiveStack.mockRejectedValueOnce(new LiveError('too_fast'))
    d.act(scores('g1'))
    await flush()
    expect(server.stored).toEqual([])
    d.act(adds('Mo'))
    await pass(MIN_PUBLISH_GAP_MS)
    expectBoth(after(base, T1, scores('g1'), adds('Mo')))
    expect(server.board.version).toBe(4)
    expect(d.told).toEqual([])
    expect(d.boards).toEqual([])
  })

  it('refused as too fast, and then the other host’s board comes: ours goes on top of it', async () => {
    publishLiveStack.mockRejectedValueOnce(new LiveError('too_fast'))
    d.act(scores('g1'))
    await flush()
    d.publisher.receive(server.other(scores('g2', 11, 9)))
    await settle()
    expectBoth(after(base, T1, scores('g2', 11, 9), scores('g1')))
    expect(server.refused).toEqual([])
  })

  it('two hosts changing the board all the time are never too fast for each other, and lose nothing', async () => {
    const other = hostDevice(server.session(), 3)
    const publish = server.publish
    // Each hears of the other's board, and of its own, as soon as it is stored.
    publishLiveStack.mockImplementation(async (input) => {
      const reply = await publish(input)
      d.publisher.receive(server.board)
      other.publisher.receive(server.board)
      return reply
    })
    for (let i = 0; i < 30; i++) {
      d.act(adds(`Left ${i}`))
      await pass(170)
      other.act(adds(`Right ${i}`))
      await pass(330)
    }
    await settle()
    other.publisher.stop()
    expect(server.refused.filter((code) => code !== 'stale_version')).toEqual([])
    expect(server.session().players).toHaveLength(12 + 60)
    expectSame(d.session, server.session())
    expectSame(other.session, server.session())
    expect([...d.told, ...other.told]).toEqual([])
  })
})

// ---------- ending ----------

describe('End session with several hosts (T12.5)', () => {
  it('by another host: this device shows the final board, and publishes nothing more', async () => {
    d.publisher.receive(server.other(scores('g2', 11, 9), true))
    await settle()
    expect(d.boards).toHaveLength(1)
    expect(d.boards[0]).toMatchObject({ ended: true, dropped: [] })
    expectSame(d.session, server.session())
    expect(d.statuses.at(-1)).toEqual({ state: 'stopped', reason: 'ended' })
    d.publisher.submit(d.session)
    d.publisher.end(d.session)
    await settle()
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('by another host, with a change waiting here: it is dropped and told, and the final board stands', async () => {
    d.act(adds('Mo'), 'Mo in')
    await flush()
    d.act(scores('g1', 11, 7), 'the score')
    await pass(1200)
    const final = server.other(scores('g2', 11, 9), true)
    d.publisher.receive(final)
    await settle()
    expect(d.boards.at(-1)!.ended).toBe(true)
    expect(d.told).toEqual(['the score'])
    expectSame(d.session, hostSession(final.snapshot!)!)
    expectSame(server.session(), d.session)
    expect(d.statuses.at(-1)).toEqual({ state: 'stopped', reason: 'ended' })
    expect(publishLiveStack).toHaveBeenCalledTimes(1)
  })

  it('a waiting change and its undo: nothing to tell', async () => {
    d.act(adds('Mo'))
    await flush()
    d.act(scores('g1'), 'the score')
    d.undo()
    await pass(1200)
    d.publisher.receive(server.other((s) => s, true))
    await settle()
    expect(d.boards.at(-1)).toMatchObject({ ended: true, dropped: [] })
    expectSame(d.session, server.session())
  })

  it('unheard here: a change is refused as ended, told, and the final board shown', async () => {
    server.other(scores('g2', 11, 9), true)
    d.act(scores('g1'), 'the score')
    await flush()
    // The broadcast comes in behind the refusal.
    d.publisher.receive(server.board)
    await settle()
    expect(d.told).toEqual(['the score'])
    expect(d.boards.at(-1)!.ended).toBe(true)
    expectSame(d.session, server.session())
    expect(d.statuses.at(-1)).toEqual({ state: 'stopped', reason: 'ended' })
  })

  it('here, unheard of the other’s last score: the final board has it, and this device shows it', async () => {
    server.other(scores('g2', 11, 9))
    d.act(scores('g1', 11, 7), 'the score')
    d.end()
    await settle()
    expect(server.board.ended).toBe(true)
    expectBoth(after(base, T1, scores('g2', 11, 9), scores('g1', 11, 7)))
    expect(d.ended).toBe(true)
    expect(d.boards.at(-1)!.ended).toBe(true)
    expect(d.told).toEqual([])
    expect(d.statuses.at(-1)).toEqual({ state: 'stopped', reason: 'ended' })
  })

  it('here, while the other’s board comes in the gap: the same', async () => {
    d.act(adds('Mo'))
    await flush()
    await pass(1200)
    d.end()
    const theirs = server.other(scores('g2', 11, 9))
    d.publisher.receive(theirs)
    await flush()
    // Still ended on this device, now with their score.
    expect(d.boards.at(-1)!.ended).toBe(true)
    await settle()
    expect(server.board.ended).toBe(true)
    expectBoth(hostSession(theirs.snapshot!)!)
    expect(server.refused).toEqual([])
  })

  it('here, with a score that came second: told, and the first one is in the final board', async () => {
    server.other(scores('g1', 7, 11))
    d.act(scores('g1', 11, 7), 'the score')
    d.end()
    await settle()
    expect(server.board.ended).toBe(true)
    expect(server.session().games[0]).toMatchObject({ scoreA: 7, scoreB: 11 })
    expect(d.told).toEqual(['the score'])
    expectSame(d.session, server.session())
  })

  it('by both at the same moment: the first one’s final board, on both, and nothing told', async () => {
    server.other(scores('g2', 11, 9), true)
    d.end()
    await flush()
    d.publisher.receive(server.board)
    await settle()
    expect(d.ended).toBe(true)
    expectSame(d.session, server.session())
    expect(d.told).toEqual([])
    expect(d.statuses.at(-1)).toEqual({ state: 'stopped', reason: 'ended' })
  })

  it('here, and the answer never came: ended, with nothing told', async () => {
    server.trouble = ['unanswered']
    d.act(scores('g1'), 'the score')
    d.end()
    const mine = d.session
    await settle()
    expect(server.board).toMatchObject({ version: 4, ended: true })
    expect(d.ended).toBe(true)
    expectBoth(mine)
    expect(d.told).toEqual([])
    expect(d.statuses.at(-1)).toEqual({ state: 'stopped', reason: 'ended' })
  })
})

// ---------- a reload ----------

describe('after a reload (T12.5)', () => {
  const open = async () => d.publisher.receive(await server.read(KEY.code))
  /** Saved on this device and never sent. */
  const unsent = () => after(base, T1, scores('g1', 11, 7))

  it('with nothing unsent and nothing new: nothing is published, and the board stays', async () => {
    reload(server.session())
    await open()
    await settle()
    expect(d.boards).toEqual([])
    expect(publishLiveStack).not.toHaveBeenCalled()
    d.act(scores('g1'))
    await settle()
    expect(server.board.version).toBe(4)
  })

  it('another host’s newer board wins', async () => {
    reload(server.session())
    server.other(scores('g2', 11, 9))
    await open()
    await settle()
    expect(d.boards).toHaveLength(1)
    expect(d.boards[0]).toMatchObject({ ended: false, dropped: [] })
    expectBoth(after(base, T1, scores('g2', 11, 9)))
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('changes that weren’t sent go out as soon as the page is back, when nobody else changed the board', async () => {
    reload(unsent())
    await open()
    await settle()
    expectBoth(unsent())
    expect(server.board.version).toBe(4)
    expect(d.told).toEqual([])
    // Once: the next read is of our own board.
    await open()
    await settle()
    expect(server.stored).toHaveLength(1)
  })

  it('they don’t, when somebody did: the newest board wins', async () => {
    reload(unsent())
    server.other(scores('g2', 11, 9))
    const board = server.session()
    await open()
    await settle()
    expectBoth(board)
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('they were sent, and the answer was lost: the newer board is this one, so nothing changes and nothing is sent', async () => {
    server.trouble = ['unanswered']
    d.act(scores('g1', 11, 7))
    await flush()
    reload(d.session)
    await open()
    await settle()
    expectSame(d.session, server.session())
    expect(d.told).toEqual([])
    expect(server.stored).toHaveLength(1)
    expect(d.versions.at(-1)).toBe(4)
    d.act(adds('Mo'))
    await settle()
    expect(server.board.version).toBe(5)
    expect(server.refused).toEqual([])
  })

  it('a change made before the first read is back takes the unsent ones with it, once', async () => {
    reload(unsent())
    const read = server.read(KEY.code)
    d.act(adds('Mo'))
    await flush()
    d.publisher.receive(await read)
    await settle()
    expectBoth(after(unsent(), T1, adds('Mo')))
    expect(server.stored).toHaveLength(1)
  })

  it('and when somebody else changed the board, only that change goes on top of it', async () => {
    reload(unsent())
    server.other(scores('g2', 11, 9))
    d.act(adds('Mo'))
    await settle()
    expectBoth(after(base, T1, scores('g2', 11, 9), adds('Mo')))
    expect(d.told).toEqual([])
  })

  it('live before the first board went out, and closed: it goes out now', async () => {
    d.publisher.stop()
    base = twelve()
    server = new Server(null, 0)
    d = hostDevice(base, 0, { session: base, ended: false })
    await open()
    await settle()
    expect(server.board.version).toBe(1)
    expectBoth(base)
  })

  it('ended here and not sent: the end goes out', async () => {
    reload(unsent(), 3, true)
    await open()
    await settle()
    expect(server.board).toMatchObject({ version: 4, ended: true })
    expectBoth(unsent())
    expect(d.ended).toBe(true)
    expect(d.statuses.at(-1)).toEqual({ state: 'stopped', reason: 'ended' })
  })

  it('ended by another host meanwhile: the final board, and nothing goes out', async () => {
    reload(unsent())
    server.other(scores('g2', 11, 9), true)
    await open()
    await settle()
    expect(d.ended).toBe(true)
    expectSame(d.session, server.session())
    expect(publishLiveStack).not.toHaveBeenCalled()
    expect(d.statuses.at(-1)).toEqual({ state: 'stopped', reason: 'ended' })
  })
})

// ---------- a board that can't be hosted from ----------

describe('a board this device can’t run the session from (T12.5)', () => {
  /** What an older page publishes: the board without what a host needs. */
  const older = (s: Session): LiveSnapshot => {
    const board = buildSnapshot(s)
    delete board.save
    return fromDb(board)
  }
  /** A session whose whole board is just over 64 KB, so it goes out without `save`. */
  function tooLongToHost(): Session {
    let s = start(12)
    for (let i = 0; i < 40; i++) s = after(s, T0 + i * 60_000, scores(s.games.find((g) => g.status === 'playing')!.id))
    const named = (n: number): Session => ({ ...s, players: s.players.map((p, i) => (i === 0 ? { ...p, name: 'x'.repeat(n) } : p)) })
    let [lo, hi] = [1, 70_000]
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (buildSnapshot(named(mid)).save === undefined) hi = mid
      else lo = mid
    }
    return named(hi)
  }

  it('from another host: it stops publishing, keeps its own board and says why', async () => {
    d.publisher.receive({ version: 4, snapshot: older(after(base, T1, scores('g2'))), ended: false })
    await settle()
    expect(d.statuses.at(-1)).toEqual({ state: 'stopped', reason: 'cannot_follow' })
    expect(d.boards).toEqual([])
    expectSame(d.session, base)
    d.act(scores('g1'))
    await settle()
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('found when its own change is refused: the change stays on this device, and isn’t sent', async () => {
    server.board = { version: 4, snapshot: older(after(base, T1, scores('g2'))), ended: false }
    d.act(scores('g1'))
    const mine = d.session
    await settle()
    expect(d.statuses.at(-1)).toEqual({ state: 'stopped', reason: 'cannot_follow' })
    expectSame(d.session, mine)
    expect(server.board.version).toBe(4)
  })

  it('the one that sent it carries on alone: its own board, heard before its answer, doesn’t stop it', async () => {
    const long = tooLongToHost()
    expect(buildSnapshot(long).save).toBeUndefined()
    expect(snapshotFits(buildSnapshot(long))).toBe(true)
    d.publisher.stop()
    base = long
    server = new Server(null, 3)
    server.latency = 100
    d = hostDevice(long, 3)
    d.act((s) => addCourt(s))
    await pass(150)
    expect(server.board.snapshot!.save).toBeUndefined()
    d.publisher.receive(server.board)
    await settle()
    expect(d.statuses.at(-1)).toEqual({ state: 'live' })
    d.act(adds('Mo'))
    await settle()
    expect(server.board.version).toBe(5)
    expect(d.boards).toEqual([])
  })

  it('nor does it after a reload: its own board isn’t another host’s', async () => {
    const long = tooLongToHost()
    d.publisher.stop()
    base = long
    server = new Server(long, 3)
    expect(server.board.snapshot!.save).toBeUndefined()
    d = hostDevice(long, 3, { session: long, ended: false })
    d.publisher.receive(await server.read(KEY.code))
    await settle()
    expect(d.statuses.filter((s) => s.state === 'stopped')).toEqual([])
    expect(publishLiveStack).not.toHaveBeenCalled()
    d.act((s) => addCourt(s))
    await settle()
    expect(server.board.version).toBe(4)
    expect(d.statuses.at(-1)).toEqual({ state: 'live' })
  })
})

// ---------- gone, and stopped ----------

describe('a stack that no longer exists, and a publisher that stopped (T12.5)', () => {
  it('gone() stops for good as not_found, and drops what waited', async () => {
    d.act(adds('Mo'))
    await flush()
    d.act(scores('g1'))
    d.publisher.gone()
    await settle()
    expect(d.statuses.at(-1)).toEqual({ state: 'stopped', reason: 'not_found' })
    expect(publishLiveStack).toHaveBeenCalledTimes(1)
    d.act(adds('Ned'))
    await settle()
    expect(publishLiveStack).toHaveBeenCalledTimes(1)
  })

  it('after stop() (Start over, leaving the page) a board changes nothing here any more', async () => {
    d.act(adds('Mo'))
    await flush()
    const said = d.statuses.length
    const mine = d.session
    d.publisher.stop()
    await pass(1200)
    d.publisher.receive(server.other(scores('g2')))
    d.publisher.receive(boardOf(6, base, true))
    d.publisher.gone()
    await settle()
    expect(d.boards).toEqual([])
    expectSame(d.session, mine)
    expect(d.versions.at(-1)).toBe(4)
    expect(d.statuses).toHaveLength(said)
  })

  it('stopped while the newest board was being read: nothing comes of it', async () => {
    let answer: (v: LiveStackView) => void = () => {}
    getLiveStack.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    server.other(scores('g2'))
    d.act(scores('g1'))
    await flush()
    const said = d.statuses.length
    d.publisher.stop()
    answer(await server.read(KEY.code))
    await settle()
    expect(d.boards).toEqual([])
    expect(d.statuses).toHaveLength(said)
    expect(publishLiveStack).toHaveBeenCalledTimes(1)
  })

  it('a read that fails after a refusal shows Reconnecting, then the change goes on top all the same', async () => {
    server.other(scores('g2', 11, 9))
    getLiveStack.mockRejectedValueOnce(new LiveError('unknown'))
    d.act(scores('g1'))
    await flush()
    expect(d.statuses.at(-1)).toEqual({ state: 'reconnecting' })
    await pass(RETRY_AFTER_NETWORK_MS)
    await settle()
    expectBoth(after(base, T1, scores('g2', 11, 9), scores('g1')))
    expect(d.statuses.at(-1)).toEqual({ state: 'live' })
  })
})
