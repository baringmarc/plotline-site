// T12.5 Several hosts on one live session: the board (TASKS.md Milestone 12; SPEC §4 "Several hosts", "Undo").
// Do: "every device holding the key follows the live channel and shows the newest board. A change made here that wasn't
// published yet is applied again on top of the newest board; if it no longer fits … it is dropped and the message says
// so … Undo steps clear when another host's board arrives … End session by any host ends it for all; Start over leaves
// the live session on that device only and says so."
// SPEC: "Its new games move the banner and, with Voice on, are called out once each, whoever started them; so is a player
// replaced. An undo made elsewhere isn't. What the score pad plays to stays the device's own, and so does Voice. An open
// dialog stays open unless the board took away what it was for".
//
// Plan names: `paddleStack.board.notKept(count, what?)`, `paddleStack.restartLiveConfirm`,
// `paddleStack.live.stopped.cannot_follow`; `Act = (fn: (s, now, id) => Session, message?) => void`.
//
// The live API is mocked (never the network): a server in memory with the database's checks. The other host is the test,
// which stores a board there; the page hears of it on its channel, or only from a read when the test says so. The page,
// the hook, the publisher, the key and the saved session are the real ones.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { supabase } from '../../lib/supabase'
import { paddleStack } from '../../config/site'
import { addMatch, addPlayers, createSession, fillCourts, recordScore, recordWinner, replacePlayer, serialize, timeOut } from './engine'
import { LiveError, type LiveBroadcast, type LiveHandlers, type LiveStackView, type PublishInput, type PublishReply } from './live/api'
import { LIVE_KEY_STORAGE_KEY, loadLiveKey, saveLiveKey } from './live/liveKey'
import { buildSnapshot, hostSession, readSnapshot, type LiveSnapshot } from './live/snapshot'
import { StackPage } from './StackPage'
import { STACK_STORAGE_KEY, loadStack, saveStack, saveVoicePref } from './storage'
import type { Session, Team } from './types'
import { callOutText, swapText } from './voice'

const publishLiveStack = vi.fn<(input: PublishInput) => Promise<PublishReply>>()
const getLiveStack = vi.fn<(code: string) => Promise<LiveStackView | null>>()
type Join = { code: string; handlers: LiveHandlers; open: boolean }
let joins: Join[] = []

vi.mock('./live/api', async () => {
  const actual = await vi.importActual<typeof import('./live/api')>('./live/api')
  return {
    ...actual,
    goLive: vi.fn(),
    publishLiveStack: (input: PublishInput) => publishLiveStack(input),
    getLiveStack: (code: string) => getLiveStack(code),
    subscribeLiveStack: (code: string, handlers: LiveHandlers) => {
      const join: Join = { code, handlers, open: true }
      joins.push(join)
      return () => {
        join.open = false
      }
    },
  }
})

const announce = vi.fn<(text: string) => boolean>()
let speakable = false
vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: () => speakable, announce: (text: string) => announce(text), requestWakeLock: () => Promise.resolve(() => {}) }
})

// qr-creator draws on a real canvas, which jsdom lacks.
vi.mock('qr-creator', () => ({ default: { render: vi.fn() } }))

const { board, end, ended, live, session: header, tv } = paddleStack

class MemoryStorage {
  #items = new Map<string, string>()
  getItem(k: string) {
    return this.#items.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.#items.set(k, String(v))
  }
  removeItem(k: string) {
    this.#items.delete(k)
  }
}

// ---------- the stack on the server, and the other host ----------

const KEY = { code: 'CODE123', secret: 'SECRET456' }
/** Just before midnight in Manila (UTC+8): what happens on the board runs into the next day there. */
const T0 = Date.parse('2026-12-30T23:50:00+08:00')
const T1 = Date.parse('2026-12-30T23:59:58+08:00')

/** A board as it comes back from the database: other objects, the same content. */
const fromDb = (s: LiveSnapshot): LiveSnapshot => readSnapshot(JSON.parse(JSON.stringify(s)))!
let stored: LiveBroadcast
const published = () => hostSession(stored.snapshot!)!

type Do = (s: Session, now: number) => Session
/** The other host changes the newest board and publishes it; this page hears of it, or not. */
async function otherHost(fn: Do, { ends = false, heard = true } = {}): Promise<Session> {
  const now = Date.now()
  const next = fillCourts(fn(published(), now), now)
  stored = { version: stored.version + 1, snapshot: fromDb(buildSnapshot(next)), ended: ends }
  if (heard) await hears(stored)
  return next
}
/** A board comes in on the page's channel. */
const hears = (msg: LiveBroadcast) =>
  act(async () => {
    joins.filter((j) => j.open).forEach((j) => j.handlers.onSnapshot(msg))
    await vi.advanceTimersByTimeAsync(0)
  })

// ---------- sessions ----------

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu']
type Start = Partial<Parameters<typeof createSession>[0]>
/** 2 courts: g1 Ana & Cy v Ben & Dee, g2 Eli & Gus v Fay & Hal; Ida, Jo, Kit and Lu wait. */
const twelve = (more: Start = {}) => fillCourts(createSession({ format: 'fair', courts: 2, names: NAMES, ...more }), T0)

const nameOf = (s: Session, id: string) => s.players.find((p) => p.id === id)!.name
const player = (s: Session, name: string) => s.players.find((p) => p.name === name)!
const idOf = (s: Session, name: string) => player(s, name).id
const has = (s: Session, name: string) => s.players.some((p) => p.name === name)
const team = (s: Session, ...names: string[]) => names.map((n) => idOf(s, n)) as Team
const label = (s: Session, t: Team) => t.map((id) => nameOf(s, id)).join(' & ')
const on = (s: Session, court: number) => s.games.find((g) => g.status === 'playing' && g.court === court)!
/** "Ida & Kit v Jo & Lu": the game on that court. */
const teams = (s: Session, court: number) => `${label(s, on(s, court).teamA)} v ${label(s, on(s, court).teamB)}`
const wins =
  (game: string, a = 11, b = 7): Do =>
  (s, now) =>
    s.scoring === 'winner' ? recordWinner(s, game, a > b ? 'A' : 'B', now) : recordScore(s, game, a, b, now)

// ---------- the page ----------

interface Opened {
  /** What this device had saved, when it isn't the published board. */
  saved?: Session
  ended?: boolean
  /** This device holds the key. */
  key?: boolean
  path?: string
}
/** The page opened on a session that is live as version 4. */
async function openPage(session: Session = twelve(), { saved = session, ended: isEnded = false, key = true, path = '/paddle-stack' }: Opened = {}) {
  stored = { version: 4, snapshot: fromDb(buildSnapshot(session)), ended: false }
  return openAgain({ saved, ended: isEnded, key, path })
}
/** The page opened with what is saved on this device, whatever is on the server now. */
async function openAgain({ saved, ended: isEnded = false, key = true, path = '/paddle-stack' }: Opened) {
  saveStack({ session: saved!, ended: isEnded })
  if (key) saveLiveKey({ ...KEY, version: 4 })
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <StackPage />
    </MemoryRouter>,
  )
  await pass(0)
  return view
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
/** Long enough for everything waiting to go out; the message (10 s) is still there. */
const settle = () => pass(6_000)

const saved = () => loadStack()!.session
const click = (el: HTMLElement) => fireEvent.click(el)
const button = (name: string) => screen.getByRole('button', { name })
const dialog = (name: string) => screen.getByRole('dialog', { name })
const noDialog = (name: string) => expect(screen.queryByRole('dialog', { name })).toBeNull()
const inDialog = (name: string, item: string) => click(within(dialog(name)).getByRole('button', { name: item }))
const court = (n: number) => screen.getByRole('region', { name: `${board.court} ${n}` })

/** Taps the side that won on court `n`. In points, the score sheet opens. */
function tap(n: number, side: 'A' | 'B') {
  const s = saved()
  click(within(court(n)).getByRole('button', { name: board.sideWon(label(s, side === 'A' ? on(s, n).teamA : on(s, n).teamB), n) }))
}
const loserHad = (n: number, points: number) => inDialog(board.score.title(n), board.score.points(points))
/** The game on court `n` ends 11 to `loser` for that side; in Winner only, with the winner alone. */
function score(n: number, side: 'A' | 'B' = 'A', loser = 7) {
  tap(n, side)
  if (saved().scoring !== 'winner') loserHad(n, loser)
}
function courtMenu(n: number, item: string) {
  click(within(court(n)).getByRole('button', { name: board.courtOptions(n) }))
  inDialog(board.courtMenu(n), item)
}
function openReplace(n: number, out: string) {
  courtMenu(n, board.replaceOpen)
  inDialog(board.courtMenu(n), out)
}
function replaceBy(out: string, comesIn: string) {
  const box = within(dialog(board.replaceTitle([out])))
  const option = box.getByRole<HTMLOptionElement>('option', { name: comesIn })
  fireEvent.change(box.getByLabelText(board.replaceIn), { target: { value: option.value } })
  click(box.getByRole('button', { name: board.replaceFront }))
}
function add(name: string) {
  fireEvent.change(screen.getByLabelText(board.addLabel), { target: { value: name } })
  click(button(board.addSubmit))
}
const openPlayer = (...names: string[]) => click(button(board.playerOptions(names)))
function playerMenu(names: string[], item: string) {
  openPlayer(...names)
  inDialog(names.join(' & '), item)
}
function pairUp(a: string, b: string) {
  playerMenu([a], board.pair)
  inDialog(a, b)
}
function pickMatch(...names: [string, string, string, string]) {
  click(button(board.matchButton))
  const sheet = within(dialog(board.matchTitle))
  const pickers = [
    board.matchPickLabel(board.matchTeamA, 1),
    board.matchPickLabel(board.matchTeamA, 2),
    board.matchPickLabel(board.matchTeamB, 1),
    board.matchPickLabel(board.matchTeamB, 2),
  ]
  pickers.forEach((picker, i) => {
    const select = sheet.getByLabelText(picker)
    fireEvent.change(select, { target: { value: within(select).getByRole<HTMLOptionElement>('option', { name: names[i] }).value } })
  })
}
function sessionMenu(item: string) {
  click(button(header.menu))
  inDialog(header.menu, item)
}
/** Undo as the session menu has it: on, or off with nothing to take back. */
function canUndo() {
  click(button(header.menu))
  const menu = within(dialog(header.menu))
  const enabled = !(menu.getByRole<HTMLButtonElement>('button', { name: board.undo })).disabled
  fireEvent.keyDown(window, { key: 'Escape' })
  return enabled
}
/** The status messages on screen that say something. */
const messages = () => screen.queryAllByRole('status').filter((el) => el.textContent?.trim())
const says = (text: string) => messages().some((el) => el.textContent!.includes(text))
const GOT_THERE_FIRST = /another host got there first/i
const told = () => messages().filter((el) => GOT_THERE_FIRST.test(el.textContent!))

/** Two sessions are the same one: the same saved text, said field by field when they aren't. */
function expectSame(got: Session, want: Session, where?: string) {
  if (serialize(got) !== serialize(want)) expect(JSON.parse(serialize(got)), where).toEqual(JSON.parse(serialize(want)))
}
/** The board on this device and the published one are the same, and what is on screen is that board. */
function expectSameBoards() {
  expectSame(saved(), published(), 'on this device')
  for (const g of saved().games.filter((x) => x.status === 'playing')) {
    expect(within(court(g.court)).getByRole('button', { name: board.sideWon(label(saved(), g.teamA), g.court) })).toBeInTheDocument()
    expect(within(court(g.court)).getByRole('button', { name: board.sideWon(label(saved(), g.teamB), g.court) })).toBeInTheDocument()
  }
}
/** Something is published now, so whatever comes next waits 2 s: it isn't published when the other host's board comes. */
async function inTheGap() {
  add('Zed')
  await pass(0)
  expect(stored.version).toBe(5)
}

beforeEach(() => {
  joins = []
  speakable = false
  announce.mockReset().mockReturnValue(true)
  vi.spyOn(supabase, 'channel')
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  vi.useFakeTimers()
  vi.setSystemTime(T1)
  publishLiveStack.mockReset().mockImplementation(async (input) => {
    expect(input).toMatchObject(KEY)
    if (stored.ended) throw new LiveError('ended')
    if (input.version <= stored.version) throw new LiveError('stale_version')
    stored = { version: input.version, snapshot: fromDb(input.snapshot), ended: input.end ?? false }
    return { version: input.version, expiresAt: '2026-12-31T15:00:00Z' }
  })
  getLiveStack.mockReset().mockImplementation(async (code) => {
    expect(code).toBe(KEY.code)
    return { ...stored, title: '', courts: 2, expiresAt: '2026-12-31T15:00:00Z', venue: null }
  })
})
afterEach(() => {
  // No test here opens a real Realtime socket (Supabase's own channel is never reached).
  expect(supabase.channel).not.toHaveBeenCalled()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// ---------- words ----------

describe('what the page says (T12.5)', () => {
  it('a change that came second: "Another host got there first", with the change', () => {
    const won = board.score.won('Ana & Cy', 11, 7)
    expect(board.notKept(1, won)).toMatch(GOT_THERE_FIRST)
    expect(board.notKept(1, won)).toContain(won)
    expect(board.notKept(1)).toMatch(GOT_THERE_FIRST)
    expect(board.notKept(1)).not.toMatch(/undefined/)
    expect(board.notKept(2)).toMatch(GOT_THERE_FIRST)
    expect(board.notKept(2)).not.toMatch(/undefined/)
  })

  it('Start over, while live, asks another question than on one device: it leaves the live session on this one only', () => {
    expect(paddleStack.restartLiveConfirm).toMatch(/this device/i)
    expect(paddleStack.restartLiveConfirm).toMatch(/live/i)
    expect(paddleStack.restartLiveConfirm).not.toBe(paddleStack.restartConfirm)
  })

  it('why a device stopped following has words of its own', () => {
    expect(live.stopped.cannot_follow).toMatch(/\w/)
    for (const [reason, text] of Object.entries(live.stopped)) if (reason !== 'cannot_follow') expect(live.stopped.cannot_follow).not.toBe(text)
  })
})

// ---------- following ----------

describe('a board from another host (T12.5)', () => {
  it('replaces the one on screen, is saved on this device with the key’s version, and nothing is published', async () => {
    await openPage()
    const theirs = await otherHost(wins('g2', 11, 9))
    expectSame(saved(), theirs)
    expectSameBoards()
    expect(teams(saved(), 2)).toBe('Ida & Kit v Jo & Lu')
    expect(loadStack()!.ended).toBe(false)
    expect(loadLiveKey()).toEqual({ ...KEY, version: 5 })
    await settle()
    expect(publishLiveStack).not.toHaveBeenCalled()
    expect(told()).toEqual([])
  })

  it('the next change made here goes on top of it, as the next version', async () => {
    await openPage()
    await otherHost(wins('g2', 11, 9))
    score(1)
    await settle()
    expect(stored.version).toBe(6)
    expectSameBoards()
    expect(saved().games.slice(0, 2).map((g) => [g.scoreA, g.scoreB])).toEqual([
      [11, 7],
      [11, 9],
    ])
  })

  it('clears the undo steps: nobody undoes what was there before it', async () => {
    await openPage()
    score(1)
    await pass(0)
    expect(screen.getByRole('button', { name: board.undo })).toBeEnabled()
    expect(canUndo()).toBe(true)
    const theirs = await otherHost(wins('g2'))
    expect(screen.queryByRole('button', { name: board.undo })).toBeNull()
    expect(canUndo()).toBe(false)
    await settle()
    expectSame(saved(), theirs)
  })

  it('this device’s own board coming back changes nothing: Undo is still there and still works', async () => {
    const base = twelve()
    await openPage(base)
    score(1)
    await pass(0)
    await hears(stored)
    expect(says(board.score.won('Ana & Cy', 11, 7))).toBe(true)
    click(screen.getByRole('button', { name: board.undo }))
    expectSame(saved(), base)
    expect(says(board.undone)).toBe(true)
    await settle()
    expect(stored.version).toBe(6)
    expectSame(published(), base)
  })

  it('what the score pad plays to stays this device’s own', async () => {
    await openPage()
    tap(1, 'A')
    click(within(within(dialog(board.score.title(1))).getByRole('group', { name: board.score.target })).getByRole('button', { name: '15' }))
    await otherHost(wins('g2'))
    expect(teams(saved(), 2)).toBe('Ida & Kit v Jo & Lu')
    expect(loadStack()!.target).toBe(15)
    loserHad(1, 4)
    expect(saved().games[0]).toMatchObject({ scoreA: 15, scoreB: 4 })
    await settle()
    expect(loadStack()!.target).toBe(15)
  })

  it('while the channel is down, the page reads the stack every 15 s', async () => {
    await openPage()
    act(() => joins[0].handlers.onStatus('CHANNEL_ERROR'))
    const theirs = await otherHost(wins('g2'), { heard: false })
    await pass(15_000)
    expectSame(saved(), theirs)
    expectSameBoards()
  })
})

// ---------- the banner and the voice ----------

describe('games another host puts on (T12.5)', () => {
  const calls = () => announce.mock.calls.map(([text]) => text)
  const NEXT = [
    ['Ida', 'Kit'],
    ['Jo', 'Lu'],
  ] as const
  const calledOn = (n: number) => callOutText(n, [...NEXT[0]], [...NEXT[1]])

  it('move the banner on this device’s TV board', async () => {
    await openPage()
    click(button(tv.open))
    expect(screen.queryByText(`${tv.nowOn} 2`)).toBeNull()
    await otherHost(wins('g2'))
    expect(screen.getByText(`${tv.nowOn} 2`)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: `${tv.court} 2` })).toHaveTextContent(`Ida & Kit ${tv.vs} Jo & Lu`)
  })

  it('are called out once each, with Voice on', async () => {
    speakable = true
    saveVoicePref(true)
    await openPage()
    announce.mockClear()
    await otherHost(wins('g2'))
    expect(calls()).toEqual([calledOn(2)])
    // The same board again, and then one with nothing new on court.
    await hears(stored)
    await otherHost((s) => addPlayers(s, ['Mo']))
    await settle()
    expect(calls()).toEqual([calledOn(2)])
  })

  it('and not with Voice off', async () => {
    speakable = true
    await openPage()
    await otherHost(wins('g2'))
    expectSameBoards()
    expect(calls()).toEqual([])
  })

  it('a game both hosts started is called out once', async () => {
    speakable = true
    saveVoicePref(true)
    await openPage()
    announce.mockClear()
    // Both score court 1, and both put the same four on.
    await otherHost(wins('g1', 7, 11), { heard: false })
    score(1)
    expect(calls()).toEqual([calledOn(1)])
    await settle()
    expectSameBoards()
    expect(saved().games[0]).toMatchObject({ scoreA: 7, scoreB: 11 })
    expect(teams(saved(), 1)).toBe('Ida & Kit v Jo & Lu')
    expect(calls()).toEqual([calledOn(1)])
  })

  it('one id for two games: both are called out, each on its own court', async () => {
    speakable = true
    saveVoicePref(true)
    await openPage()
    announce.mockClear()
    // Here g1 ends and g3 goes on court 1; there g2 ends and g3 goes on court 2, with the same four.
    await otherHost(wins('g2'), { heard: false })
    score(1)
    await settle()
    expectSameBoards()
    const after = saved()
    expect(teams(after, 2)).toBe('Ida & Kit v Jo & Lu')
    const { teamA, teamB } = on(after, 1)
    const last = callOutText(1, teamA.map((id) => nameOf(after, id)), teamB.map((id) => nameOf(after, id)))
    expect(calls()).toHaveLength(3)
    expect(calls()).toEqual(expect.arrayContaining([calledOn(1), calledOn(2), last]))
  })

  it('a player replaced there is called out here, once', async () => {
    speakable = true
    saveVoicePref(true)
    const base = twelve()
    await openPage(base)
    announce.mockClear()
    await otherHost((s) => replacePlayer(s, 'g1', idOf(s, 'Ana'), idOf(s, 'Ida'), 'out'))
    await hears(stored)
    await otherHost((s) => addPlayers(s, ['Mo']))
    expect(calls()).toEqual([swapText(1, ['Ida'], ['Ana'])])
  })

  it('an undo made there is not', async () => {
    speakable = true
    saveVoicePref(true)
    const base = twelve()
    await openPage(fillCourts(recordScore(base, 'g1', 11, 7, T0), T0))
    announce.mockClear()
    await otherHost(() => base)
    expect(teams(saved(), 1)).toBe('Ana & Cy v Ben & Dee')
    expect(calls()).toEqual([])
  })
})

// ---------- an open dialog ----------

describe('a dialog that is open when another host’s board comes (T12.5)', () => {
  it('the score sheet stays while its own game is on, and scores that game', async () => {
    await openPage()
    tap(1, 'B')
    await otherHost(wins('g2', 11, 9))
    loserHad(1, 3)
    await settle()
    expectSameBoards()
    expect(saved().games.slice(0, 2).map((g) => [g.id, g.scoreA, g.scoreB])).toEqual([
      ['g1', 3, 11],
      ['g2', 11, 9],
    ])
    expect(told()).toEqual([])
  })

  it('it closes when its game has ended there', async () => {
    await openPage()
    tap(1, 'A')
    await otherHost(wins('g1', 7, 11))
    noDialog(board.score.title(1))
    await otherHost((s) => addPlayers(s, ['Mo']))
    noDialog(board.score.title(1))
    expect(teams(saved(), 1)).toBe('Ida & Kit v Jo & Lu')
  })

  it('also when the other game on its court has the same id', async () => {
    await openPage()
    await inTheGap()
    // Here Ida goes on a break first, so another four follow on court 1. Neither change is published.
    playerMenu(['Ida'], board.takeBreak)
    score(1)
    const here = teams(saved(), 1)
    const id = on(saved(), 1).id
    tap(1, 'A')
    await otherHost(wins('g1', 7, 11))
    expect(on(saved(), 1).id).toBe(id)
    expect(teams(saved(), 1)).not.toBe(here)
    noDialog(board.score.title(1))
  })

  it('a player’s menu stays while they are still in line, and closes when they go on court', async () => {
    await openPage()
    openPlayer('Ida')
    await otherHost((s) => addPlayers(s, ['Mo']))
    expect(dialog('Ida')).toBeInTheDocument()
    await otherHost(wins('g2'))
    expect(on(saved(), 2).teamA).toContain(idOf(saved(), 'Ida'))
    noDialog('Ida')
  })

  it('or when they went on a break there', async () => {
    await openPage()
    openPlayer('Ida')
    await otherHost((s) => timeOut(s, idOf(s, 'Ida')))
    noDialog('Ida')
  })

  it('a player’s menu is still theirs when the other host gave their id to somebody else', async () => {
    await openPage()
    await inTheGap()
    add('Mo')
    openPlayer('Mo')
    const id = idOf(saved(), 'Mo')
    await otherHost((s) => addPlayers(s, ['Nia']))
    expect(has(saved(), 'Nia')).toBe(true)
    expect(idOf(saved(), 'Nia')).toBe(id)
    inDialog('Mo', board.takeBreak)
    expect(says(board.breakDone(['Mo']))).toBe(true)
    await settle()
    expectSameBoards()
    expect([player(saved(), 'Mo').status, player(saved(), 'Nia').status]).toEqual(['out', 'waiting'])
  })

  it('a fixed match’s menu closes when the match goes on court', async () => {
    const base = twelve()
    await openPage(addMatch(base, team(base, 'Ida', 'Lu'), team(base, 'Jo', 'Kit')))
    click(button(board.matchOptions('Ida & Lu', 'Jo & Kit')))
    const title = board.matchEntry('Ida & Lu', 'Jo & Kit')
    await otherHost((s) => addPlayers(s, ['Mo']))
    expect(dialog(title)).toBeInTheDocument()
    await otherHost(wins('g2'))
    expect(teams(saved(), 2)).toBe('Ida & Lu v Jo & Kit')
    noDialog(title)
  })

  it('a match being picked stays open, and takes in nobody for having an id that was picked', async () => {
    await openPage()
    await inTheGap()
    add('Mo')
    pickMatch('Mo', 'Ida', 'Jo', 'Kit')
    const id = idOf(saved(), 'Mo')
    await otherHost((s) => addPlayers(s, ['Nia']))
    expect(has(saved(), 'Nia')).toBe(true)
    expect(idOf(saved(), 'Nia')).toBe(id)
    // The picks are kept, or to be made again; they are never somebody else's.
    inDialog(board.matchTitle, board.matchCreate)
    await settle()
    expectSameBoards()
    const matches = (saved().matches ?? []).map((m) => `${label(saved(), m.teamA)} v ${label(saved(), m.teamB)}`)
    expect([[], ['Mo & Ida v Jo & Kit']]).toContainEqual(matches)
  })

  it('Replace stays while its player is on court, and replaces them; it closes when somebody else replaced them', async () => {
    await openPage()
    openReplace(1, 'Ana')
    await otherHost(wins('g2'))
    expect(dialog(board.replaceTitle(['Ana']))).toBeInTheDocument()
    replaceBy('Ana', 'Eli')
    await settle()
    expectSameBoards()
    expect(teams(saved(), 1)).toBe('Eli & Cy v Ben & Dee')

    openReplace(1, 'Cy')
    await otherHost((s) => replacePlayer(s, 'g1', idOf(s, 'Cy'), idOf(s, 'Gus'), 'out'))
    noDialog(board.replaceTitle(['Cy']))
    expect(teams(saved(), 1)).toBe('Eli & Gus v Ben & Dee')
  })

  it('the questions about the session, the live link and a half-typed name stay as they are', async () => {
    await openPage()
    fireEvent.change(screen.getByLabelText(board.addLabel), { target: { value: 'Christoph' } })
    click(button(header.menu))
    await otherHost(wins('g2'))
    expect(dialog(header.menu)).toBeInTheDocument()
    inDialog(header.menu, end.button)
    await otherHost((s) => addPlayers(s, ['Mo']))
    expect(screen.getByRole('alertdialog', { name: end.confirm })).toBeInTheDocument()
    click(within(screen.getByRole('alertdialog', { name: end.confirm })).getByRole('button', { name: end.no }))
    click(button(header.live.on))
    await otherHost((s) => addPlayers(s, ['Ned']))
    expect(dialog(header.live.title)).toBeInTheDocument()
    expect(screen.getByLabelText(board.addLabel)).toHaveValue('Christoph')
    expectSameBoards()
    expect([has(saved(), 'Mo'), has(saved(), 'Ned')]).toEqual([true, true])
  })
})

// ---------- both at once ----------

describe('changes made on both devices at once (T12.5)', () => {
  it.each<[string, Start]>([
    ['doubles, points', {}],
    ['singles, points', { play: 'singles' }],
    ['doubles, Winner only', { scoring: 'winner' }],
    ['singles, Winner only', { play: 'singles', scoring: 'winner' }],
  ])('two courts scored, unheard of each other: both are kept (%s)', async (_label, more) => {
    await openPage(twelve(more))
    await otherHost(wins('g2', 7, 11), { heard: false })
    score(1, 'A')
    await settle()
    expectSameBoards()
    expect(saved().games.slice(0, 2).map((g) => g.status)).toEqual(['scored', 'scored'])
    expect(saved().games.slice(0, 2).map((g) => g.winner ?? (g.scoreA! > g.scoreB! ? 'A' : 'B'))).toEqual(['A', 'B'])
    expect(told()).toEqual([])
  })

  it('one game scored twice: the first is kept, and this device is told, with its score and no Undo', async () => {
    await openPage()
    const theirs = await otherHost(wins('g1', 7, 11), { heard: false })
    score(1)
    await settle()
    expectSame(saved(), theirs)
    expectSameBoards()
    expect(says(board.notKept(1, board.score.won('Ana & Cy', 11, 7)))).toBe(true)
    expect(screen.queryByRole('button', { name: board.undo })).toBeNull()
    expect(stored.version).toBe(5)
    // It goes like any other message, and isn't said again.
    await pass(20_000)
    expect(told()).toEqual([])
  })

  it('the same in Winner only, though both said the same winner', async () => {
    await openPage(twelve({ scoring: 'winner' }))
    await otherHost(wins('g1'), { heard: false })
    score(1)
    await settle()
    expectSameBoards()
    expect(says(board.notKept(1, board.teamWon('Ana & Cy')))).toBe(true)
  })

  it('a change that has no words of its own is told too', async () => {
    await openPage()
    await otherHost(wins('g2'), { heard: false })
    pairUp('Ida', 'Lu')
    await settle()
    expectSameBoards()
    expect(player(saved(), 'Ida').partner).toBeUndefined()
    expect(says(board.notKept(1))).toBe(true)
  })

  it('two of them are told as two', async () => {
    await openPage()
    await inTheGap()
    score(1)
    score(2)
    await otherHost((s, now) => wins('g2', 7, 11)(wins('g1', 7, 11)(s, now), now))
    expect(says(board.notKept(2))).toBe(true)
    await settle()
    expectSameBoards()
    expect(saved().games.slice(0, 2).map((g) => [g.scoreA, g.scoreB])).toEqual([
      [7, 11],
      [7, 11],
    ])
  })

  it('a player added on both is there once, and nothing is told', async () => {
    await openPage()
    await otherHost((s) => addPlayers(s, ['Mo', 'Nia']), { heard: false })
    add('Mo')
    await settle()
    expectSameBoards()
    expect(saved().players.slice(12).map((p) => p.name)).toEqual(['Mo', 'Nia'])
    expect(told()).toEqual([])
  })

  it('an undo not published yet: the change it took back stays, and the undo is told', async () => {
    await openPage()
    score(1)
    await pass(0)
    click(screen.getByRole('button', { name: board.undo }))
    const theirs = await otherHost(wins('g2'))
    expectSame(saved(), theirs)
    expect(saved().games[0]).toMatchObject({ status: 'scored', scoreA: 11, scoreB: 7 })
    expect(told()).toHaveLength(1)
    await settle()
    expectSameBoards()
  })

  it('an undo of a change that wasn’t published either: neither happens, and nothing is told', async () => {
    await openPage()
    await inTheGap()
    score(1)
    click(screen.getByRole('button', { name: board.undo }))
    const theirs = await otherHost(wins('g2'))
    expectSame(saved(), theirs)
    expect(told()).toEqual([])
    await settle()
    expectSameBoards()
  })
})

// ---------- ids given out on both devices ----------

describe('one id for two players: every change on the board is for the one it was made for (T12.5)', () => {
  const status = (name: string) => player(saved(), name).status
  const partner = (name: string) => {
    const id = player(saved(), name).partner
    return id && nameOf(saved(), id)
  }
  const matches = () => (saved().matches ?? []).map((m) => `${label(saved(), m.teamA)} v ${label(saved(), m.teamB)}`)

  // Mo is added here and Nia there, both with the same id. What is done with Mo here comes before Nia is heard of.
  it.each<[string, () => void, () => void]>([
    ['a break', () => playerMenu(['Mo'], board.takeBreak), () => expect(status('Mo')).toBe('out')],
    ['leaving', () => playerMenu(['Mo'], board.leaves), () => expect(status('Mo')).toBe('removed')],
    [
      'back in line',
      () => {
        playerMenu(['Mo'], board.takeBreak)
        click(button(`${board.backInLine} Mo`))
      },
      () => expect(status('Mo')).toBe('waiting'),
    ],
    ['a pair', () => pairUp('Mo', 'Ida'), () => expect([partner('Mo'), partner('Ida')]).toEqual(['Ida', 'Mo'])],
    ['a pair, from the other player', () => pairUp('Ida', 'Mo'), () => expect([partner('Mo'), partner('Ida')]).toEqual(['Ida', 'Mo'])],
    [
      'a pair unlocked',
      () => {
        pairUp('Mo', 'Ida')
        const names = screen.queryByRole('button', { name: board.playerOptions(['Mo', 'Ida']) }) ? ['Mo', 'Ida'] : ['Ida', 'Mo']
        playerMenu(names, board.unlock)
      },
      () => expect([partner('Mo'), partner('Ida')]).toEqual([undefined, undefined]),
    ],
    [
      'a fixed match',
      () => {
        pickMatch('Mo', 'Ida', 'Jo', 'Kit')
        inDialog(board.matchTitle, board.matchCreate)
      },
      () => expect(matches()).toEqual(['Mo & Ida v Jo & Kit']),
    ],
    [
      'a fixed match cancelled',
      () => {
        pickMatch('Mo', 'Ida', 'Jo', 'Kit')
        inDialog(board.matchTitle, board.matchCreate)
        click(button(board.matchOptions('Mo & Ida', 'Jo & Kit')))
        inDialog(board.matchEntry('Mo & Ida', 'Jo & Kit'), board.matchCancel)
      },
      () => expect(matches()).toEqual([]),
    ],
    [
      'coming in for somebody on court',
      () => {
        openReplace(1, 'Ana')
        replaceBy('Ana', 'Mo')
      },
      () => expect(teams(saved(), 1)).toBe('Mo & Cy v Ben & Dee'),
    ],
    [
      'coming in, and going off again',
      () => {
        openReplace(1, 'Ana')
        replaceBy('Ana', 'Mo')
        openReplace(1, 'Mo')
        replaceBy('Mo', 'Ida')
      },
      () => expect(teams(saved(), 1)).toBe('Ida & Cy v Ben & Dee'),
    ],
  ])('%s', async (_label, change, check) => {
    await openPage()
    await inTheGap()
    add('Mo')
    const id = idOf(saved(), 'Mo')
    change()
    await otherHost((s) => addPlayers(s, ['Nia']))
    expect(has(saved(), 'Nia')).toBe(true)
    expect(idOf(saved(), 'Nia')).toBe(id)
    check()
    expect([status('Nia'), partner('Nia')]).toEqual(['waiting', undefined])
    await settle()
    expectSameBoards()
    check()
    expect(told()).toEqual([])
  })
})

describe('one id for two games: nothing done to the one on court 1 lands on court 2 (T12.5)', () => {
  // Here g1 ends and g3 goes on court 1; there g2 ends and g3 goes on court 2, with the same players.
  it.each<[string, Start, () => void, (a: string, b: string) => string]>([
    ['a score', {}, () => score(1, 'A', 3), (a) => board.notKept(1, board.score.won(a, 11, 3))],
    ['a score in singles', { play: 'singles' }, () => score(1, 'B', 3), (_a, b) => board.notKept(1, board.score.won(b, 11, 3))],
    ['a winner', { scoring: 'winner' }, () => score(1, 'B'), (_a, b) => board.notKept(1, board.teamWon(b))],
    ['No score', {}, () => courtMenu(1, board.score.none), () => board.notKept(1, board.score.noneDone(1))],
    [
      'a replacement',
      {},
      () => {
        openReplace(1, 'Ida')
        replaceBy('Ida', 'Ben')
      },
      () => board.notKept(1),
    ],
  ])('%s', async (_label, more, change, message) => {
    await openPage(twelve(more))
    await inTheGap()
    score(1)
    const here = teams(saved(), 1)
    const [a, b] = here.split(' v ')
    const id = on(saved(), 1).id
    change()
    const theirs = await otherHost(wins('g2'))
    expect(on(theirs, 2).id).toBe(id)
    expect(teams(theirs, 2)).toBe(here)
    expect(says(message(a, b))).toBe(true)
    await settle()
    expectSameBoards()
    expect(teams(saved(), 2)).toBe(here)
    expect(saved().games.map((g) => g.status)).toEqual(['scored', 'scored', 'playing', 'playing'])
  })
})

// ---------- ending ----------

describe('End session with several hosts (T12.5)', () => {
  const recap = () => screen.getByRole('region', { name: ended.title })

  it('by another host: this page shows the recap of the final board, and stops', async () => {
    await openPage()
    const final = await otherHost(wins('g2', 11, 9), { ends: true })
    expect(recap()).toBeInTheDocument()
    expect(within(recap()).getByText('Eli')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: `${board.court} 1` })).toBeNull()
    expect(loadStack()!.ended).toBe(true)
    expectSame(saved(), final)
    expect(told()).toEqual([])
    await pass(60_000)
    expect(publishLiveStack).not.toHaveBeenCalled()
    expect(button(ended.again)).toBeInTheDocument()
  })

  it('with a change waiting here: it is dropped, and told above the recap', async () => {
    await openPage()
    await inTheGap()
    score(1)
    const final = await otherHost(wins('g2', 11, 9), { ends: true })
    expectSame(saved(), final)
    const [message] = told()
    expect(message).toHaveTextContent(board.notKept(1, board.score.won('Ana & Cy', 11, 7)))
    expect(message.compareDocumentPosition(recap()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByRole('button', { name: board.undo })).toBeNull()
    await settle()
    expect(publishLiveStack).toHaveBeenCalledTimes(1)
    expect(stored.version).toBe(6)
  })

  it('unheard here: the next change is refused, told, and the recap shown', async () => {
    await openPage()
    const final = await otherHost(wins('g2', 11, 9), { ends: true, heard: false })
    score(1)
    await settle()
    expect(recap()).toBeInTheDocument()
    expectSame(saved(), final)
    expect(loadStack()!.ended).toBe(true)
    expect(says(board.notKept(1, board.score.won('Ana & Cy', 11, 7)))).toBe(true)
  })

  it('here, unheard of the other’s last score: it is in the final standings, on both', async () => {
    await openPage()
    const theirs = await otherHost(wins('g2', 11, 9), { heard: false })
    sessionMenu(end.button)
    click(within(screen.getByRole('alertdialog', { name: end.confirm })).getByRole('button', { name: end.yes }))
    await settle()
    expect(stored).toMatchObject({ version: 6, ended: true })
    expectSame(published(), theirs)
    expectSame(saved(), theirs)
    expect(loadStack()!.ended).toBe(true)
    expect(within(recap()).getByText('Eli')).toBeInTheDocument()
    expect(told()).toEqual([])
  })

  it('in TV mode: the recap comes in place of the TV board', async () => {
    await openPage()
    click(button(tv.open))
    await otherHost(wins('g2', 11, 9), { ends: true })
    expect(recap()).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: `${tv.court} 1` })).toBeNull()
  })
})

// ---------- Start over ----------

describe('Start over with several hosts (T12.5)', () => {
  it('while live, the question says so; the session goes on for the others, and their boards don’t bring it back here', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await openPage()
    sessionMenu(paddleStack.restart)
    expect(confirm.mock.calls).toEqual([[paddleStack.restartLiveConfirm]])
    expect(screen.queryByRole('region', { name: `${board.court} 1` })).toBeNull()
    await otherHost(wins('g2'))
    act(() => joins.forEach((j) => j.handlers.onSnapshot({ ...stored, version: 9 })))
    await pass(60_000)
    expect(loadStack()).toBeNull()
    expect(loadLiveKey()).toBeNull()
    expect(screen.queryByRole('region', { name: `${board.court} 1` })).toBeNull()
    expect(publishLiveStack).not.toHaveBeenCalled()
    expect(stored.ended).toBe(false)
  })

  it('answered no: the page keeps the session and goes on following', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    await openPage()
    sessionMenu(paddleStack.restart)
    await otherHost(wins('g2'))
    expectSameBoards()
  })

  it('on a device that isn’t live, the question is the one it always was', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await openPage(twelve(), { key: false })
    sessionMenu(paddleStack.restart)
    expect(confirm.mock.calls).toEqual([[paddleStack.restartConfirm]])
  })
})

// ---------- a reload ----------

describe('the page opened again (T12.5)', () => {
  const base = twelve()
  const unsent = fillCourts(recordScore(base, 'g1', 11, 7, T0), T0)

  it('with nothing unsent: the newest published board wins, without waiting for the channel', async () => {
    const view = await openPage(base)
    view.unmount()
    const theirs = await otherHost(wins('g2', 11, 9), { heard: false })
    await openAgain({ saved: base })
    expectSame(saved(), theirs)
    expectSameBoards()
    expect(loadLiveKey()!.version).toBe(5)
    await settle()
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('with a score that wasn’t sent, and nobody else about: it is kept, and sent', async () => {
    await openPage(base, { saved: unsent })
    await settle()
    expectSame(saved(), unsent)
    expectSame(published(), unsent)
    expect(stored.version).toBe(5)
    expect(publishLiveStack).toHaveBeenCalledTimes(1)
  })

  it('with a score that wasn’t sent, and another host’s board since: that board wins', async () => {
    const view = await openPage(base)
    view.unmount()
    const theirs = await otherHost(wins('g2', 11, 9), { heard: false })
    await openAgain({ saved: unsent })
    await settle()
    expectSame(saved(), theirs)
    expectSame(published(), theirs)
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('ended by another host meanwhile: the recap of the final board', async () => {
    const view = await openPage(base)
    view.unmount()
    const final = await otherHost(wins('g2', 11, 9), { ends: true, heard: false })
    await openAgain({ saved: base })
    expect(screen.getByRole('region', { name: ended.title })).toBeInTheDocument()
    expect(loadStack()!.ended).toBe(true)
    expectSame(saved(), final)
  })

  it('a session that isn’t live reads nothing and publishes nothing', async () => {
    await openPage(base, { key: false })
    score(1)
    await pass(60_000)
    expect(getLiveStack).not.toHaveBeenCalled()
    expect(publishLiveStack).not.toHaveBeenCalled()
    expect(joins).toEqual([])
  })
})

// ---------- a board that can't be hosted from ----------

describe('a board this device can’t run the session from (T12.5)', () => {
  it('stops this device: it keeps its own board, goes on by itself, and the Live link says why', async () => {
    const base = twelve()
    await openPage(base)
    const snapshot = buildSnapshot(fillCourts(recordScore(base, 'g2', 11, 9, T1), T1))
    delete snapshot.save
    await hears({ version: 5, snapshot, ended: false })
    expectSame(saved(), base)
    click(button(header.live.stopped))
    expect(within(dialog(header.live.title)).getByText(live.stopped.cannot_follow)).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    score(1)
    await settle()
    expect(saved().games[0]).toMatchObject({ scoreA: 11, scoreB: 7 })
    expect(publishLiveStack).not.toHaveBeenCalled()
  })
})

// ---------- two windows on one device ----------

describe('other windows on this device (T12.5)', () => {
  const storageEvent = (key: string) =>
    act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: localStorage.getItem(key) }))
      await vi.advanceTimersByTimeAsync(0)
    })

  it('the ?tv=1 window is no host: it reads nothing, joins nothing, publishes nothing, and follows what this device saves', async () => {
    const base = twelve()
    const unsent = fillCourts(recordScore(base, 'g1', 11, 7, T0), T0)
    await openPage(base, { saved: unsent, path: '/paddle-stack?tv=1' })
    await pass(60_000)
    expect(getLiveStack).not.toHaveBeenCalled()
    expect(joins).toEqual([])
    saveStack({ session: fillCourts(recordScore(unsent, 'g2', 11, 9, T1), T1), ended: false })
    await storageEvent(STACK_STORAGE_KEY)
    expect(screen.getByText(`${tv.nowOn} 2`)).toBeInTheDocument()
    await pass(60_000)
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('a window opened before the other went live takes the key: it follows and publishes', async () => {
    await openPage(twelve(), { key: false })
    expect(button(header.live.off)).toBeInTheDocument()
    saveLiveKey({ ...KEY, version: 4 })
    await storageEvent(LIVE_KEY_STORAGE_KEY)
    expect(button(header.live.on)).toBeInTheDocument()
    await otherHost(wins('g2'))
    expectSameBoards()
    score(1)
    await settle()
    expect(stored.version).toBe(6)
    expectSameBoards()
  })

  it('a change made in the other window comes twice, saved and published: it is there once, and isn’t sent again', async () => {
    speakable = true
    saveVoicePref(true)
    const base = twelve()
    await openPage(base)
    announce.mockClear()
    const now = Date.now()
    const theirs = fillCourts(recordScore(base, 'g2', 11, 9, now), now)
    saveStack({ session: theirs, ended: false })
    await storageEvent(STACK_STORAGE_KEY)
    await otherHost(() => theirs)
    await settle()
    expectSameBoards()
    expect(stored.version).toBe(5)
    expect(publishLiveStack).not.toHaveBeenCalled()
    expect(announce).not.toHaveBeenCalled()
    expect(told()).toEqual([])
  })
})
