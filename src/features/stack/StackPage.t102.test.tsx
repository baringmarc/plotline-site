// T10.2 Start times and undo: the organizer's board (TASKS.md Milestone 10, T10.2; SPEC §6 rows of 2026-12-23).
// Do: "each game records when it went on court"; "undo: a list of earlier sessions kept in memory while the page is open
// (not saved; a reload clears it; 20 steps). Every board action that changes the session can be undone, one step at a
// time: a score, a winner, no score, remove, time out, replace, courts, pairs and matches. An undo counts as a change, so
// it's saved and published like any other … a plain Undo button". Acceptance: "undo of each action above (the session is
// exactly the earlier one), several undos in a row, undo then a new action, and an undo while live publishing the next
// version".
//
// Plan names: a button `paddleStack.board.undo` ("Undo") while a session runs, disabled when there is nothing to undo;
// since T10.3a it is in the session menu (`paddleStack.session.menu`; the message after a result has one too, tested in
// StackPage.message.t103a.test.tsx). An action that changes nothing adds no step. An undo makes no voice call-out. The steps are cleared by a reload,
// End session, Start over, a venue hand-off, and a change made in another window (a `storage` event for the stack).
// Since T10.8 (user, 2026-12-24) any court closes, from its own menu; undo of each way is here too.
// The live API and the voice are mocked (never the network); storage, the live hook and the publisher are the real ones.
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { addMatch, closeCourt, createSession, fillCourts, lockPair, timeOut } from './engine'
import { loadLiveKey, saveLiveKey } from './live/liveKey'
import { buildSnapshot } from './live/snapshot'
import { StackPage } from './StackPage'
import { STACK_STORAGE_KEY, VOICE_PREF_KEY, loadStack, saveStack, saveVoicePref } from './storage'
import type { Format, Session, Team } from './types'
import { announce, callOutText, canSpeak } from './voice'

const publishLiveStack = vi.fn()
const getLiveStack = vi.fn()

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => true), announce: vi.fn(() => true), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})
vi.mock('./live/api', async () => {
  const actual = await vi.importActual<typeof import('./live/api')>('./live/api')
  return {
    ...actual,
    goLive: vi.fn(),
    publishLiveStack: (...a: unknown[]) => publishLiveStack(...a),
    getLiveStack: (...a: unknown[]) => getLiveStack(...a),
    subscribeLiveStack: () => () => {},
  }
})
// qr-creator draws on a real canvas, which jsdom lacks.
vi.mock('qr-creator', () => ({ default: { render: vi.fn() } }))

const { start, board, session: copy, tv, end, ended, handoff } = paddleStack

// Late evening in Manila (UTC+8), then past midnight there.
const T0 = Date.parse('2026-12-23T23:30:00+08:00')
const T1 = Date.parse('2026-12-23T23:45:00+08:00')
const T2 = Date.parse('2026-12-24T00:01:00+08:00')
const T3 = Date.parse('2026-12-24T00:20:00+08:00')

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

beforeEach(() => {
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  // Only the clock is fake: timers run as usual.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T1)
  vi.mocked(canSpeak).mockReset().mockReturnValue(true)
  vi.mocked(announce).mockReset().mockReturnValue(true)
  publishLiveStack.mockReset().mockImplementation(async (input: { version: number }) => ({ version: input.version, expiresAt: '2026-12-27T00:00:00Z' }))
  getLiveStack.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
  window.history.replaceState(null, '', '/')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------- helpers ----------

type User = ReturnType<typeof userEvent.setup>

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu']
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const team = (s: Session, list: string[]) => list.map((n) => idOf(s, n)) as Team
const saved = () => loadStack()!.session
const playing = (s: Session) => s.games.filter((g) => g.status === 'playing')

const page = (url = '/paddle-stack') => (
  <MemoryRouter initialEntries={[url]}>
    <StackPage />
  </MemoryRouter>
)
function renderWith(session: Session) {
  saveStack({ session, ended: false })
  return render(page())
}

/** Session menu → the item with this name. */
async function menuItem(user: User, name: string) {
  await click(user, copy.menu)
  return within(screen.getByRole('dialog', { name: copy.menu })).getByRole('button', { name })
}
/** The session menu's Undo; its copy is checked first, so a missing key can't match some other button. */
async function undo(user: User) {
  expect(board.undo, 'board.undo').toBe('Undo')
  await user.click(await menuItem(user, board.undo))
  expect(screen.queryByRole('dialog', { name: copy.menu }), 'undo closes the menu').toBeNull()
}
/** Opens the session menu, reads whether Undo can be used, and closes it again. */
async function canUndo(user: User) {
  expect(board.undo, 'board.undo').toBe('Undo')
  const can = !((await menuItem(user, board.undo)) as HTMLButtonElement).disabled
  await user.keyboard('{Escape}')
  return can
}
function expectNoUndoButton() {
  expect(board.undo, 'board.undo').toBe('Undo')
  expect(screen.queryByRole('button', { name: board.undo })).toBeNull()
  expect(screen.queryByRole('button', { name: copy.menu })).toBeNull()
}
/** The saved state, with the target it means when it holds none (11, T10.3a). */
const savedState = () => {
  const state = loadStack()!
  return { ...state, target: state.target ?? 11 }
}

const court = (n: number) => screen.getByRole('region', { name: `${board.court} ${n}` })
const upNext = () => screen.getByRole('region', { name: board.upNext })
/** A court card's text without its time on court (T10.3a), which moves on by itself. */
const timeless = (el: HTMLElement) =>
  [board.justStarted, ...Array.from({ length: 60 }, (_, m) => board.minutes(59 - m))].reduce((text, t) => text.replace(t, ''), el.textContent ?? '')
/** What the board shows: every court, the line and the standings. */
const boardText = () => [
  screen.queryAllByRole('region', { name: new RegExp(`^${board.court} \\d+$`) }).map(timeless),
  upNext().textContent,
  screen.getByRole('region', { name: paddleStack.standings.title }).textContent,
]

const click = (user: User, name: string) => user.click(screen.getByRole('button', { name }))
/** A side's Options (in the line or on a break) → this item (T10.3b). */
async function option(user: User, names: string[], item: string) {
  await click(user, board.playerOptions(names))
  await user.click(within(screen.getByRole('dialog', { name: names.join(' & ') })).getByRole('button', { name: item }))
}
/** A waiting match's Options → Cancel match, or one of its sides (T10.3b). */
async function matchOption(user: User, a: string, b: string, item: string) {
  await click(user, board.matchOptions(a, b))
  await user.click(within(screen.getByRole('dialog', { name: board.matchEntry(a, b) })).getByRole('button', { name: item }))
}
/** Taps the side that won (team A first), then Other score for any score. */
async function enterScore(user: User, n: number, a: number, b: number) {
  const sides = within(court(n)).getAllByRole('button', { name: (name) => name.endsWith(board.sideWon('', n)) })
  await user.click(sides[b > a ? 1 : 0])
  const sheet = within(screen.getByRole('dialog', { name: board.score.title(n) }))
  await user.click(sheet.getByRole('button', { name: board.score.other }))
  const inputs = sheet.getAllByRole('textbox')
  await user.type(inputs[0], String(a))
  await user.type(inputs[1], String(b))
  await user.click(sheet.getByRole('button', { name: board.saveScore }))
}
/** Court options, open. */
async function courtMenu(user: User, n: number) {
  await user.click(within(court(n)).getByRole('button', { name: board.courtOptions(n) }))
  return within(screen.getByRole('dialog', { name: board.courtMenu(n) }))
}
const closeFromMenu = async (user: User, n: number) => user.click((await courtMenu(user, n)).getByRole('button', { name: board.closeCourt(n) }))
const noScore = async (user: User, n: number) => user.click((await courtMenu(user, n)).getByRole('button', { name: board.score.none }))
/** Court options → Replace a player → this side: T9.5's dialog. */
async function openReplace(user: User, n: number, name: string) {
  const menu = await courtMenu(user, n)
  await user.click(menu.getByRole('button', { name: board.replaceOpen }))
  await click(user, name)
  return within(screen.getByRole('dialog', { name: board.replaceTitle([name]) }))
}
async function endSession(user: User) {
  await user.click(await menuItem(user, end.button))
  await click(user, end.yes)
}
async function addPlayer(user: User, name: string) {
  await user.click(screen.getByRole('textbox', { name: board.addLabel }))
  await user.paste(name)
  await click(user, board.addSubmit)
}
async function startStack(user: User, names: string[], courts = 1) {
  await user.clear(screen.getByRole('textbox', { name: start.namesLabel }))
  await user.click(screen.getByRole('textbox', { name: start.namesLabel }))
  await user.paste(names.join('\n'))
  // The Courts stepper (T10.4).
  const group = within(screen.getByRole('group', { name: start.courtsLabel }))
  const from = Number(group.getByRole('status').textContent)
  for (let i = 0; i < Math.abs(courts - from); i++) {
    await user.click(group.getByRole('button', { name: courts > from ? start.moreCourts : start.fewerCourts }))
  }
  await click(user, start.submitWith(names.length, courts))
}

/** 2 courts, 12 players, games on since T0: Ana & Cy v Ben & Dee, Eli & Gus v Fay & Hal; Ida, Jo, Kit and Lu wait. */
const twelve = (opts: { format?: Format; courts?: number; scoring?: 'winner' } = {}) =>
  fillCourts(createSession({ format: opts.format ?? 'fair', courts: opts.courts ?? 2, names: NAMES, scoring: opts.scoring }), T0)

/** 3 courts, 12 players, games on since T0: every court busy, nobody waiting. */
const threeCourts = () => twelve({ courts: 3 })

// ---------- start times ----------

describe('the board records when each game went on court (T10.2)', () => {
  it('starting a stack gives the first games the time', async () => {
    const user = userEvent.setup()
    render(page())
    vi.setSystemTime(T2)
    await startStack(user, NAMES.slice(0, 8), 2)
    expect(saved().games.map((g) => g.startedAt)).toEqual([T2, T2])
  })

  it('a score gives the next game the time it was saved; the game on the other court keeps its own', async () => {
    const user = userEvent.setup()
    renderWith(twelve())
    vi.setSystemTime(T2)
    await enterScore(user, 1, 11, 7)
    expect(saved().games.map((g) => [g.court, g.status, g.startedAt])).toEqual([
      [1, 'scored', T0],
      [2, 'playing', T0],
      [1, 'playing', T2],
    ])
  })

  it('Winners stay: a score and a winner each give the next game the time', async () => {
    const user = userEvent.setup()
    const first = renderWith(twelve({ format: 'winners-split' }))
    vi.setSystemTime(T2)
    await enterScore(user, 1, 11, 7)
    expect(playing(saved()).find((g) => g.court === 1)!.startedAt).toBe(T2)
    first.unmount()
    renderWith(twelve({ format: 'winners-split', scoring: 'winner' }))
    vi.setSystemTime(T3)
    await click(user, board.sideWon('Ana & Cy', 1))
    expect(playing(saved()).find((g) => g.court === 1)!.startedAt).toBe(T3)
  })

  it('a replaced player leaves the game’s time as it was', async () => {
    const user = userEvent.setup()
    renderWith(twelve())
    vi.setSystemTime(T2)
    await user.click((await openReplace(user, 1, 'Ana')).getByRole('button', { name: board.replaceFront }))
    expect(playing(saved()).map((g) => g.startedAt)).toEqual([T0, T0])
    expect(saved().games[0].replaced).toEqual([idOf(saved(), 'Ana')])
  })
})

// ---------- the button ----------

describe('the Undo button (T10.2)', () => {
  it('is in the session menu while a session runs, disabled when there is nothing to undo; not on the start screen or once ended', async () => {
    const user = userEvent.setup()
    render(page())
    expectNoUndoButton()
    await startStack(user, NAMES.slice(0, 6))
    expect(await canUndo(user)).toBe(false)
    await option(user, ['Eli'], board.takeBreak)
    expect(await canUndo(user)).toBe(true)
    await endSession(user)
    expect(screen.getByRole('heading', { name: ended.title })).toBeInTheDocument()
    expectNoUndoButton()
  })
})

// ---------- undo of each action ----------

type Case = [label: string, session: () => Session, action: (user: User, s: Session) => Promise<void>]

const CASES: Case[] = [
  ['a score', twelve, (user) => enterScore(user, 1, 11, 7)],
  ['a score in Winners stay', () => twelve({ format: 'winners-split' }), (user) => enterScore(user, 1, 11, 7)],
  ['a score that refills an Americano court while the other plays (T10.6c)', () => twelve({ format: 'americano' }), (user) => enterScore(user, 1, 7, 11)],
  ['a score that refills a Mexicano court while the other plays (T10.6c)', () => twelve({ format: 'mexicano' }), (user) => enterScore(user, 1, 7, 11)],
  ['a score in Round Robin', () => twelve({ format: 'round-robin' }), (user) => enterScore(user, 2, 11, 9)],
  ['a score in Skill groups', () => twelve({ format: 'skill-groups' }), (user) => enterScore(user, 2, 11, 9)],
  ['a score in Winners vs Losers', () => twelve({ format: 'winners-losers' }), (user) => enterScore(user, 2, 11, 9)],
  ['a winner', () => twelve({ scoring: 'winner' }), (user) => click(user, board.sideWon('Ben & Dee', 1))],
  ['no score', twelve, (user) => noScore(user, 2)],
  ['a removal', twelve, (user) => option(user, ['Jo'], board.leaves)],
  ['a time out', twelve, (user) => option(user, ['Ida'], board.takeBreak)],
  [
    'back in line',
    () => {
      const s = twelve()
      return timeOut(s, idOf(s, 'Ida'))
    },
    (user) => click(user, `${board.backInLine} Ida`),
  ],
  [
    'a replace to the front of the line',
    twelve,
    async (user) => user.click((await openReplace(user, 1, 'Ana')).getByRole('button', { name: board.replaceFront })),
  ],
  [
    'a replace to a time out',
    twelve,
    async (user) => user.click((await openReplace(user, 2, 'Hal')).getByRole('button', { name: board.replaceTimeOut })),
  ],
  ['a court added, and the game that filled it', twelve, (user) => click(user, board.addCourt)],
  [
    'a free court removed',
    () => fillCourts(createSession({ format: 'fair', courts: 2, names: NAMES.slice(0, 6) }), T0),
    (user) => closeFromMenu(user, 2),
  ],
  ['a busy court set to close', twelve, (user) => closeFromMenu(user, 2)],
  ['Court 1, busy, set to close (T10.8)', twelve, (user) => closeFromMenu(user, 1)],
  ['a second court set to close while the first still is (T10.8)', () => closeCourt(threeCourts(), 1), (user) => closeFromMenu(user, 3)],
  ['Court 2 of 3 closed, free (T10.8)', () => fillCourts(createSession({ format: 'fair', courts: 3, names: NAMES.slice(0, 6) }), T0), (user) => closeFromMenu(user, 2)],
  ['Keep court', () => closeCourt(twelve(), 2), async (user) => user.click((await courtMenu(user, 2)).getByRole('button', { name: board.keepCourt }))],
  ['the score that closed a court', () => closeCourt(twelve(), 2), (user) => enterScore(user, 2, 11, 3)],
  ['the score that closed Court 1 while Court 2 plays on (T10.8)', () => closeCourt(twelve(), 1), (user) => enterScore(user, 1, 11, 3)],
  ['Court 1 opened again, and the game that filled it (T10.8)', () => fillCourts(closeCourt(createSession({ format: 'fair', courts: 2, names: NAMES }), 1), T0), (user) => click(user, board.addCourt)],
  [
    'a pair locked',
    twelve,
    async (user) => {
      await option(user, ['Ida'], board.pair)
      await user.click(within(screen.getByRole('dialog', { name: 'Ida' })).getByRole('button', { name: 'Kit' }))
    },
  ],
  [
    'a pair unlocked',
    () => {
      const s = twelve()
      return lockPair(s, idOf(s, 'Ida'), idOf(s, 'Kit'))
    },
    (user) => option(user, ['Ida', 'Kit'], board.unlock),
  ],
  [
    'a fixed match set up',
    twelve,
    async (user, s) => {
      await click(user, board.matchButton)
      const dialog = within(screen.getByRole('dialog', { name: board.matchTitle }))
      for (const [t, n, name] of [
        [board.matchTeamA, 1, 'Ida'],
        [board.matchTeamA, 2, 'Kit'],
        [board.matchTeamB, 1, 'Jo'],
        [board.matchTeamB, 2, 'Lu'],
      ] as const) {
        await user.selectOptions(dialog.getByRole('combobox', { name: board.matchPickLabel(t, n) }), idOf(s, name))
      }
      await user.click(dialog.getByRole('button', { name: board.matchCreate }))
    },
  ],
  [
    'a fixed match cancelled',
    () => {
      const s = twelve()
      return addMatch(s, team(s, ['Ida', 'Kit']), team(s, ['Jo', 'Lu']))
    },
    (user) => matchOption(user, 'Ida & Kit', 'Jo & Lu', board.matchCancel),
  ],
  [
    'a time out that cancelled a fixed match',
    () => {
      const s = twelve()
      return addMatch(s, team(s, ['Ida', 'Kit']), team(s, ['Jo', 'Lu']))
    },
    async (user) => {
      await matchOption(user, 'Ida & Kit', 'Jo & Lu', 'Lu')
      await user.click(within(screen.getByRole('dialog', { name: 'Lu' })).getByRole('button', { name: board.takeBreak }))
    },
  ],
  ['players added', twelve, (user) => addPlayer(user, 'Mo')],
  [
    'a pair added',
    () =>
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
      ),
    async (user) => {
      await user.type(screen.getByRole('textbox', { name: board.addPairFirst }), 'Gus')
      await user.type(screen.getByRole('textbox', { name: board.addPairSecond }), 'Hal')
      await click(user, board.addPairSubmit)
    },
  ],
]

describe('undo gives back exactly the earlier session, on the board and in storage (T10.2)', () => {
  it.each(CASES)('%s', async (_label, session, action) => {
    const user = userEvent.setup()
    const before = session()
    renderWith(before)
    const shown = boardText()
    expect(await canUndo(user)).toBe(false)
    vi.setSystemTime(T2)
    await action(user, before)
    expect(saved()).not.toEqual(before)
    vi.setSystemTime(T3)
    await undo(user)
    expect(savedState()).toEqual({ session: before, ended: false, target: 11 })
    expect(boardText()).toEqual(shown)
    // The one step is used up.
    expect(await canUndo(user)).toBe(false)
  })
})

// ---------- several steps ----------

describe('several undos (T10.2)', () => {
  it('go back one action at a time, latest first', async () => {
    const user = userEvent.setup()
    const states = [twelve()]
    renderWith(states[0])
    const actions = [
      () => enterScore(user, 1, 11, 7),
      () => option(user, ['Ana'], board.takeBreak),
      () => noScore(user, 2),
      () => click(user, board.addCourt),
      () => addPlayer(user, 'Mo'),
    ]
    for (const [i, action] of actions.entries()) {
      vi.setSystemTime(T1 + (i + 1) * 60_000)
      await action()
      states.push(saved())
      expect(states[i + 1], `action ${i + 1} changed the session`).not.toEqual(states[i])
    }
    for (let i = actions.length - 1; i >= 0; i--) {
      expect(await canUndo(user)).toBe(true)
      await undo(user)
      expect(saved(), `after undoing action ${i + 1}`).toEqual(states[i])
    }
    expect(await canUndo(user)).toBe(false)
  }, 30_000)

  it('a new action after an undo is played on the earlier session, and is the next one undone', async () => {
    const user = userEvent.setup()
    const s = twelve()
    renderWith(s)
    await option(user, ['Ida'], board.takeBreak)
    const afterBreak = saved()
    // The wrong way round, undone, then entered right.
    await enterScore(user, 1, 7, 11)
    await undo(user)
    expect(saved()).toEqual(afterBreak)
    vi.setSystemTime(T2)
    await enterScore(user, 1, 11, 7)
    expect(saved().games).toHaveLength(3)
    expect(saved().games[0]).toMatchObject({ status: 'scored', scoreA: 11, scoreB: 7, startedAt: T0 })
    expect(saved().games[2]).toMatchObject({ court: 1, status: 'playing', startedAt: T2 })
    await undo(user)
    expect(saved()).toEqual(afterBreak)
    await undo(user)
    expect(saved()).toEqual(s)
    expect(await canUndo(user)).toBe(false)
  })

  it('keeps the last 20 steps: after 22 actions, 20 undos reach the session after the second', async () => {
    const user = userEvent.setup()
    const states = [twelve()]
    renderWith(states[0])
    for (let i = 1; i <= 22; i++) {
      await addPlayer(user, `New ${i}`)
      states.push(saved())
    }
    expect(states[22].players).toHaveLength(12 + 22)
    for (let i = 21; i >= 2; i--) {
      await undo(user)
      expect(saved(), `back to action ${i}`).toEqual(states[i])
    }
    expect(await canUndo(user)).toBe(false)
  }, 60_000)
})

describe('an action that changes nothing adds no step (T10.2)', () => {
  it('adding a name already in the session leaves nothing to undo', async () => {
    const user = userEvent.setup()
    const s = twelve()
    renderWith(s)
    await addPlayer(user, 'ana')
    expect(saved()).toEqual(s)
    expect(await canUndo(user)).toBe(false)
  })

  it('and after a real action, one undo still takes back that action', async () => {
    const user = userEvent.setup()
    const s = twelve()
    renderWith(s)
    await option(user, ['Ida'], board.takeBreak)
    await addPlayer(user, 'Ben')
    await undo(user)
    expect(saved()).toEqual(s)
    expect(await canUndo(user)).toBe(false)
  })

  it('a refused score leaves nothing to undo', async () => {
    const user = userEvent.setup()
    const s = twelve()
    renderWith(s)
    await enterScore(user, 1, 7, 5)
    const sheet = within(screen.getByRole('dialog', { name: board.score.title(1) }))
    expect(sheet.getByRole('alert')).toHaveTextContent(board.lowScore)
    await user.click(sheet.getByRole('button', { name: board.score.close }))
    expect(saved()).toEqual(s)
    expect(await canUndo(user)).toBe(false)
  })
})

// ---------- what clears the steps, and what doesn't ----------

describe('the steps are kept in memory only (T10.2)', () => {
  /** After the steps were cleared: a new action is undone back to `base` and no further. */
  async function expectFreshHistory(user: User, base: Session) {
    expect(saved()).toEqual(base)
    expect(await canUndo(user)).toBe(false)
    await addPlayer(user, 'Zed')
    expect(saved()).not.toEqual(base)
    await undo(user)
    expect(saved()).toEqual(base)
    expect(await canUndo(user)).toBe(false)
  }

  it('a reload clears them; an undo made before it stays', async () => {
    const user = userEvent.setup()
    const { unmount } = renderWith(twelve())
    await option(user, ['Ida'], board.takeBreak)
    const kept = saved()
    await option(user, ['Jo'], board.takeBreak)
    await undo(user)
    expect(await canUndo(user)).toBe(true)
    unmount()
    render(page())
    await expectFreshHistory(user, kept)
  })

  it('Start over clears them', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderWith(twelve())
    await option(user, ['Ida'], board.takeBreak)
    expect(await canUndo(user)).toBe(true)
    await user.click(await menuItem(user, paddleStack.restart))
    await startStack(user, NAMES.slice(0, 5))
    await expectFreshHistory(user, saved())
  })

  it('Start over, not confirmed, keeps them', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const s = twelve()
    renderWith(s)
    await option(user, ['Ida'], board.takeBreak)
    await user.click(await menuItem(user, paddleStack.restart))
    await undo(user)
    expect(saved()).toEqual(s)
  })

  it('End session clears them', async () => {
    const user = userEvent.setup()
    renderWith(twelve())
    await option(user, ['Ida'], board.takeBreak)
    expect(await canUndo(user)).toBe(true)
    await endSession(user)
    await click(user, ended.again)
    await startStack(user, NAMES.slice(0, 5))
    await expectFreshHistory(user, saved())
  })

  it('a venue hand-off clears them', async () => {
    const user = userEvent.setup()
    const url = '/paddle-stack?live=VENUECODE_1-x#key=VenueSecret_42-abc'
    getLiveStack.mockResolvedValue({
      title: 'Claudex Open Play',
      courts: 3,
      snapshot: null,
      version: 5,
      ended: false,
      expiresAt: '2026-12-27T00:00:00Z',
      venue: { name: 'Claudex Courts', slug: 'claudex', logoPath: null },
    })
    saveStack({ session: twelve(), ended: false })
    window.history.replaceState(null, '', url)
    render(page(url))
    const replace = await screen.findByRole('button', { name: handoff.replace })
    await option(user, ['Ida'], board.takeBreak)
    expect(await canUndo(user)).toBe(true)
    await user.click(replace)
    expect(saved()).toMatchObject({ title: 'Claudex Open Play', courts: 3, players: [] })
    await expectFreshHistory(user, saved())
  })

  it('a change made in another window clears them', async () => {
    const user = userEvent.setup()
    renderWith(twelve())
    await option(user, ['Ida'], board.takeBreak)
    expect(await canUndo(user)).toBe(true)
    const other = timeOut(saved(), idOf(saved(), 'Jo'))
    act(() => {
      saveStack({ session: other, ended: false })
      window.dispatchEvent(new StorageEvent('storage', { key: STACK_STORAGE_KEY }))
    })
    expect(screen.getByRole('button', { name: `${board.backInLine} Jo` })).toBeInTheDocument()
    await expectFreshHistory(user, other)
  })

  it('another window’s call-out switch is not a change to the stack: they stay', async () => {
    const user = userEvent.setup()
    const s = twelve()
    renderWith(s)
    await option(user, ['Ida'], board.takeBreak)
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: VOICE_PREF_KEY }))
    })
    await undo(user)
    expect(saved()).toEqual(s)
  })

  it('opening and leaving TV mode keeps them', async () => {
    const user = userEvent.setup()
    const s = twelve()
    renderWith(s)
    await option(user, ['Ida'], board.takeBreak)
    await user.click(await menuItem(user, tv.open))
    await click(user, tv.exit)
    await undo(user)
    expect(saved()).toEqual(s)
  })
})

// ---------- voice ----------

describe('an undo makes no call-out (T10.2)', () => {
  it.each<[string, (user: User) => Promise<void>]>([
    ['a score', (user) => enterScore(user, 1, 11, 7)],
    ['a replace', async (user) => user.click((await openReplace(user, 1, 'Ana')).getByRole('button', { name: board.replaceFront }))],
    ['a court added', (user) => click(user, board.addCourt)],
  ])('undoing %s says nothing, with call-outs on', async (_label, action) => {
    const user = userEvent.setup()
    saveVoicePref(true)
    const s = twelve()
    renderWith(s)
    await action(user)
    expect(announce).toHaveBeenCalledTimes(1)
    vi.mocked(announce).mockClear()
    await undo(user)
    expect(saved()).toEqual(s)
    expect(announce).not.toHaveBeenCalled()
  })

  it('the next game after an undo is called out as usual', async () => {
    const user = userEvent.setup()
    saveVoicePref(true)
    renderWith(twelve())
    await enterScore(user, 1, 7, 11)
    await undo(user)
    vi.mocked(announce).mockClear()
    await enterScore(user, 1, 11, 7)
    const s = saved()
    const g = playing(s).find((x) => x.court === 1)!
    const names = (ids: readonly string[]) => ids.map((id) => s.players.find((p) => p.id === id)!.name)
    expect(announce).toHaveBeenCalledTimes(1)
    expect(announce).toHaveBeenCalledWith(callOutText(1, names(g.teamA), names(g.teamB)))
  })
})

// ---------- live ----------

describe('an undo while live (T10.2)', () => {
  it('publishes the earlier board as the next version, start times included', async () => {
    const user = userEvent.setup()
    const s = twelve()
    saveLiveKey({ code: 'KEPT', secret: 'KEPTSECRET', version: 3 })
    renderWith(s)
    await enterScore(user, 1, 11, 7)
    await waitFor(() => expect(loadLiveKey()!.version).toBe(4))
    expect(publishLiveStack).toHaveBeenCalledTimes(1)
    // Past the publisher's gap between two publishes.
    vi.setSystemTime(T2)
    await undo(user)
    await waitFor(() => expect(publishLiveStack).toHaveBeenCalledTimes(2))
    const sent = publishLiveStack.mock.calls[1][0] as { snapshot: { games: { status: string; startedAt?: number }[] }; end?: boolean }
    expect(sent).toMatchObject({ code: 'KEPT', secret: 'KEPTSECRET', version: 5 })
    expect(sent.end ?? false).toBe(false)
    expect(sent.snapshot).toEqual(buildSnapshot(s))
    expect(sent.snapshot.games.map((g) => [g.status, g.startedAt])).toEqual([
      ['playing', T0],
      ['playing', T0],
    ])
    await waitFor(() => expect(loadLiveKey()!.version).toBe(5))
  })
})
