// T12.6 Opening a co-host link (TASKS.md Milestone 12; SPEC §6 row 2026-12-31; court-booking-system docs/PLATFORM.md §4
// "Co-host link"). Do: "`/paddle-stack?host=<code>#key=<secret>`. As in the venue hand-off, the key leaves the address bar
// at once and goes only to `publish_live_stack`. The board opens as it stands, not a new session. A session already running
// on that device asks first; a link that doesn't work, a session that has ended, and a board published by a page too old to
// host from each say so in their own words." Plan approved (user, 2026-12-31): a note inside Messenger, Facebook and
// Instagram; "the key is checked before anything on the device is replaced"; "this same session means the same code and the
// same key"; "while the link is being opened the page says so in place of the start form"; "the question on a device with a
// session is a dialog, where Escape keeps the session, and says so when that session is live itself; joining calls nothing
// out".
//
// Names from the approved plan: `checkLiveKey` in ./live/api; copy `paddleStack.cohost.{opening, bad, ended, notStarted,
// cannotHost, failed, ask, askNote, askLiveNote, replace, keep, inApp}`, `paddleStack.session.cohost`; the question is an
// `alertdialog` named `cohost.ask`.
//
// The live API is mocked (never the network): a server in memory with the database's checks. The page, the hook, the
// publisher, the key and the saved session are the real ones. The venue hand-off is StackPage.handoff.test.tsx's.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { supabase } from '../../lib/supabase'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts, recordScore, serialize, setLevel, timeOut } from './engine'
import { LiveError, type LiveBroadcast, type LiveHandlers, type LiveStackView, type PublishInput, type PublishReply } from './live/api'
import { LIVE_KEY_STORAGE_KEY, loadLiveKey, saveLiveKey, type LiveKey } from './live/liveKey'
import { buildSnapshot, hostSession, readSnapshot, type LiveSnapshot } from './live/snapshot'
import { StackPage } from './StackPage'
import { loadStack, saveStack, saveVoicePref } from './storage'
import type { Session, Team } from './types'
import { callOutText } from './voice'

type Answer = 'ok' | 'forbidden' | 'ended' | 'not_found'
const checkLiveKey = vi.fn<(input: { code: string; secret: string }) => Promise<Answer>>()
const publishLiveStack = vi.fn<(input: PublishInput) => Promise<PublishReply>>()
const getLiveStack = vi.fn<(code: string) => Promise<LiveStackView | null>>()
type Join = { code: string; handlers: LiveHandlers; open: boolean }
let joins: Join[] = []

vi.mock('./live/api', async () => {
  const actual = await vi.importActual<typeof import('./live/api')>('./live/api')
  return {
    ...actual,
    goLive: vi.fn(),
    checkLiveKey: (input: { code: string; secret: string }) => checkLiveKey(input),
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
const qrRender = vi.fn<(options: { text: string }) => void>()
vi.mock('qr-creator', () => ({ default: { render: (options: { text: string }) => qrRender(options) } }))

const { board, cohost: copy, end, ended, live, session: header, start } = paddleStack

class MemoryStorage {
  items = new Map<string, string>()
  getItem(k: string) {
    return this.items.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.items.set(k, String(v))
  }
  removeItem(k: string) {
    this.items.delete(k)
  }
}
let storage: MemoryStorage

// ---------- the stacks on the server ----------

const CODE = 'COHOSTCODE_1-x'
const SECRET = 'CoHostKey_42-abc'
const LINK = `/paddle-stack?host=${CODE}#key=${SECRET}`
const COHOST_URL = `${window.location.origin}${LINK}`
/** A session of this device's own, live as another stack. */
const OWN: LiveKey = { code: 'OWNCODE', secret: 'OWNSECRET', version: 4 }

type Stack = { secret: string; stored: LiveBroadcast }
let server: Record<string, Stack | undefined>
/** A board as it comes back from the database: other objects, the same content. */
const fromDb = (s: LiveSnapshot): LiveSnapshot => readSnapshot(JSON.parse(JSON.stringify(s)))!
const stack = (secret: string, version: number, s: Session): Stack => ({
  secret,
  stored: { version, snapshot: fromDb(buildSnapshot(s)), ended: false },
})
const published = (code = CODE) => hostSession(server[code]!.stored.snapshot!)!

/** Another host changes the newest board of the link's session and publishes it; the page hears of it on its channel. */
async function otherHost(fn: (s: Session, now: number) => Session): Promise<Session> {
  const now = Date.now()
  const next = fillCourts(fn(published(), now), now)
  const stored: LiveBroadcast = { version: server[CODE]!.stored.version + 1, snapshot: fromDb(buildSnapshot(next)), ended: false }
  server[CODE]!.stored = stored
  await act(async () => {
    joins.filter((j) => j.open && j.code === CODE).forEach((j) => j.handlers.onSnapshot(stored))
    await vi.advanceTimersByTimeAsync(0)
  })
  return next
}

// ---------- sessions ----------

/** Just before midnight in Manila (UTC+8): what happens on the board runs into the next day there. */
const T0 = Date.parse('2026-12-30T23:40:00+08:00')
const T1 = Date.parse('2026-12-30T23:59:58+08:00')
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu', 'Mo']
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
/** The link's session, well under way: a game scored on court 2, a level set and a player on a break. */
function friday(): Session {
  let s = fillCourts(createSession({ format: 'fair', courts: 2, title: 'Friday Night', names: NAMES }), T0)
  s = fillCourts(recordScore(s, 'g2', 11, 9, T0 + 600_000), T0 + 600_000)
  s = setLevel(s, idOf(s, 'Ana'), 3)
  return timeOut(s, s.line.at(-1)!)
}
/** This device's own session. */
const tuesday = () => fillCourts(createSession({ format: 'fair', courts: 1, title: 'Tuesday Open Play', names: ['Rey', 'Sol', 'Tim', 'Uma', 'Val'] }), T0)

const on = (s: Session, court: number) => s.games.find((g) => g.status === 'playing' && g.court === court)!
const names = (s: Session, team: Team) => team.map((id) => s.players.find((p) => p.id === id)!.name)

// ---------- the page ----------

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
/** Long enough for the reads, the check and what follows from them. */
const opened = async () => {
  for (let i = 0; i < 6; i++) await pass(20)
}
const show = (url: string) => {
  window.history.replaceState(null, '', url)
  return render(
    <MemoryRouter initialEntries={[url]}>
      <StackPage />
    </MemoryRouter>,
  )
}
async function openLink(url = LINK) {
  const page = show(url)
  await opened()
  return page
}
/** What this device had before the link was opened. */
function device(session: Session, key?: LiveKey, isEnded = false) {
  saveStack({ session, ended: isEnded })
  if (key) saveLiveKey(key)
}
/** A session of its own running on this device, live or not. */
function ownSession({ isLive = true } = {}) {
  const session = tuesday()
  if (isLive) server.OWNCODE = stack('OWNSECRET', 4, session)
  device(session, isLive ? OWN : undefined)
  return session
}

const click = (el: HTMLElement) => fireEvent.click(el)
const button = (name: string) => screen.getByRole('button', { name })
const escape = () => fireEvent.keyDown(document.activeElement ?? window, { key: 'Escape' })
const heading = () => screen.getByRole('heading', { level: 1 })
const startForm = () => screen.queryByRole('button', { name: start.submit })
const question = () => screen.queryByRole('alertdialog', { name: copy.ask })
const note = () => screen.queryByRole('region', { name: copy.inApp.label })
const answerWith = (name: string) => click(within(question()!).getByRole('button', { name }))
const openJoins = () => joins.filter((j) => j.open).map((j) => j.code)
type Said = 'opening' | 'bad' | 'ended' | 'notStarted' | 'cannotHost' | 'failed'
/** What the page says about the link. */
const said = () => (['opening', 'bad', 'ended', 'notStarted', 'cannotHost', 'failed'] as Said[]).filter((key) => screen.queryByText(copy[key]))

/** Two sessions are the same one: the same saved text, said field by field when they aren't. */
function expectSame(got: Session, want: Session) {
  if (serialize(got) !== serialize(want)) expect(JSON.parse(serialize(got))).toEqual(JSON.parse(serialize(want)))
}
const saved = () => loadStack()!.session
/** The link's board is on screen and on this device, as it was published, with the co-host's key. */
function expectCohosting() {
  expect(heading()).toHaveTextContent('Friday Night')
  expectSame(saved(), published())
  expect(loadStack()!.ended).toBe(false)
  for (const g of published().games.filter((x) => x.status === 'playing')) {
    const court = within(screen.getByRole('region', { name: `${board.court} ${g.court}` }))
    for (const team of [g.teamA, g.teamB]) expect(court.getByRole('button', { name: board.sideWon(names(published(), team).join(' & '), g.court) })).toBeInTheDocument()
  }
  expect(loadLiveKey()).toEqual({ code: CODE, secret: SECRET, version: server[CODE]!.stored.version, cohost: true })
  expect(said()).toEqual([])
}
/** This device's own session, its key and its live stack are as they were. */
function expectOwnKept(session: Session, key: LiveKey | null = OWN) {
  expect(heading()).toHaveTextContent('Tuesday Open Play')
  expectSame(saved(), session)
  expect(loadLiveKey()).toEqual(key)
}

/** The game on court `n` ends 11 to 7 for the first side. */
function score(n: number) {
  const s = saved()
  const court = within(screen.getByRole('region', { name: `${board.court} ${n}` }))
  click(court.getByRole('button', { name: board.sideWon(names(s, on(s, n).teamA).join(' & '), n) }))
  click(within(screen.getByRole('dialog', { name: board.score.title(n) })).getByRole('button', { name: board.score.points(7) }))
}
/** The Live link dialog, from the header's button. */
function openLiveLink() {
  click(button(header.live.on))
  return screen.getByRole('dialog', { name: header.live.title })
}

const CONSOLE = ['log', 'info', 'debug', 'warn', 'error'] as const
const asText = (value: unknown) => {
  if (value instanceof Error) return `${value.message} ${value.stack}`
  try {
    return typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value))
  } catch {
    return String(value)
  }
}

beforeEach(() => {
  joins = []
  speakable = false
  announce.mockReset().mockReturnValue(true)
  qrRender.mockReset()
  vi.spyOn(supabase, 'channel')
  for (const method of CONSOLE) vi.spyOn(console, method)
  storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  vi.useFakeTimers()
  vi.setSystemTime(T1)
  server = { [CODE]: stack(SECRET, 7, friday()) }
  /** The database's own checks, in its order. */
  const refusal = ({ code, secret }: { code: string; secret: string }) =>
    !server[code] ? 'not_found' : server[code].secret !== secret ? 'forbidden' : server[code].stored.ended ? 'ended' : null
  checkLiveKey.mockReset().mockImplementation(async (input) => refusal(input) ?? 'ok')
  publishLiveStack.mockReset().mockImplementation(async (input) => {
    const refused = refusal(input)
    if (refused) throw new LiveError(refused)
    if (input.version <= server[input.code]!.stored.version) throw new LiveError('stale_version')
    server[input.code]!.stored = { version: input.version, snapshot: fromDb(input.snapshot), ended: input.end ?? false }
    return { version: input.version, expiresAt: '2026-12-31T15:00:00Z' }
  })
  getLiveStack.mockReset().mockImplementation(async (code) => {
    const found = server[code]
    return found ? { ...found.stored, title: 'Friday Night', courts: 2, expiresAt: '2026-12-31T15:00:00Z', venue: null } : null
  })
})
afterEach(() => {
  const address = window.location.href
  const logged = CONSOLE.flatMap((method) => vi.mocked(console[method]).mock.calls.map((call) => call.map(asText).join(' ')))
  const reads = getLiveStack.mock.calls.map((call) => call.join(' '))
  const sockets = vi.mocked(supabase.channel).mock.calls.length
  // Everything is put back before the checks, so one that fails leaves nothing behind for the next test.
  cleanup()
  window.history.replaceState(null, '', '/')
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  // Whatever became of the link: its key is in no address bar, no log, and no read.
  expect(address).not.toMatch(/key=/)
  for (const text of [...logged, ...reads]) expect(text).not.toContain(SECRET)
  // No test here opens a real Realtime socket (Supabase's own channel is never reached).
  expect(sockets).toBe(0)
})

// ---------- the address bar ----------

describe('the key leaves the address bar (T12.6)', () => {
  it('at once, before the session is read or the key is checked, and Back doesn’t bring it back', () => {
    getLiveStack.mockReturnValue(new Promise(() => {}))
    checkLiveKey.mockReturnValue(new Promise(() => {}))
    const entries = window.history.length
    show(LINK)
    expect(window.location.pathname).toBe('/paddle-stack')
    expect(window.location.search).toBe('')
    expect(window.location.hash).toBe('')
    expect(window.history.length).toBe(entries)
  })

  it('and stays out once the board is open', async () => {
    await openLink()
    expectCohosting()
    expect(window.location.href).toBe(`${window.location.origin}/paddle-stack`)
  })
})

// ---------- a good link ----------

describe('a good co-host link on a device with no session (T12.6)', () => {
  it('while it opens, the page says so in place of the start form, and keeps nothing', async () => {
    let answer: (a: Answer) => void = () => {}
    checkLiveKey.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    await openLink()
    expect(said()).toEqual(['opening'])
    expect(startForm()).toBeNull()
    expect(loadStack()).toBeNull()
    expect(loadLiveKey()).toBeNull()
    answer('ok')
    await opened()
    expectCohosting()
  })

  it('opens the board as it stands, scores, level and break included, and publishes nothing', async () => {
    await openLink()
    expectCohosting()
    expect(startForm()).toBeNull()
    expect(question()).toBeNull()
    expect(saved().games.find((g) => g.id === 'g2')).toMatchObject({ status: 'scored', scoreA: 11, scoreB: 9 })
    await pass(60_000)
    expect(publishLiveStack).not.toHaveBeenCalled()
    expect(server[CODE]!.stored.version).toBe(7)
  })

  it('a chat app’s own parameters on the link change nothing', async () => {
    await openLink(`/paddle-stack?host=${CODE}&fbclid=IwAR0_x-9.z%2F#key=${SECRET}`)
    expectCohosting()
    expect(window.location.search).toBe('')
  })

  it('the key goes to the check alone, and is kept in the live key alone', async () => {
    const { container } = await openLink()
    expect(checkLiveKey.mock.calls).toEqual([[{ code: CODE, secret: SECRET }]])
    expect(new Set(getLiveStack.mock.calls.map(([code]) => code))).toEqual(new Set([CODE]))
    expect(openJoins()).toEqual([CODE])
    expect(container.innerHTML).not.toContain(SECRET)
    expect([...storage.items].filter(([, value]) => value.includes(SECRET)).map(([key]) => key)).toEqual([LIVE_KEY_STORAGE_KEY])
  })

  it('the header says the device is a co-host’s, after a reload too; the organizer’s own doesn’t', async () => {
    const page = await openLink()
    expect(heading().parentElement).toHaveTextContent(header.cohost)
    page.unmount()
    const again = await openLink('/paddle-stack')
    expectCohosting()
    expect(heading().parentElement).toHaveTextContent(header.cohost)
    again.unmount()
    ownSession()
    await openLink('/paddle-stack')
    expect(heading()).toHaveTextContent('Tuesday Open Play')
    expect(screen.queryByText(new RegExp(header.cohost))).toBeNull()
  })

  it('calls nothing out on joining, and calls out the next game another host starts', async () => {
    speakable = true
    saveVoicePref(true)
    await openLink()
    expectCohosting()
    expect(announce).not.toHaveBeenCalled()
    const next = await otherHost((s, now) => recordScore(s, on(s, 1).id, 11, 3, now))
    expectCohosting()
    expect(announce.mock.calls).toEqual([[callOutText(1, names(next, on(next, 1).teamA), names(next, on(next, 1).teamB))]])
  })
})

describe('what a co-host can do (T12.6)', () => {
  it('score: published with the link’s key as the next version, and the board follows the other hosts', async () => {
    await openLink()
    score(1)
    await pass(5_000)
    expect(publishLiveStack.mock.calls.map(([i]) => [i.code, i.secret, i.version, i.end ?? false])).toEqual([[CODE, SECRET, 8, false]])
    expectCohosting()
    await otherHost((s, now) => recordScore(s, on(s, 2).id, 11, 5, now))
    expectCohosting()
    expect(saved().games.filter((g) => g.status === 'scored')).toHaveLength(3)
  })

  it('End session: it ends for all', async () => {
    await openLink()
    click(button(header.menu))
    click(within(screen.getByRole('dialog', { name: header.menu })).getByRole('button', { name: end.button }))
    click(within(screen.getByRole('alertdialog', { name: end.confirm })).getByRole('button', { name: end.yes }))
    await pass(5_000)
    expect(server[CODE]!.stored).toMatchObject({ version: 8, ended: true })
    expect(screen.getByRole('region', { name: ended.title })).toBeInTheDocument()
  })

  it('add more co-hosts, with the same link; the players’ link and its QR never have the key', async () => {
    await openLink()
    const dialog = within(openLiveLink())
    click(dialog.getByRole('button', { name: live.cohost.add }))
    expect(dialog.getByLabelText<HTMLInputElement>(live.cohost.linkLabel).value).toBe(COHOST_URL)
    const players = `${window.location.origin}/paddle-stack/live/${CODE}`
    expect(dialog.getByLabelText<HTMLInputElement>(live.linkLabel).value).toBe(players)
    expect(qrRender).toHaveBeenCalled()
    for (const [options] of qrRender.mock.calls) expect(options.text).toBe(players)
  })

  it('Escape closes the Live link dialog from the co-host link’s field, focus goes back, and the link is behind its button again', async () => {
    await openLink()
    const opener = button(header.live.on)
    opener.focus()
    click(within(openLiveLink()).getByRole('button', { name: live.cohost.add }))
    expect(screen.getByLabelText(live.cohost.linkLabel)).toHaveFocus()
    escape()
    expect(screen.queryByRole('dialog', { name: header.live.title })).toBeNull()
    expect(opener).toHaveFocus()
    expect(within(openLiveLink()).getByRole('button', { name: live.cohost.add })).toBeInTheDocument()
    expect(screen.queryByLabelText(live.cohost.linkLabel)).toBeNull()
  })
})

// ---------- a link that can't be used ----------

const refusals: [string, () => void, Said][] = [
  ['a wrong key', () => (server[CODE]!.secret = 'AnotherKey_1'), 'bad'],
  ['an unknown or expired code', () => delete server[CODE], 'ended'],
  ['a session that has ended', () => (server[CODE]!.stored.ended = true), 'ended'],
  ['a session that ended just now, by the check', () => checkLiveKey.mockResolvedValue('ended'), 'ended'],
  ['a session gone just now, by the check', () => checkLiveKey.mockResolvedValue('not_found'), 'ended'],
  ['a session with no board published yet', () => (server[CODE]!.stored = { version: 0, snapshot: null, ended: false }), 'notStarted'],
  ['a board from a page too old to host from', () => delete server[CODE]!.stored.snapshot!.save, 'cannotHost'],
  [
    'a session that can’t be read',
    () => {
      const read = getLiveStack.getMockImplementation()!
      getLiveStack.mockImplementation((code) => (code === CODE ? Promise.reject(new LiveError('unknown')) : read(code)))
    },
    'failed',
  ],
  ['a key that can’t be checked', () => checkLiveKey.mockRejectedValue(new LiveError('unknown')), 'failed'],
]

describe('a co-host link that can’t be used says why (T12.6)', () => {
  it.each(refusals)('%s, on a device with no session: the start form is back, and nothing is kept', async (_label, given, why) => {
    given()
    await openLink()
    expect(said()).toEqual([why])
    expect(startForm()).toBeInTheDocument()
    await pass(60_000)
    expect(loadStack()).toBeNull()
    expect(loadLiveKey()).toBeNull()
    expect(openJoins()).toEqual([])
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it.each(refusals)('%s, on a device with a live session: it isn’t asked about, and it and its key stay', async (_label, given, why) => {
    const session = ownSession()
    given()
    await openLink()
    expect(said()).toEqual([why])
    expect(question()).toBeNull()
    await pass(60_000)
    expectOwnKept(session)
    expect(openJoins()).toEqual(['OWNCODE'])
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it.each([
    ['no key (what a player could make of their link)', `/paddle-stack?host=${CODE}`],
    ['an empty key', `/paddle-stack?host=${CODE}#key=`],
    ['a key with a slash', `/paddle-stack?host=${CODE}#key=ab/cd`],
    ['a code with a space', '/paddle-stack?host=ab%20cd#key=Key_1'],
    ['an empty code', '/paddle-stack?host=#key=Key_1'],
  ])('malformed (%s): says so, asks the server nothing, and leaves the address bar clean', async (_label, url) => {
    await openLink(url)
    expect(said()).toEqual(['bad'])
    expect(startForm()).toBeInTheDocument()
    expect(getLiveStack).not.toHaveBeenCalled()
    expect(checkLiveKey).not.toHaveBeenCalled()
    expect(loadStack()).toBeNull()
    expect(loadLiveKey()).toBeNull()
    expect(window.location.search).toBe('')
    expect(window.location.hash).toBe('')
  })
})

describe('a made-up key for the organizer’s own code (T12.6)', () => {
  it('never replaces the good key on the organizer’s device, which goes on publishing with it', async () => {
    const session = friday()
    device(session, { code: CODE, secret: SECRET, version: 7 })
    await openLink(`/paddle-stack?host=${CODE}#key=MadeUpKey_1`)
    expect(said()).toEqual(['bad'])
    expect(question()).toBeNull()
    expectSame(saved(), session)
    expect(loadLiveKey()).toEqual({ code: CODE, secret: SECRET, version: 7 })
    score(1)
    await pass(5_000)
    expect(publishLiveStack.mock.calls.map(([i]) => [i.secret, i.version])).toEqual([[SECRET, 8]])
    expectSame(saved(), published())
  })
})

// ---------- a session already on this device ----------

describe('a co-host link on a device with a session of its own (T12.6)', () => {
  it('asks first, once the key is known to be good, in a dialog that takes the focus; until then nothing changes', async () => {
    let answer: (a: Answer) => void = () => {}
    checkLiveKey.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const session = ownSession()
    await openLink()
    expect(question()).toBeNull()
    expectOwnKept(session)
    answer('ok')
    await opened()
    expect(question()).toContainElement(document.activeElement as HTMLElement)
    expect(within(question()!).getByRole('button', { name: copy.replace })).toBeInTheDocument()
    expect(within(question()!).getByRole('button', { name: copy.keep })).toBeInTheDocument()
    await pass(60_000)
    expectOwnKept(session)
    expect(openJoins()).toEqual(['OWNCODE'])
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('says so when that session is live itself', async () => {
    ownSession()
    await openLink()
    expect(within(question()!).getByText(copy.askLiveNote)).toBeInTheDocument()
    expect(screen.queryByText(copy.askNote)).toBeNull()
  })

  it('and only then', async () => {
    ownSession({ isLive: false })
    await openLink()
    expect(within(question()!).getByText(copy.askNote)).toBeInTheDocument()
    expect(screen.queryByText(copy.askLiveNote)).toBeNull()
  })

  it.each([
    ['Keep', () => answerWith(copy.keep)],
    ['Escape', escape],
  ])('%s keeps the session, its key and its channel, and the link is gone', async (_label, keep) => {
    const session = ownSession()
    await openLink()
    expect(question()).toBeInTheDocument()
    keep()
    await opened()
    expect(question()).toBeNull()
    expect(said()).toEqual([])
    expectOwnKept(session)
    expect(openJoins()).toEqual(['OWNCODE'])
    expect(joins.map((j) => j.code)).not.toContain(CODE)
    score(1)
    await pass(5_000)
    expect(publishLiveStack.mock.calls.map(([i]) => i.code)).toEqual(['OWNCODE'])
    expect(screen.queryByText(new RegExp(header.cohost))).toBeNull()
  })

  it('Keep on a device that isn’t live stores no key', async () => {
    const session = ownSession({ isLive: false })
    await openLink()
    answerWith(copy.keep)
    await pass(5_000)
    expectOwnKept(session, null)
    expect(openJoins()).toEqual([])
  })

  it('Replace opens the board as it stands by then, publishes nothing, and leaves the old live session running', async () => {
    ownSession()
    const own = server.OWNCODE!.stored
    await openLink()
    // The other hosts go on while the question is open.
    await otherHost((s, now) => recordScore(s, on(s, 1).id, 11, 2, now))
    answerWith(copy.replace)
    await opened()
    expect(question()).toBeNull()
    expect(server[CODE]!.stored.version).toBe(8)
    expectCohosting()
    expect(heading().parentElement).toHaveTextContent(header.cohost)
    expect(openJoins()).toEqual([CODE])
    await pass(60_000)
    expect(publishLiveStack).not.toHaveBeenCalled()
    expect(server.OWNCODE!.stored).toBe(own)
    expect(own.ended).toBe(false)
  })

  it('Replace calls nothing out, and leaves nothing to undo', async () => {
    speakable = true
    saveVoicePref(true)
    ownSession({ isLive: false })
    await openLink()
    answerWith(copy.replace)
    await opened()
    expectCohosting()
    expect(announce).not.toHaveBeenCalled()
    click(button(header.menu))
    expect(within(screen.getByRole('dialog', { name: header.menu })).getByRole('button', { name: board.undo })).toBeDisabled()
  })

  it('a session that has ended on this device is replaced without asking', async () => {
    device(tuesday(), undefined, true)
    await openLink()
    expect(question()).toBeNull()
    expectCohosting()
  })
})

describe('a co-host link on a device that holds this same session, code and key (T12.6)', () => {
  it('changes nothing: the organizer’s device stays the organizer’s', async () => {
    const session = friday()
    device(session, { code: CODE, secret: SECRET, version: 7 })
    await openLink()
    expect(question()).toBeNull()
    expect(said()).toEqual([])
    expect(heading()).toHaveTextContent('Friday Night')
    expectSame(saved(), session)
    expect(loadLiveKey()).toEqual({ code: CODE, secret: SECRET, version: 7 })
    expect(screen.queryByText(new RegExp(header.cohost))).toBeNull()
    await pass(60_000)
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('a co-host opening the link again stays a co-host', async () => {
    const page = await openLink()
    page.unmount()
    await openLink()
    expect(question()).toBeNull()
    expectCohosting()
  })

  it('a score not sent yet isn’t lost: it goes out', async () => {
    const session = friday()
    const unsent = fillCourts(recordScore(session, on(session, 1).id, 11, 7, T1), T1)
    device(unsent, { code: CODE, secret: SECRET, version: 7 })
    await openLink()
    await pass(5_000)
    expectSame(saved(), unsent)
    expectSame(published(), unsent)
    expect(loadLiveKey()).toEqual({ code: CODE, secret: SECRET, version: 8 })
  })

  it('the same code with another good key isn’t the same session here: it asks, then publishes with the new key', async () => {
    device(friday(), { code: CODE, secret: 'KeyBefore_1', version: 7 })
    await openLink()
    expect(loadLiveKey()!.secret).toBe('KeyBefore_1')
    answerWith(copy.replace)
    await opened()
    expectCohosting()
    score(1)
    await pass(5_000)
    expect(publishLiveStack.mock.calls.map(([i]) => [i.secret, i.version])).toEqual([[SECRET, 8]])
    expectCohosting()
  })
})

// ---------- the ?tv=1 window ----------

describe('a co-host link in the ?tv=1 window (T12.6)', () => {
  const urls = [`/paddle-stack?tv=1&host=${CODE}#key=${SECRET}`, `/paddle-stack?host=${CODE}&tv=1#key=${SECRET}`]

  it.each(urls)('is only taken out of the address bar: %s', async (url) => {
    const session = ownSession()
    await openLink(url)
    await pass(60_000)
    expect(window.location.hash).toBe('')
    expect(window.location.search).not.toContain('host')
    expect(getLiveStack).not.toHaveBeenCalled()
    expect(checkLiveKey).not.toHaveBeenCalled()
    expect(publishLiveStack).not.toHaveBeenCalled()
    expect(joins).toEqual([])
    expectSame(saved(), session)
    expect(loadLiveKey()).toEqual(OWN)
    expect(question()).toBeNull()
    expect(said()).toEqual([])
  })

  it('with no session on the device: it isn’t said to be opening', async () => {
    await openLink(urls[0])
    expect(said()).toEqual([])
    expect(loadStack()).toBeNull()
    expect(loadLiveKey()).toBeNull()
  })
})

// ---------- inside Messenger, Facebook and Instagram ----------

describe('a co-host link opened inside an app (T12.6; user, 2026-12-31)', () => {
  const APPS = {
    Messenger:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/437.0.0.33.116;FBBV/545432040;FBDV/iPhone14,2;FBMD/iPhone;FBSN/iOS;FBSV/17.1;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5]',
    Facebook:
      'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A.231205.015; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.144 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/444.0.0.36.118;]',
    Instagram:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 307.0.0.34.111 (iPhone14,2; iOS 17_1; en_US; en; scale=3.00; 1170x2532; 532277016)',
  }
  const SAFARI =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1'
  const inside = (userAgent: string) => vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(userAgent)
  const writeText = vi.fn<(text: string) => Promise<void>>()
  beforeEach(() => {
    writeText.mockReset().mockResolvedValue()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true, writable: true })
  })
  afterEach(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true, writable: true })
  })

  it.each(Object.entries(APPS))('%s: a note on the board copies the co-host link, and closes', async (_app, userAgent) => {
    inside(userAgent)
    await openLink(`/paddle-stack?host=${CODE}&fbclid=IwAR0_x-9#key=${SECRET}`)
    expectCohosting()
    expect(within(note()!).getByText(copy.inApp.note)).toBeInTheDocument()
    click(within(note()!).getByRole('button', { name: live.copyLink }))
    await pass(0)
    expect(writeText.mock.calls).toEqual([[COHOST_URL]])
    expect(within(note()!).getByText(live.copied)).toBeInTheDocument()
    click(within(note()!).getByRole('button', { name: copy.inApp.close }))
    expect(note()).toBeNull()
    expectCohosting()
  })

  it('not after a reload', async () => {
    inside(APPS.Messenger)
    const page = await openLink()
    expect(note()).toBeInTheDocument()
    page.unmount()
    await openLink('/paddle-stack')
    expectCohosting()
    expect(note()).toBeNull()
  })

  it('not in Safari', async () => {
    inside(SAFARI)
    await openLink()
    expectCohosting()
    expect(note()).toBeNull()
  })

  it('not for a link that couldn’t be used', async () => {
    inside(APPS.Messenger)
    server[CODE]!.secret = 'AnotherKey_1'
    await openLink()
    expect(said()).toEqual(['bad'])
    expect(note()).toBeNull()
  })

  it('on a device with a session of its own: only once it is replaced', async () => {
    inside(APPS.Messenger)
    ownSession()
    const page = await openLink()
    expect(note()).toBeNull()
    answerWith(copy.keep)
    await opened()
    expect(note()).toBeNull()
    page.unmount()
    await openLink()
    answerWith(copy.replace)
    await opened()
    expectCohosting()
    expect(note()).toBeInTheDocument()
  })
})
