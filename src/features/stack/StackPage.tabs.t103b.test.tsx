// T10.3b The board's tabs on a phone, and everything at once on a wide screen (TASKS.md Milestone 10).
// Do: "on a phone the board has three tabs, Courts, Line and Standings; on a wide screen all three show at once, courts
// and standings on the left, next game and line on the right". Acceptance: "tabs work by keyboard and say which is open;
// … 40 players, and the wide layout". Where things stand on the screen is measured in e2e, not here (jsdom has no
// layout).
//
// Plan names: a `tablist` named `board.tabs.label` with the tabs `board.tabs.courts`, `board.tabs.line(n)` (n players
// waiting) and `board.tabs.standings`; `aria-selected`, roving `tabindex`, arrow keys, Home and End move and select; each
// tab controls a `tabpanel` named by it, and the closed panels are `hidden`. Wide is `useWide()`
// (`window.matchMedia('(min-width: 900px)')`, or no `matchMedia`; useWide.t103b.test.ts): no tabs, and the header has
// `tv.open` and `end.button` too.
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { addMatch, createSession, fillCourts, recordScore } from './engine'
import { StackPage } from './StackPage'
import { STACK_STORAGE_KEY, loadStack, saveStack } from './storage'
import type { Session, Team } from './types'

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { board, session: menuCopy, standings, tv, end, ended, start } = paddleStack
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu']
const WIDE = '(min-width: 900px)'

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

/** The window: wide or a phone; `resize` changes it and tells the listeners. */
function fakeWindow(wide: boolean) {
  const listeners = new Set<(e: { matches: boolean; media: string }) => void>()
  const state = { wide }
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    get matches() {
      return query === WIDE && state.wide
    },
    addEventListener: (type: string, fn: (e: { matches: boolean; media: string }) => void) => void (type === 'change' && listeners.add(fn)),
    removeEventListener: (_type: string, fn: (e: { matches: boolean; media: string }) => void) => void listeners.delete(fn),
  }))
  return {
    resize(next: boolean) {
      state.wide = next
      act(() => [...listeners].forEach((fn) => fn({ matches: next, media: WIDE })))
    },
  }
}

beforeEach(() => {
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------- helpers ----------

type User = ReturnType<typeof userEvent.setup>

/** Fair rotation, 1 court, 12 players: Ana & Cy against Ben & Dee on court 1; Eli … Lu, eight players, waiting. */
const twelve = () => fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES }))
/** `twelve()` with the first game scored, so there are standings. */
const scored = () => {
  const s = twelve()
  return fillCourts(recordScore(s, s.games[0].id, 11, 7))
}

function renderWith(session: Session, isEnded = false) {
  saveStack({ session, ended: isEnded })
  return render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
}
function renderPhone(session: Session) {
  fakeWindow(false)
  return renderWith(session)
}

const button = (name: string) => screen.getByRole('button', { name })
const tabs = () => within(screen.getByRole('tablist', { name: board.tabs.label })).getAllByRole('tab')
const tab = (name: string) => screen.getByRole('tab', { name })
const lineTab = () => tabs()[1]
/** The panel a tab controls, open or closed. */
const panelOf = (el: HTMLElement) => document.getElementById(el.getAttribute('aria-controls') ?? '')!
const court = (n: number) => screen.queryByRole('region', { name: `${board.court} ${n}` })
const nextGame = () => screen.queryByRole('region', { name: board.nextGame })
const upNext = () => screen.queryByRole('region', { name: board.upNext })
const standingsRegion = () => screen.queryByRole('region', { name: standings.title })

/** This tab is the open one: selected, the only one in the tab order, its panel shown and the others hidden. */
function expectOpen(name: string) {
  for (const el of tabs()) {
    const open = el.textContent!.trim() === name
    expect(el, el.textContent!).toHaveAttribute('aria-selected', String(open))
    expect(el, el.textContent!).toHaveAttribute('tabindex', open ? '0' : '-1')
    expect(panelOf(el).hidden, `${el.textContent} panel hidden`).toBe(!open)
  }
  // The one panel a screen reader finds is named by its tab.
  expect(screen.getAllByRole('tabpanel')).toEqual([screen.getByRole('tabpanel', { name })])
}

/** Ana & Cy win 11–7 on court 1. */
async function score(user: User) {
  await user.click(button(board.sideWon('Ana & Cy', 1)))
  await user.click(within(screen.getByRole('dialog', { name: board.score.title(1) })).getByRole('button', { name: board.score.points(7) }))
}
async function menuItem(user: User, name: string) {
  await user.click(button(menuCopy.menu))
  await user.click(within(screen.getByRole('dialog', { name: menuCopy.menu })).getByRole('button', { name }))
}

// ---------- the tabs ----------

describe('the board’s tabs on a phone (T10.3b)', () => {
  it('their copy is in paddleStack.board.tabs, as the plan names it', () => {
    expect(board.tabs.label).toBe('Board')
    expect(board.tabs.courts).toBe('Courts')
    expect(board.tabs.line(6)).toBe('Line (6)')
    expect(board.tabs.standings).toBe('Standings')
  })

  it('are Courts, Line (with how many wait) and Standings; Courts is open first', () => {
    renderPhone(twelve())
    expect(tabs().map((t) => t.textContent!.trim())).toEqual([board.tabs.courts, board.tabs.line(8), board.tabs.standings])
    expectOpen(board.tabs.courts)
  })

  it('Courts holds the courts, the next game and the courts row, and nothing of the other two', () => {
    renderPhone(scored())
    const panel = screen.getByRole('tabpanel', { name: board.tabs.courts })
    for (const el of [court(1)!, nextGame()!, screen.getByText(board.courtsOpen(1)), button(board.addCourt)]) expect(panel).toContainElement(el)
    expect(upNext()).toBeNull()
    expect(standingsRegion()).toBeNull()
    expect(screen.queryByRole('textbox', { name: board.addLabel })).toBeNull()
  })

  it('Line holds the line, who is on a break, Fixed match and Add players', async () => {
    const user = userEvent.setup()
    renderPhone(twelve())
    await user.click(lineTab())
    expectOpen(board.tabs.line(8))
    await user.click(button(board.playerOptions(['Hal'])))
    await user.click(within(screen.getByRole('dialog', { name: 'Hal' })).getByRole('button', { name: board.takeBreak }))
    const panel = screen.getByRole('tabpanel', { name: board.tabs.line(7) })
    for (const el of [upNext()!, button(`${board.backInLine} Hal`), button(board.matchButton), screen.getByRole('textbox', { name: board.addLabel })]) {
      expect(panel).toContainElement(el)
    }
    expect(court(1)).toBeNull()
    expect(standingsRegion()).toBeNull()
  })

  it('Standings holds the standings and Share standings', async () => {
    const user = userEvent.setup()
    renderPhone(scored())
    await user.click(tab(board.tabs.standings))
    expectOpen(board.tabs.standings)
    const panel = screen.getByRole('tabpanel', { name: board.tabs.standings })
    expect(panel).toContainElement(screen.getByRole('table', { name: standings.title }))
    expect(panel).toContainElement(button(paddleStack.share.button))
    expect(court(1)).toBeNull()
    expect(upNext()).toBeNull()
  })

  it('the session header stays above them, whichever is open', async () => {
    const user = userEvent.setup()
    renderPhone(twelve())
    for (const el of tabs()) {
      await user.click(el)
      expect(button(menuCopy.menu)).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    }
  })

  it('aren’t on the setup screen or the final standings', () => {
    fakeWindow(false)
    const { unmount } = render(
      <MemoryRouter initialEntries={['/paddle-stack']}>
        <StackPage />
      </MemoryRouter>,
    )
    expect(board.tabs.label).toBe('Board')
    expect(button(start.submit)).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).toBeNull()
    unmount()
    renderWith(scored(), true)
    // The recap since T10.6b: the standings are in its sheet.
    expect(screen.getByRole('region', { name: ended.title })).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).toBeNull()
  })
})

describe('how many wait, in the Line tab’s name (T10.3b)', () => {
  it('counts players, so a pair is two and a match is four', () => {
    let s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES, locks: [['Kit', 'Lu']] }))
    s = addMatch(s, ['Eli', 'Fay'].map((n) => s.players.find((p) => p.name === n)!.id) as Team, ['Gus', 'Hal'].map((n) => s.players.find((p) => p.name === n)!.id) as Team)
    renderPhone(s)
    expect(tab(board.tabs.line(8))).toBeInTheDocument()
  })

  it('follows the line, down to nobody', async () => {
    const user = userEvent.setup()
    renderPhone(fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 5) })))
    await user.click(tab(board.tabs.line(1)))
    await user.click(button(board.playerOptions(['Eli'])))
    await user.click(within(screen.getByRole('dialog', { name: 'Eli' })).getByRole('button', { name: board.leaves }))
    expectOpen(board.tabs.line(0))
    expect(within(upNext()!).getByText(board.lineEmpty)).toBeInTheDocument()
  })

  it('40 players on 4 courts: "Line (24)", and every one is in the line', async () => {
    const user = userEvent.setup()
    const names = Array.from({ length: 40 }, (_, i) => `Player ${i + 1}`)
    renderPhone(fillCourts(createSession({ format: 'fair', courts: 4, names })))
    await user.click(tab(board.tabs.line(24)))
    expect(upNext()!.querySelectorAll('li')).toHaveLength(24)
  })
})

// ---------- by keyboard ----------

describe('the tabs by keyboard (T10.3b)', () => {
  it('the arrow keys, Home and End move and open; focus is on the open tab', async () => {
    const user = userEvent.setup()
    renderPhone(twelve())
    const [courts, line, last] = [board.tabs.courts, board.tabs.line(8), board.tabs.standings]
    act(() => tab(courts).focus())
    for (const [key, opened] of [
      ['{ArrowRight}', line],
      ['{ArrowRight}', last],
      ['{ArrowLeft}', line],
      ['{ArrowLeft}', courts],
      ['{End}', last],
      ['{Home}', courts],
    ]) {
      await user.keyboard(key)
      expectOpen(opened)
      expect(tab(opened), key).toHaveFocus()
    }
  })

  it('Tab stops once on the tabs, at the open one, then goes on into its panel', async () => {
    const user = userEvent.setup()
    renderPhone(twelve())
    await user.click(tab(board.tabs.standings))
    await user.click(lineTab())
    await user.tab({ shift: true })
    expect(tabs()).not.toContain(document.activeElement)
    await user.tab()
    expect(lineTab()).toHaveFocus()
    await user.tab()
    const panel = screen.getByRole('tabpanel', { name: board.tabs.line(8) })
    expect(panel === document.activeElement || panel.contains(document.activeElement)).toBe(true)
  })
})

// ---------- what keeps the tab ----------

describe('the open tab stays (T10.3b)', () => {
  it('through a score, and its undo from the message', async () => {
    const user = userEvent.setup()
    renderPhone(twelve())
    await score(user)
    expectOpen(board.tabs.courts)
    await user.click(button(board.undo))
    expectOpen(board.tabs.courts)
  })

  it('Standings, through a score from another window and an undo from the session menu', async () => {
    const user = userEvent.setup()
    renderPhone(twelve())
    await score(user)
    await user.click(tab(board.tabs.standings))
    await menuItem(user, board.undo)
    expect(loadStack()!.session.games).toHaveLength(1)
    expectOpen(board.tabs.standings)
    act(() => {
      saveStack({ session: scored(), ended: false })
      window.dispatchEvent(new StorageEvent('storage', { key: STACK_STORAGE_KEY }))
    })
    expect(screen.getByRole('table', { name: standings.title })).toBeInTheDocument()
    expectOpen(board.tabs.standings)
  })

  it('Line, through TV mode', async () => {
    const user = userEvent.setup()
    renderPhone(twelve())
    await user.click(lineTab())
    await menuItem(user, tv.open)
    expect(screen.queryByRole('tablist')).toBeNull()
    await user.click(button(tv.exit))
    expectOpen(board.tabs.line(8))
  })

  it('Line, through a break and its Undo: the message shows on every tab', async () => {
    const user = userEvent.setup()
    const s = twelve()
    renderPhone(s)
    await user.click(lineTab())
    await user.click(button(board.playerOptions(['Ida'])))
    await user.click(within(screen.getByRole('dialog', { name: 'Ida' })).getByRole('button', { name: board.takeBreak }))
    expectOpen(board.tabs.line(7))
    expect(screen.getByText(board.breakDone(['Ida']))).toBeInTheDocument()
    await user.click(button(board.undo))
    expect(loadStack()!.session).toEqual(s)
    expectOpen(board.tabs.line(8))
  })
})

// ---------- a wide screen ----------

describe('a wide screen shows it all at once (T10.3b)', () => {
  const follows = (a: HTMLElement, b: HTMLElement) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

  it.each<[string, () => void]>([
    ['at 900 px or more', () => void fakeWindow(true)],
    ['in a browser with no matchMedia', () => vi.stubGlobal('matchMedia', undefined)],
  ])('%s: no tabs; courts, next game, line and standings are all there', (_, stub) => {
    stub()
    expect(board.tabs.label).toBe('Board')
    renderWith(scored())
    for (const role of ['tablist', 'tab', 'tabpanel']) expect(screen.queryAllByRole(role), role).toHaveLength(0)
    for (const el of [court(1), nextGame(), upNext(), standingsRegion()]) expect(el).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: board.addLabel })).toBeInTheDocument()
    expect(screen.getByRole('table', { name: standings.title })).toBeInTheDocument()
  })

  it('each side reads in order: courts, courts row, standings; and next game, line', () => {
    fakeWindow(true)
    renderWith(scored())
    const row = button(board.addCourt)
    expect(follows(court(1)!, row), 'courts, then the courts row').toBe(true)
    expect(follows(row, standingsRegion()!), 'the courts row, then the standings').toBe(true)
    expect(follows(nextGame()!, upNext()!), 'the next game, then the line').toBe(true)
  })

  it('the header has TV mode, which opens it', async () => {
    const user = userEvent.setup()
    fakeWindow(true)
    renderWith(twelve())
    await user.click(button(tv.open))
    expect(screen.getByText(tv.footer)).toBeInTheDocument()
    await user.click(button(tv.exit))
    expect(court(1)).toBeInTheDocument()
  })

  it('the header has End session, which asks first', async () => {
    const user = userEvent.setup()
    fakeWindow(true)
    const s = twelve()
    renderWith(s)
    await user.click(button(end.button))
    expect(screen.getByRole('alertdialog')).toHaveTextContent(end.confirm)
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: end.no }))
    expect(loadStack()).toMatchObject({ session: s, ended: false })
    await user.click(button(end.button))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: end.yes }))
    expect(loadStack()!.ended).toBe(true)
    expect(screen.getByRole('heading', { name: ended.title })).toBeInTheDocument()
  })

  it('made narrow it gets the tabs, and made wide again it loses them, with the session as it was', () => {
    const view = fakeWindow(true)
    const s = twelve()
    renderWith(s)
    expect(screen.queryByRole('tablist')).toBeNull()
    view.resize(false)
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1)
    expect(tabs()).toHaveLength(3)
    view.resize(true)
    expect(screen.queryByRole('tablist')).toBeNull()
    for (const el of [court(1), upNext(), standingsRegion()]) expect(el).toBeInTheDocument()
    expect(loadStack()!.session).toEqual(s)
  })

  it('40 players: the whole line and, once there are scores, every player in the standings', () => {
    fakeWindow(true)
    const names = Array.from({ length: 40 }, (_, i) => `Player ${i + 1}`)
    let s = fillCourts(createSession({ format: 'fair', courts: 4, names }))
    s = fillCourts(recordScore(s, s.games[0].id, 11, 7))
    renderWith(s)
    expect(upNext()!.querySelectorAll('li')).toHaveLength(24)
    expect(screen.getByRole('table', { name: standings.title }).querySelectorAll('tbody tr')).toHaveLength(40)
  })
})
