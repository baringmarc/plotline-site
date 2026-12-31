// T12.5 Several hosts on one live session: two and three devices at random (TASKS.md Milestone 12; SPEC §4 "Several
// hosts"; court-booking-system docs/PLATFORM.md §4 "Live stacks", Hosts).
// Acceptance: "Random runs of two and three devices over every format end with the same board on each and no scored game
// lost."
//
// Every device is a real publisher and the real engine; only the network is made up. One server in memory checks as the
// database does (`ended`, then `stale_version`, then `too_fast` under 1 s) and hands every board it stores to every
// device, a little later. The devices share one clock, so two of them often act in the same millisecond, on boards that
// give one id to different games or players.
//
// No scored game lost: every result a device enters is on the final board, on its own court and for its own winners, or
// that device was told it was dropped, or took it back itself. In points each result has a score of its own, so each is
// followed by name; with the winner only they are counted.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  StackError,
  addCourt,
  addMatch,
  addPairs,
  addPlayers,
  backInLine,
  cancelMatch,
  closeCourt,
  createSession,
  fillCourts,
  gameWinner,
  keepCourt,
  lockPair,
  matchCandidates,
  recordScore,
  recordWinner,
  removePlayer,
  replaceCandidates,
  replacePlayer,
  serialize,
  setLevel,
  skipGame,
  timeOut,
  unlockPair,
  type NewPlayer,
} from '../engine'
import type { Format, Game, Level, Play, Scoring, Session, Team } from '../types'
import { LiveError, type LiveBroadcast, type LiveErrorCode, type LiveStackView, type PublishInput, type PublishReply } from './api'
import type { Change, IdOf } from './changes'
import { createLivePublisher, type LiveStatus } from './publisher'
import { buildSnapshot, hostSession, readSnapshot, type LiveSnapshot } from './snapshot'

const publishLiveStack = vi.fn<(input: PublishInput) => Promise<PublishReply>>()
const getLiveStack = vi.fn<(code: string) => Promise<LiveStackView | null>>()

vi.mock('./api', async () => {
  const actual = await vi.importActual<typeof import('./api')>('./api')
  return {
    ...actual,
    publishLiveStack: (input: PublishInput) => publishLiveStack(input),
    getLiveStack: (code: string) => getLiveStack(code),
  }
})

// ---------- chance ----------

/** A small seeded generator, so a failure repeats: `rnd(n)` is a whole number from 0 up to n. */
function rng(seed: number) {
  let x = seed
  return (n: number) => {
    x = (x * 16807) % 2147483647
    return x % n
  }
}
type Rnd = ReturnType<typeof rng>
const pick = <T>(rnd: Rnd, list: readonly T[]): T => list[rnd(list.length)]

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
const SETUPS = COMBOS.flatMap(([format, play]) =>
  (['points', 'winner'] as const).flatMap((scoring) => ([2, 3] as const).map((devices): [Format, Play, Scoring, number] => [format, play, scoring, devices])),
)

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu', 'Niña', 'Jo-Jo', 'Mo "Ace"', 'Ned, Jr.']
/** Just before midnight in Manila (UTC+8): every run goes on into the next day there. */
const T0 = Date.parse('2026-12-30T23:59:40+08:00')

function randomStart(format: Format, play: Play, scoring: Scoring, seed: number, rnd: Rnd): Session {
  const people = NAMES.slice(0, 8 + rnd(9)).map((name): NewPlayer => (rnd(3) === 0 ? name : { name, level: (1 + rnd(3)) as Level }))
  const base = { format, play, scoring, courts: 1 + rnd(3) }
  // A Round Robin is all pairs or none: every other one is played in pairs.
  if (format === 'round-robin' && play === 'doubles' && seed % 2 === 0) {
    const pairs = people.slice(0, 2 * Math.floor(people.length / 2)).flatMap((p, i, all): [NewPlayer, NewPlayer][] => (i % 2 ? [] : [[p, all[i + 1]]]))
    return createSession({ ...base, pairs })
  }
  return createSession({ ...base, names: people })
}

// ---------- the network ----------

const KEY = (device: number) => ({ code: `STACK#${device}`, secret: 'SECRET' })
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

/**
 * One stack on the server, and every device's line to it. Requests, answers and boards each take up to 300 ms. On a bad
 * network boards also come out of order or not at all, answers go missing, and a device can be offline for a while.
 */
class Network {
  board: LiveBroadcast
  lastAt = -Infinity
  refused: LiveErrorCode[] = []
  devices: Device[] = []
  /** When the last board handed to each device gets there, so the next doesn't overtake it. */
  arrives: number[] = []
  bad: boolean
  rnd: Rnd
  constructor(session: Session, rnd: Rnd, bad: boolean) {
    this.board = { version: 1, snapshot: this.fromDb(buildSnapshot(session)), ended: false }
    this.rnd = rnd
    this.bad = bad
  }
  /** A board as it comes back from the database: other objects, the same content. */
  fromDb = (s: LiveSnapshot): LiveSnapshot => readSnapshot(JSON.parse(JSON.stringify(s)))!
  session = () => hostSession(this.board.snapshot!)!
  delay = () => 20 + this.rnd(280)
  caller = (code: string) => this.devices[Number(code.split('#')[1])]

  publish = async (input: PublishInput): Promise<PublishReply> => {
    const device = this.caller(input.code)
    await wait(this.delay())
    if (!device.online) throw new LiveError('unknown')
    const refuse = async (code: LiveErrorCode) => {
      this.refused.push(code)
      await wait(this.delay())
      throw new LiveError(code)
    }
    if (this.board.ended) return refuse('ended')
    if (input.version <= this.board.version) return refuse('stale_version')
    if (Date.now() - this.lastAt < 1000) return refuse('too_fast')
    this.lastAt = Date.now()
    this.board = { version: input.version, snapshot: this.fromDb(input.snapshot), ended: input.end ?? false }
    this.broadcast()
    const answered = !(this.bad && this.rnd(6) === 0)
    await wait(this.delay())
    if (!answered) throw new LiveError('unknown')
    return { version: input.version, expiresAt: '2026-12-31T15:00:00Z' }
  }

  broadcast() {
    const { version, snapshot, ended } = this.board
    this.devices.forEach((device, i) => {
      if (this.bad && this.rnd(6) === 0) return
      let at = Date.now() + this.delay()
      if (!this.bad) at = this.arrives[i] = Math.max(at, this.arrives[i] ?? 0)
      setTimeout(() => {
        if (device.online) device.publisher.receive({ version, snapshot: this.fromDb(snapshot!), ended })
      }, at - Date.now())
    })
  }

  read = async (code: string): Promise<LiveStackView> => {
    const device = this.caller(code)
    await wait(this.delay())
    if (!device.online) throw new LiveError('unknown')
    const { version, snapshot, ended } = this.board
    await wait(this.delay())
    return { title: '', courts: 1, version, snapshot: this.fromDb(snapshot!), ended, expiresAt: '2026-12-31T15:00:00Z', venue: null }
  }

  /** The device's channel is back: it reads the stack, as the page does. */
  async back(device: Device) {
    device.online = true
    device.publisher.receive(await this.read(KEY(this.devices.indexOf(device)).code))
  }
}

// ---------- a device ----------

type Do = (s: Session, now: number, id: IdOf) => Session
const same: IdOf = (id) => id

/** A result or an added player, followed to the end. `undo` is the text of the undo that took it back. */
type Entry = { text: string; device: number; undo?: string; add?: string; result?: { a: number; b: number; court: number; winners: string[] } }
type Step = { from: Session; entry?: Entry }

/** A device as the page drives it: one session on screen, its changes handed to the publisher, its undo steps. */
function createDevice(index: number, session: Session) {
  let steps: Step[] = []
  const d = {
    session,
    online: true,
    ended: false,
    version: 1,
    status: null as LiveStatus | null,
    /** What the host was told was dropped. */
    told: [] as string[],
    publisher: createLivePublisher({
      key: { ...KEY(index), version: 1 },
      onStatus: (s) => {
        d.status = s
      },
      onVersion: (v) => {
        d.version = v
      },
      onBoard: (b) => {
        d.session = b.session
        d.ended = b.ended
        d.told.push(...b.dropped.map((c) => c.text!))
        steps = []
      },
    }),
    /** False when the rules refuse it, or when it changes nothing. */
    act(fn: Do, text: string, entry?: Entry): boolean {
      const from = d.session
      const now = Date.now()
      const run = (s: Session, id: IdOf) => fillCourts(fn(s, now, id), now)
      let next: Session
      try {
        next = run(from, same)
      } catch (e) {
        if (e instanceof StackError) return false
        throw e
      }
      if (serialize(next) === serialize(from)) return false
      d.session = next
      steps.push({ from, entry })
      const change: Change = { from, run, text }
      d.publisher.submit(next, change)
      return true
    },
    /** False with nothing to take back. */
    undo(text: string): boolean {
      const step = steps.pop()
      if (!step) return false
      const from = d.session
      d.session = step.from
      if (step.entry) step.entry.undo = text
      const change: Change = { from, back: step.from, text }
      d.publisher.submit(step.from, change)
      return true
    },
    end() {
      steps = []
      d.ended = true
      d.publisher.end(d.session)
    },
  }
  return d
}
type Device = ReturnType<typeof createDevice>

// ---------- what the hosts do ----------

const nameOf = (s: Session, id: string) => s.players.find((p) => p.id === id)!.name
const names = (s: Session, team: Team) => team.map((id) => nameOf(s, id)).sort()
const playing = (s: Session) => s.games.filter((g) => g.status === 'playing')
/** Who is on that court, said the same on every board. */
const lineUp = (s: Session, g: Game) => `${g.court}: ${[...names(s, g.teamA), ...names(s, g.teamB)].sort().join(', ')}`

/** Everything entered in one run, and the devices that enter it. */
class Night {
  entries: Entry[] = []
  /** How many games were scored by two devices, neither having heard of the other. */
  twice = 0
  undos = 0
  steps = 0
  devices: Device[]
  rnd: Rnd
  constructor(devices: Device[], rnd: Rnd) {
    this.devices = devices
    this.rnd = rnd
  }

  /** The device ends this game, with a score no other game has or with a winner. False when it couldn't. */
  score(index: number, game: Game): boolean {
    const { rnd } = this
    const d = this.devices[index]
    const k = this.entries.length
    const side = rnd(2) ? 'A' : 'B'
    const text = `result ${k}`
    const [high, low] = [11 + Math.floor(k / 11), k % 11]
    const [a, b] = side === 'A' ? [high, low] : [low, high]
    const winners = names(d.session, side === 'A' ? game.teamA : game.teamB)
    const entry: Entry = { text, device: index, result: { a, b, court: game.court, winners } }
    const only = d.session.scoring === 'winner'
    const done = d.act((s, now, id) => (only ? recordWinner(s, id(game.id), side, now) : recordScore(s, id(game.id), a, b, now)), text, entry)
    if (done) this.entries.push(entry)
    return done
  }

  add(index: number, name: string) {
    const entry: Entry = { text: `add ${this.entries.length}`, device: index, add: name }
    const paired = this.devices[index].session.format === 'round-robin' && this.devices[index].session.players.some((p) => p.partner)
    if (this.devices[index].act((s) => (paired ? addPairs(s, [[name, `${name} & co`]]) : addPlayers(s, [name])), entry.text, entry)) this.entries.push(entry)
  }

  /** Two devices score one game, in the same moment or while the first board is still on its way. */
  async scoreTwice() {
    const [i, j] = this.rnd(2) ? [0, 1] : [this.devices.length - 1, 0]
    const [one, other] = [this.devices[i], this.devices[j]]
    if (one.ended || other.ended) return
    for (const g of playing(one.session)) {
      const h = playing(other.session).find((x) => lineUp(other.session, x) === lineUp(one.session, g))
      if (!h) continue
      const first = this.score(i, g)
      if (this.rnd(2)) await pass(this.rnd(15))
      if (this.score(j, h) && first) this.twice++
      return
    }
  }

  undo(index: number) {
    if (!this.devices[index].ended && this.devices[index].undo(`undo ${this.steps++}`)) this.undos++
  }

  /** A result entered and taken back: before it is published, on its way, or after. */
  async changeMind(index: number) {
    const d = this.devices[index]
    const on = playing(d.session)
    if (d.ended || on.length === 0) return
    this.score(index, pick(this.rnd, on))
    await pass(pick(this.rnd, [0, 100, 500, 2200]))
    this.undo(index)
  }

  /** One thing a host does on the board, picked at random. */
  change(index: number) {
    const { rnd } = this
    const d = this.devices[index]
    if (d.ended) return
    const s = d.session
    const on = playing(s)
    const someone = pick(rnd, s.players).id
    const other = pick(rnd, s.players).id
    const text = `change ${this.steps++}`
    const act = (fn: Do) => void d.act(fn, text)
    const what = rnd(28)
    if (what < 10) {
      if (on.length) this.score(index, pick(rnd, on))
      return
    }
    switch (what) {
      case 10:
      case 11:
      case 12:
        return this.undo(index)
      case 13: {
        const g = pick(rnd, on)?.id
        return g ? act((x, _now, id) => skipGame(x, id(g))) : undefined
      }
      case 14:
        // Not too often, or nobody is left.
        return s.players.filter((p) => p.status !== 'removed').length > 8 ? act((x, _now, id) => removePlayer(x, id(someone))) : undefined
      case 15:
        return act((x, _now, id) => timeOut(x, id(someone)))
      case 16: {
        const back = s.players.find((p) => p.status === 'out')?.id
        return back ? act((x, _now, id) => backInLine(x, id(back))) : undefined
      }
      case 17:
        return act((x, _now, id) => lockPair(x, id(someone), id(other)))
      case 18:
        return act((x, _now, id) => unlockPair(x, id(someone)))
      case 19: {
        const level = pick(rnd, [1, 2, 3, null] as const)
        return act((x, _now, id) => setLevel(x, id(someone), level))
      }
      case 20: {
        const sides = matchCandidates(s).filter((side) => side.length === (s.play === 'singles' ? 1 : 2))
        const solos = matchCandidates(s).filter((side) => side.length === 1)
        const teams = sides.length > 1 ? sides : solos.length > 3 ? [[solos[0][0], solos[1][0]], [solos[2][0], solos[3][0]]] : null
        return teams ? act((x, _now, id) => addMatch(x, teams[0].map(id) as Team, teams[1].map(id) as Team)) : undefined
      }
      case 21:
        return act((x, _now, id) => cancelMatch(x, id(someone)))
      case 22:
      case 23: {
        if (on.length === 0) return
        const g = pick(rnd, on)
        const out = pick(rnd, [...g.teamA, ...g.teamB])
        const coming = replaceCandidates(s, g.id, out)
        const who = coming.length && rnd(2) ? pick(rnd, coming)[0] : undefined
        const then = rnd(2) ? 'front' : 'out'
        return act((x, _now, id) => replacePlayer(x, id(g.id), id(out), who && id(who), then))
      }
      case 24: {
        const court = 1 + rnd(s.courts)
        return act((x) => closeCourt(x, court))
      }
      case 25: {
        const court = 1 + rnd(s.courts)
        const opens = rnd(2) === 0
        return act((x) => (opens ? addCourt(x) : keepCourt(x, court)))
      }
      default:
        return this.add(index, `${pick(rnd, ['Left', 'Right', 'Third'])} ${this.entries.length}`)
    }
  }
}

// ---------- a run ----------

type Seen = { twice: number; stale: number; told: number; undone: number; scored: number }

async function run([format, play, scoring, count]: [Format, Play, Scoring, number], seed: number, how: { bad: boolean; ends: boolean }, seen: Seen) {
  const rnd = rng(seed * 7919 + count * 104729 + COMBOS.findIndex(([f, p]) => f === format && p === play))
  const label = `seed ${seed}${how.bad ? ', bad network' : ''}${how.ends ? ', ended' : ''}`
  vi.setSystemTime(T0)
  const first = fillCourts(randomStart(format, play, scoring, seed, rnd), T0)
  const net = new Network(first, rnd, how.bad)
  publishLiveStack.mockImplementation(net.publish)
  getLiveStack.mockImplementation(net.read)
  const devices = (net.devices = Array.from({ length: count }, (_, i) => createDevice(i, net.session())))
  const night = new Night(devices, rnd)
  const { entries } = night

  /** Everyone does something, one after the other or in the same millisecond, and the boards travel. */
  const moments = async (n: number) => {
    for (let i = 0; i < n; i++) {
      if (how.bad && rnd(8) === 0) {
        const d = pick(rnd, devices)
        if (d.online) d.online = false
        else await Promise.all([net.back(d), pass(600)])
      }
      const what = rnd(7)
      if (what === 0) await night.scoreTwice()
      else if (what === 1) devices.forEach((_, j) => night.change(j))
      else if (what === 2 && !devices.some((d) => d.ended)) {
        // The same player, added on two devices at once.
        night.add(0, `Both ${i}`)
        night.add(1, `Both ${i}`)
      } else if (what === 3) await night.changeMind(rnd(count))
      else night.change(rnd(count))
      await pass(pick(rnd, [0, 120, 400, 900, 1600, 2600]))
    }
  }
  await moments(36)
  if (how.ends) {
    // One host ends it; the others, who haven't heard, go on for a moment.
    devices.forEach((_, j) => night.change(j))
    devices[rnd(count)].end()
    await moments(4)
  }
  // Everyone is back, and what waited goes out.
  for (let i = 0; i < 2; i++) {
    await Promise.all([...devices.map((d) => net.back(d)), pass(40_000)])
  }

  // The same board on each.
  const final = net.session()
  expect(net.board.ended, `${label}: ended on the server`).toBe(how.ends)
  devices.forEach((d, i) => {
    const who = `${label}, device ${i}`
    if (serialize(d.session) !== serialize(final)) expect(JSON.parse(serialize(d.session)), `${who}: its board`).toEqual(JSON.parse(serialize(final)))
    expect(d.ended, `${who}: ended`).toBe(how.ends)
    if (how.ends) expect(d.status, `${who}: its status`).toEqual({ state: 'stopped', reason: 'ended' })
    else {
      expect(d.status?.state, `${who}: its status`).not.toBe('stopped')
      expect(d.version, `${who}: its version`).toBe(net.board.version)
    }
    expect(new Set(d.told).size, `${who}: nothing is told twice`).toBe(d.told.length)
    d.publisher.stop()
  })

  // No scored game lost, and nobody entered twice.
  const scored = final.games.filter((g) => g.status === 'scored')
  const told = (e: Entry) => devices[e.device].told.includes(e.text)
  const undoTold = (e: Entry) => e.undo !== undefined && devices[e.device].told.includes(e.undo)
  let there = 0
  for (const e of entries) {
    const say = (what: string) => `${label}, device ${e.device}, ${e.text}: ${what}`
    if (e.undo) expect(told(e), say('undone by its own host, and still told as dropped')).toBe(false)
    const stands = e.undo ? undoTold(e) : !told(e)
    if (e.result && stands) there++
    let on: boolean
    if (e.add) on = final.players.some((p) => p.name === e.add)
    else if (scoring === 'points') {
      const { a, b, court, winners } = e.result!
      const [high, low] = [Math.max(a, b), Math.min(a, b)]
      const games = scored.filter((g) => Math.max(g.scoreA!, g.scoreB!) === high && Math.min(g.scoreA!, g.scoreB!) === low)
      expect(games.length, say('how many games have this score')).toBeLessThanOrEqual(1)
      on = games.length === 1
      if (on) {
        const [g] = games
        expect(g.court, say('its court')).toBe(court)
        if (!g.replaced) expect(names(final, gameWinner(g) === 'A' ? g.teamA : g.teamB), say('who won')).toEqual(winners)
      }
    } else continue
    // Added on two devices, it is there for both of them: one takes it back for both, one alone keeps it.
    if (e.add?.startsWith('Both') && (!stands || entries.some((x) => x.add === e.add && x.undo))) continue
    // An undo whose answer never came may be told although it went through.
    if (how.bad && e.undo && stands) continue
    expect(on, say(stands ? 'neither on the final board nor told' : 'told or undone, and still on the final board')).toBe(stands)
  }
  if (scoring === 'winner') expect(scored.length, `${label}: results on the final board`).toBe(there)
  const people = final.players.filter((p) => p.status !== 'removed').map((p) => p.name)
  expect(people.filter((name, i) => people.indexOf(name) !== i), `${label}: in the session twice`).toEqual([])

  seen.twice += night.twice
  seen.stale += net.refused.filter((code) => code === 'stale_version').length
  seen.told += devices.reduce((n, d) => n + d.told.length, 0)
  seen.undone += night.undos
  seen.scored += scored.length
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('several hosts at random: the same board on each, and no scored game lost (T12.5)', () => {
  it.each(SETUPS)(
    '%s, %s, %s, %i devices',
    async (...setup) => {
      const seen: Seen = { twice: 0, stale: 0, told: 0, undone: 0, scored: 0 }
      // With the winner only, a lost answer can't be told from the other host's same result, so that network is a good one.
      const bad = setup[2] === 'points'
      await run(setup, 1, { bad: false, ends: false }, seen)
      await run(setup, 2, { bad, ends: false }, seen)
      await run(setup, 3, { bad: false, ends: true }, seen)
      await run(setup, 4, { bad, ends: true }, seen)
      // The runs did reach what this is about.
      expect(Object.entries(seen).filter(([, n]) => n === 0), 'never came up').toEqual([])
    },
    30_000,
  )
})
