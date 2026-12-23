// T10.3a Two-tap scoring on the organizer's board (TASKS.md Milestone 10; SPEC §6 rows of 2026-12-23).
// Do: "Tapping a side opens the score sheet with that side as the winner; tapping the loser's points saves (11–7 in two
// taps, no keyboard). 'Playing to' 11, 15 or 21 is remembered for the session (11 at first); '10 or more' covers long
// games (the winner gets 2 more than the loser, or the target if higher); 'No score' is today's Skip. A score the pad
// can't give (an 11–10 win) goes in with Other score on the sheet, which opens two boxes to type any score, with today's
// rules and messages. In a Winner only session the tap records the win at once."
// Acceptance: "tests cover the two-tap score, each target, 10 or more, Other score (11–10, and each refused score's
// message), No score, Winner only".
//
// Plan names (copy under `paddleStack.board`): the side buttons `sideWon(team, n)`; the sheet is the dialog
// `score.title(n)`: two side buttons named by the team with `aria-pressed`; the group `score.target` with "11", "15",
// "21"; `score.points(n)`; `score.more` / `score.fewer`; `score.none`; `score.other` → two boxes (`scoreFor` + team),
// `saveScore`, `score.back`; `score.close`. The target is `StackState.target` (storage.t103a.test.ts). The message after
// a result is in StackPage.message.t103a.test.tsx, focus in StackPage.focus.t103a.test.tsx.
// The live API and the voice are mocked (never the network); storage, the live hook and the publisher are the real ones.
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts, recordScore } from './engine'
import { saveLiveKey } from './live/liveKey'
import { buildSnapshot } from './live/snapshot'
import { StackPage } from './StackPage'
import { STACK_STORAGE_KEY, loadStack, saveStack } from './storage'
import type { Session } from './types'

const publishLiveStack = vi.fn()

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})
vi.mock('./live/api', async () => {
  const actual = await vi.importActual<typeof import('./live/api')>('./live/api')
  return {
    ...actual,
    goLive: vi.fn(),
    publishLiveStack: (...a: unknown[]) => publishLiveStack(...a),
    getLiveStack: vi.fn(),
    subscribeLiveStack: () => () => {},
  }
})
// qr-creator draws on a real canvas, which jsdom lacks.
vi.mock('qr-creator', () => ({ default: { render: vi.fn() } }))

const { board, session: menu, start, end, ended } = paddleStack
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo']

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
  publishLiveStack.mockReset().mockImplementation(async (input: { version: number }) => ({ version: input.version, expiresAt: '2026-12-27T00:00:00Z' }))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------- helpers ----------

type User = ReturnType<typeof userEvent.setup>

/** Fair rotation, 1 court, 6 players: Ana & Cy against Ben & Dee on court 1; Eli, Fay waiting. */
const six = () => fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 6) }))

const page = () => (
  <MemoryRouter initialEntries={['/paddle-stack']}>
    <StackPage />
  </MemoryRouter>
)
function renderWith(session: Session, target?: 11 | 15 | 21) {
  saveStack({ session, ended: false, ...(target ? { target } : {}) })
  return render(page())
}
const saved = () => loadStack()!.session
const first = () => saved().games[0]
const court = (n: number) => screen.getByRole('region', { name: `${board.court} ${n}` })
const side = (n: number, team: string) => within(court(n)).getByRole('button', { name: board.sideWon(team, n) })
const sides = (n: number) => within(court(n)).getAllByRole('button', { name: (name) => name.endsWith(board.sideWon('', n)) })
const querySheet = (n = 1) => screen.queryByRole('dialog', { name: board.score.title(n) })
const sheet = (n = 1) => within(screen.getByRole('dialog', { name: board.score.title(n) }))
const points = (n: number) => sheet().queryByRole('button', { name: board.score.points(n) })
const target = (n: 11 | 15 | 21) => within(sheet().getByRole('group', { name: board.score.target })).getByRole('button', { name: String(n) })
const pressedTargets = () => ([11, 15, 21] as const).filter((n) => target(n).getAttribute('aria-pressed') === 'true')

/** Opens the sheet by tapping a side of court 1's first game. */
async function openSheet(user: User, team = 'Ana & Cy') {
  await user.click(side(1, team))
  return sheet()
}
async function openOther(user: User, team = 'Ana & Cy') {
  await user.click((await openSheet(user, team)).getByRole('button', { name: board.score.other }))
}
const boxes = () => sheet().getAllByRole('textbox') as HTMLInputElement[]
async function typeScore(user: User, a: string, b: string) {
  const [boxA, boxB] = boxes()
  await user.clear(boxA)
  if (a) await user.type(boxA, a)
  await user.clear(boxB)
  if (b) await user.type(boxB, b)
  await user.click(sheet().getByRole('button', { name: board.saveScore }))
}
async function menuItem(user: User, name: string) {
  await user.click(screen.getByRole('button', { name: menu.menu }))
  return within(screen.getByRole('dialog', { name: menu.menu })).getByRole('button', { name })
}

// ---------- copy ----------

describe('the score sheet copy (T10.3a)', () => {
  it('is in paddleStack.board, as the plan names it', () => {
    expect(board.sideWon('Andrew & Juan', 1)).toBe('Andrew & Juan won, court 1')
    expect(board.score.title(1)).toBe('Court 1: who won?')
    expect(board.score.target).toBe('Playing to')
    expect(board.score.points(7)).toBe('Loser scored 7')
    expect(board.score.more).toBe('10 or more')
    expect(board.score.fewer).toBe('0 to 9')
    expect(board.score.none).toBe('No score')
    expect(board.score.other).toBe('Other score')
    expect(board.score.back).toBe('Back')
    expect(board.score.close).toBe('Close')
  })

  it('drops the old buttons’ copy', () => {
    for (const key of ['enterScore', 'skipScore', 'replaceLabel']) expect(board, key).not.toHaveProperty(key)
  })
})

// ---------- two taps ----------

describe('the two-tap score (T10.3a)', () => {
  it('11–7: tap the side that won, then the loser’s points', async () => {
    const user = userEvent.setup()
    renderWith(six())
    await user.click(side(1, 'Ana & Cy'))
    await user.click(points(7)!)
    expect(first()).toMatchObject({ status: 'scored', scoreA: 11, scoreB: 7 })
    expect(querySheet()).toBeNull()
    // The next game is on court 1.
    expect(court(1)).toHaveTextContent('Eli')
    expect(court(1)).toHaveTextContent('Fay')
  })

  it('the other side: tapping Ben & Dee, then 4, is a 4–11 for them', async () => {
    const user = userEvent.setup()
    renderWith(six())
    await user.click(side(1, 'Ben & Dee'))
    await user.click(points(4)!)
    expect(first()).toMatchObject({ status: 'scored', scoreA: 4, scoreB: 11 })
  })

  it('the first tap records nothing: it opens the sheet with that side pressed', async () => {
    const user = userEvent.setup()
    const s = six()
    renderWith(s)
    const dialog = await openSheet(user, 'Ben & Dee')
    expect(dialog.getByRole('button', { name: 'Ben & Dee' })).toHaveAttribute('aria-pressed', 'true')
    expect(dialog.getByRole('button', { name: 'Ana & Cy' })).toHaveAttribute('aria-pressed', 'false')
    expect(saved()).toEqual(s)
  })

  it('tapping the other side on the sheet switches the winner', async () => {
    const user = userEvent.setup()
    renderWith(six())
    const dialog = await openSheet(user, 'Ana & Cy')
    await user.click(dialog.getByRole('button', { name: 'Ben & Dee' }))
    expect(dialog.getByRole('button', { name: 'Ben & Dee' })).toHaveAttribute('aria-pressed', 'true')
    expect(dialog.getByRole('button', { name: 'Ana & Cy' })).toHaveAttribute('aria-pressed', 'false')
    await user.click(points(9)!)
    expect(first()).toMatchObject({ scoreA: 9, scoreB: 11 })
  })

  it('offers 0 to 9 to tap, and nothing to type in', async () => {
    const user = userEvent.setup()
    renderWith(six())
    await openSheet(user)
    for (let n = 0; n <= 9; n++) expect(points(n), `${n}`).toBeEnabled()
    expect(points(10)).toBeNull()
    expect(sheet().queryByRole('textbox')).toBeNull()
  })

  it.each([0, 9])('the ends of the pad: 11–%i', async (n) => {
    const user = userEvent.setup()
    renderWith(six())
    await openSheet(user)
    await user.click(points(n)!)
    expect(first()).toMatchObject({ status: 'scored', scoreA: 11, scoreB: n })
  })

  it('scores the court it was opened on: court 12 of 12', async () => {
    const user = userEvent.setup()
    const many = Array.from({ length: 50 }, (_, i) => `P${i + 1}`)
    renderWith(fillCourts(createSession({ format: 'fair', courts: 12, names: many })))
    await user.click(sides(12)[1])
    await user.click(sheet(12).getByRole('button', { name: board.score.points(3) }))
    const ended = saved().games.filter((g) => g.status !== 'playing')
    expect(ended).toHaveLength(1)
    expect(ended[0]).toMatchObject({ court: 12, status: 'scored', scoreA: 3, scoreB: 11 })
  })

  it('singles: one name a side, and the same two taps', async () => {
    const user = userEvent.setup()
    renderWith(fillCourts(createSession({ format: 'fair', courts: 1, play: 'singles', names: NAMES.slice(0, 4) })))
    const dialog = await openSheet(user, 'Ben')
    expect(dialog.getByRole('button', { name: 'Ben' })).toHaveAttribute('aria-pressed', 'true')
    expect(dialog.getByRole('button', { name: 'Ana' })).toHaveAttribute('aria-pressed', 'false')
    await user.click(points(8)!)
    expect(first()).toMatchObject({ scoreA: 8, scoreB: 11 })
  })

  it('a locked pair is named as one team, on the card and on the sheet', async () => {
    const user = userEvent.setup()
    renderWith(fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 6), locks: [['Ana', 'Ben']] })))
    const dialog = await openSheet(user, 'Ana & Ben')
    expect(dialog.getByRole('button', { name: 'Ana & Ben' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(points(2)!)
    expect(first()).toMatchObject({ scoreA: 11, scoreB: 2 })
  })

  it('a game that ends in the other window closes its sheet, so a late tap can’t score the next one', async () => {
    const user = userEvent.setup()
    renderWith(six())
    await openSheet(user)
    const other = fillCourts(recordScore(saved(), first().id, 11, 3))
    saveStack({ session: other, ended: false })
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STACK_STORAGE_KEY, newValue: localStorage.getItem(STACK_STORAGE_KEY) }))
    })
    expect(querySheet()).toBeNull()
    expect(saved()).toEqual(other)
  })
})

// ---------- playing to ----------

describe('"Playing to" 11, 15 or 21 (T10.3a)', () => {
  it('11 is pressed at first', async () => {
    const user = userEvent.setup()
    renderWith(six())
    await openSheet(user)
    expect(pressedTargets()).toEqual([11])
  })

  it.each([
    [11, 7, 11],
    [15, 7, 15],
    [21, 9, 21],
  ] as const)('playing to %i, the loser with %i: the winner has %i', async (to, loser, winner) => {
    const user = userEvent.setup()
    // Starts from another target, so the tap on this one counts.
    renderWith(six(), to === 11 ? 21 : 11)
    await openSheet(user)
    await user.click(target(to))
    expect(pressedTargets()).toEqual([to])
    expect(first().status, 'choosing a target scores nothing').toBe('playing')
    await user.click(points(loser)!)
    expect(first()).toMatchObject({ status: 'scored', scoreA: winner, scoreB: loser })
  })

  it('is remembered for the next games, and through a reload', async () => {
    const user = userEvent.setup()
    const view = renderWith(six())
    await openSheet(user)
    await user.click(target(15))
    await user.click(points(6)!)
    expect(loadStack()!.target).toBe(15)
    await user.click(sides(1)[0])
    expect(pressedTargets()).toEqual([15])
    view.unmount()
    render(page())
    await user.click(sides(1)[0])
    expect(pressedTargets()).toEqual([15])
  })

  it('is remembered when the sheet is closed with nothing scored', async () => {
    const user = userEvent.setup()
    const s = six()
    renderWith(s)
    await openSheet(user)
    await user.click(target(21))
    await user.click(sheet().getByRole('button', { name: board.score.close }))
    expect(loadStack()!.target).toBe(21)
    expect(saved()).toEqual(s)
    await openSheet(user)
    expect(pressedTargets()).toEqual([21])
  })

  it('a stored target that isn’t 11, 15 or 21 is ignored: 11 is pressed', async () => {
    const user = userEvent.setup()
    saveStack({ session: six(), ended: false })
    const raw = JSON.parse(localStorage.getItem(STACK_STORAGE_KEY)!) as Record<string, unknown>
    localStorage.setItem(STACK_STORAGE_KEY, JSON.stringify({ ...raw, target: 12 }))
    render(page())
    await openSheet(user)
    expect(pressedTargets()).toEqual([11])
  })

  it('a new session starts at 11 again', async () => {
    const user = userEvent.setup()
    renderWith(six(), 21)
    await openSheet(user)
    expect(pressedTargets()).toEqual([21])
    await user.keyboard('{Escape}')
    await user.click(await menuItem(user, end.button))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: end.yes }))
    await user.click(screen.getByRole('button', { name: ended.again }))
    // The Courts stepper (T10.4): 2 at first, so one press for 1.
    await user.click(within(screen.getByRole('group', { name: start.courtsLabel })).getByRole('button', { name: start.fewerCourts }))
    await user.click(screen.getByRole('textbox', { name: start.namesLabel }))
    await user.paste('Ana\nBen\nCy\nDee\nEli')
    await user.click(screen.getByRole('button', { name: start.submitWith(5, 1) }))
    await user.click(sides(1)[0])
    expect(pressedTargets()).toEqual([11])
  })

  it('isn’t an undo step, and Undo leaves it as chosen', async () => {
    const user = userEvent.setup()
    const s = six()
    renderWith(s)
    await openSheet(user)
    await user.click(target(15))
    await user.keyboard('{Escape}')
    expect(await menuItem(user, board.undo)).toBeDisabled()
    await user.keyboard('{Escape}')
    await openSheet(user)
    await user.click(points(6)!)
    await user.click(await menuItem(user, board.undo))
    expect(saved()).toEqual(s)
    expect(loadStack()!.target).toBe(15)
    await openSheet(user)
    expect(pressedTargets()).toEqual([15])
  })

  it('isn’t published: the live board gets the score and no target', async () => {
    const user = userEvent.setup()
    saveLiveKey({ code: 'KEPT', secret: 'KEPTSECRET', version: 3 })
    renderWith(six())
    await openSheet(user)
    await user.click(target(21))
    await user.click(points(5)!)
    await waitFor(() => expect(publishLiveStack).toHaveBeenCalled())
    const { snapshot } = publishLiveStack.mock.calls.at(-1)![0] as { snapshot: unknown }
    expect(snapshot).toEqual(buildSnapshot(saved()))
    expect(JSON.stringify(publishLiveStack.mock.calls)).not.toContain('target')
  })
})

// ---------- 10 or more ----------

describe('"10 or more" (T10.3a)', () => {
  it('swaps 0–9 for 10–24, and "0 to 9" goes back', async () => {
    const user = userEvent.setup()
    renderWith(six())
    const dialog = await openSheet(user)
    expect(dialog.queryByRole('button', { name: board.score.fewer })).toBeNull()
    await user.click(dialog.getByRole('button', { name: board.score.more }))
    for (let n = 10; n <= 24; n++) expect(points(n), `${n}`).toBeEnabled()
    expect(points(9)).toBeNull()
    expect(points(25)).toBeNull()
    expect(dialog.queryByRole('button', { name: board.score.more })).toBeNull()
    await user.click(dialog.getByRole('button', { name: board.score.fewer }))
    for (let n = 0; n <= 9; n++) expect(points(n), `${n}`).toBeEnabled()
    expect(points(10)).toBeNull()
    expect(first().status).toBe('playing')
  })

  it.each([
    [11, 10, 12],
    [11, 24, 26],
    [15, 13, 15],
    [15, 14, 16],
    [21, 10, 21],
    [21, 20, 22],
  ] as const)('playing to %i, the loser with %i: the winner has %i', async (to, loser, winner) => {
    const user = userEvent.setup()
    renderWith(six(), to)
    const dialog = await openSheet(user, 'Ben & Dee')
    await user.click(dialog.getByRole('button', { name: board.score.more }))
    await user.click(points(loser)!)
    expect(first()).toMatchObject({ status: 'scored', scoreA: loser, scoreB: winner })
    expect(querySheet()).toBeNull()
  })
})

// ---------- other score ----------

describe('Other score (T10.3a)', () => {
  it('opens two boxes named by team, team A first, whichever side was tapped', async () => {
    const user = userEvent.setup()
    renderWith(six())
    await openOther(user, 'Ben & Dee')
    const [a, b] = boxes()
    expect(boxes()).toHaveLength(2)
    expect(a).toHaveAccessibleName(`${board.scoreFor} Ana & Cy`)
    expect(b).toHaveAccessibleName(`${board.scoreFor} Ben & Dee`)
    expect(points(7), 'the pad gives way to the boxes').toBeNull()
  })

  it('11–10, which the pad can’t give', async () => {
    const user = userEvent.setup()
    renderWith(six())
    await openOther(user)
    await typeScore(user, '11', '10')
    expect(first()).toMatchObject({ status: 'scored', scoreA: 11, scoreB: 10 })
    expect(querySheet()).toBeNull()
  })

  it('the typed scores say who won, not the side tapped first', async () => {
    const user = userEvent.setup()
    renderWith(six())
    await openOther(user, 'Ana & Cy')
    await typeScore(user, '10', '11')
    expect(first()).toMatchObject({ status: 'scored', scoreA: 10, scoreB: 11 })
  })

  it.each([
    ['a tie', '11', '11', 'tie'],
    ['a winner under 11', '10', '8', 'lowScore'],
    ['a score over 99', '100', '8', 'badScore'],
    ['a half point', '11', '7.5', 'badScore'],
    ['a minus score', '11', '-1', 'badScore'],
    ['letters', 'eleven', '7', 'badScore'],
    ['an empty box', '11', '', 'badScore'],
  ] as const)('refuses %s: its message, the values kept, nothing saved', async (_, a, b, key) => {
    const user = userEvent.setup()
    const s = six()
    renderWith(s)
    await openOther(user)
    await typeScore(user, a, b)
    expect(sheet().getByRole('alert')).toHaveTextContent(board[key])
    expect(boxes().map((x) => x.value)).toEqual([a, b])
    expect(saved()).toEqual(s)
    // Put right, it saves.
    await typeScore(user, '15', '13')
    expect(first()).toMatchObject({ status: 'scored', scoreA: 15, scoreB: 13 })
  })

  it('Back returns to the pad with nothing saved', async () => {
    const user = userEvent.setup()
    const s = six()
    renderWith(s)
    await openOther(user)
    await user.type(boxes()[0], '11')
    await user.click(sheet().getByRole('button', { name: board.score.back }))
    expect(sheet().queryByRole('textbox')).toBeNull()
    expect(points(7)).toBeEnabled()
    expect(saved()).toEqual(s)
  })
})

// ---------- no score, and leaving ----------

describe('No score and closing the sheet (T10.3a)', () => {
  it('No score on the sheet ends the game with no result, and the next one goes on', async () => {
    const user = userEvent.setup()
    renderWith(six())
    await user.click((await openSheet(user)).getByRole('button', { name: board.score.none }))
    expect(first().status).toBe('skipped')
    expect(first()).not.toHaveProperty('scoreA')
    expect(querySheet()).toBeNull()
    expect(court(1)).toHaveTextContent('Eli')
  })

  it('No score in the court menu does the same', async () => {
    const user = userEvent.setup()
    renderWith(six())
    await user.click(within(court(1)).getByRole('button', { name: board.courtOptions(1) }))
    await user.click(within(screen.getByRole('dialog', { name: board.courtMenu(1) })).getByRole('button', { name: board.score.none }))
    expect(first().status).toBe('skipped')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(court(1)).toHaveTextContent('Eli')
  })

  it.each(['Close', 'Escape'])('%s leaves the game as it was, from the pad and from Other score', async (how) => {
    const user = userEvent.setup()
    const s = six()
    renderWith(s)
    const leave = async () => {
      if (how === 'Escape') await user.keyboard('{Escape}')
      else await user.click(sheet().getByRole('button', { name: board.score.close }))
    }
    await openSheet(user)
    await leave()
    expect(querySheet()).toBeNull()
    expect(saved()).toEqual(s)
    await openOther(user)
    await user.type(boxes()[0], '11')
    await leave()
    expect(querySheet()).toBeNull()
    expect(saved()).toEqual(s)
    expect(side(1, 'Ana & Cy')).toBeEnabled()
  })
})

// ---------- Winner only ----------

describe('a Winner only session (T10.3a)', () => {
  const winnerOnly = () => fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 6), scoring: 'winner' }))

  it.each([
    ['Ana & Cy', 'A'],
    ['Ben & Dee', 'B'],
  ] as const)('tapping %s records the win at once, with no sheet and no scores', async (team, winner) => {
    const user = userEvent.setup()
    renderWith(winnerOnly())
    await user.click(side(1, team))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(first()).toMatchObject({ status: 'scored', winner })
    expect(first()).not.toHaveProperty('scoreA')
    expect(court(1)).toHaveTextContent('Eli')
  })
})
