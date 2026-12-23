// T10.3a The session header and its menu (TASKS.md Milestone 10; SPEC §6 rows of 2026-12-23).
// Do: "the page shows its own header: title, format, player count, Live status and a session menu with TV mode, TV in a
// new window, call-outs and their test, Go live (link and QR), Undo, End session and Start over". Acceptance: "every
// option in both menus".
//
// Plan names (copy under `paddleStack.session`): the `h1` is the session's title, or `paddleStack.title`; under it
// "<format label>, <n> players" (`players(n)`; removed players not counted); a live button named by its text,
// `live.off` / `live.on` / `live.reconnecting` / `live.stopped`, opening the dialog `live.title` with `GoLivePanel`; a
// button `menu` opening the dialog of that name. TV, live, undo, end and restart close the menu.
// T10.3b: Take a break and Leaves for the day are in a player's Options, and a wide header has TV mode and End session.
// TV mode itself is in StackPage.tv.test.tsx, Undo in StackPage.t102.test.tsx, the site's own nav and footer in
// src/routes/siteChrome.t103a.test.tsx, focus in StackPage.focus.t103a.test.tsx.
// The live API and the voice are mocked (never the network); storage, the live hook and the publisher are the real ones.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts, timeOut } from './engine'
import { LiveError } from './live/api'
import { saveLiveKey } from './live/liveKey'
import { StackPage } from './StackPage'
import { loadStack, loadVoicePref, saveStack } from './storage'
import type { Session } from './types'
import { announce, callOutText, canSpeak } from './voice'

const publishLiveStack = vi.fn()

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
    getLiveStack: vi.fn(),
    subscribeLiveStack: () => () => {},
  }
})
// qr-creator draws on a real canvas, which jsdom lacks.
vi.mock('qr-creator', () => ({ default: { render: vi.fn() } }))

const { board, session: copy, tv, voice, end, ended, start, live, standings } = paddleStack
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay']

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
  vi.mocked(canSpeak).mockReset().mockReturnValue(true)
  vi.mocked(announce).mockReset().mockReturnValue(true)
  publishLiveStack.mockReset().mockImplementation(async (input: { version: number }) => ({ version: input.version, expiresAt: '2026-12-27T00:00:00Z' }))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------- helpers ----------

type User = ReturnType<typeof userEvent.setup>

const six = (title = 'Tuesday Open Play') => fillCourts(createSession({ format: 'fair', courts: 1, title, names: NAMES }))
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const formatLabel = (id: string) => paddleStack.formats.find((f) => f.id === id)!.label

function renderWith(session: Session, isEnded = false) {
  saveStack({ session, ended: isEnded })
  return render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
}
/** The innermost element whose whole text is this, however it is split into spans. */
const wholeText = (text: string) => (_: string, el: Element | null) => {
  const norm = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()
  return !!el && norm(el) === text && ![...el.children].some((c) => norm(c) === text)
}
const button = (name: string) => screen.getByRole('button', { name })
const queryMenu = () => screen.queryByRole('dialog', { name: copy.menu })
const queryLive = () => screen.queryByRole('dialog', { name: copy.live.title })
async function openMenu(user: User) {
  await user.click(button(copy.menu))
  return within(screen.getByRole('dialog', { name: copy.menu }))
}
/** A waiting player's Options → this item (T10.3b). */
async function playerItem(user: User, name: string, item: string) {
  await user.click(button(board.playerOptions([name])))
  await user.click(within(screen.getByRole('dialog', { name })).getByRole('button', { name: item }))
}

// ---------- the header ----------

describe('the session header (T10.3a)', () => {
  it('its copy is in paddleStack.session, as the plan names it', () => {
    expect(copy.menu).toBe('Session menu')
    expect(copy.players(14)).toBe('14 players')
    expect(copy.players(1)).toBe('1 player')
    expect(copy.live).toMatchObject({ off: 'Go live', on: 'Live', reconnecting: 'Reconnecting…', stopped: 'Stopped', title: 'Live link' })
  })

  it('shows the session’s title as the h1, then its format and how many are playing', () => {
    renderWith(six())
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tuesday Open Play')
    expect(screen.getByText(wholeText(`${formatLabel('fair')}, ${copy.players(6)}`))).toBeInTheDocument()
  })

  it('with no title, the h1 is the page’s own', () => {
    renderWith(six(''))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(paddleStack.title)
  })

  it('counts players on a time out, and not those removed', async () => {
    const user = userEvent.setup()
    let s = six()
    s = timeOut(s, idOf(s, 'Eli'))
    renderWith(s)
    expect(screen.getByText(wholeText(`${formatLabel('fair')}, ${copy.players(6)}`))).toBeInTheDocument()
    await playerItem(user, 'Fay', board.leaves)
    expect(screen.getByText(wholeText(`${formatLabel('fair')}, ${copy.players(5)}`))).toBeInTheDocument()
  })

  it('names the format being played', () => {
    renderWith(fillCourts(createSession({ format: 'winners-losers', courts: 1, names: NAMES })))
    expect(screen.getByText(wholeText(`${formatLabel('winners-losers')}, ${copy.players(6)}`))).toBeInTheDocument()
  })

  it('isn’t there on the setup screen or once the session has ended', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/paddle-stack']}>
        <StackPage />
      </MemoryRouter>,
    )
    expect(copy.menu).toBeTruthy()
    expect(button(start.submit)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: copy.menu })).toBeNull()
    expect(screen.queryByRole('button', { name: copy.live.off })).toBeNull()
    unmount()
    renderWith(six(), true)
    expect(screen.getByRole('heading', { name: ended.title })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: copy.menu })).toBeNull()
    expect(screen.queryByRole('button', { name: copy.live.off })).toBeNull()
  })
})

// ---------- the live button ----------

describe('the live button says how the live link is (T10.3a)', () => {
  it('"Go live" with no live stack; it opens the Live link dialog, where going live starts', async () => {
    const user = userEvent.setup()
    renderWith(six())
    await user.click(button(copy.live.off))
    const dialog = within(screen.getByRole('dialog', { name: copy.live.title }))
    expect(dialog.getByText(live.goLiveIntro)).toBeInTheDocument()
    expect(dialog.getByRole('button', { name: live.goLive })).toBeEnabled()
    await user.keyboard('{Escape}')
    expect(queryLive()).toBeNull()
  })

  it('"Live" once live; the dialog has the players’ link and QR', async () => {
    const user = userEvent.setup()
    saveLiveKey({ code: 'KEPT', secret: 'KEPTSECRET', version: 3 })
    renderWith(six())
    expect(screen.queryByRole('button', { name: copy.live.off })).toBeNull()
    await playerItem(user, 'Eli', board.takeBreak)
    await user.click(await screen.findByRole('button', { name: copy.live.on }))
    const dialog = within(screen.getByRole('dialog', { name: copy.live.title }))
    expect((dialog.getByLabelText(live.linkLabel) as HTMLInputElement).value).toContain('/paddle-stack/live/KEPT')
    expect(dialog.getByLabelText(live.qrLabel)).toBeInTheDocument()
  })

  it('"Reconnecting…" when a change can’t be sent', async () => {
    const user = userEvent.setup()
    publishLiveStack.mockReset().mockRejectedValue(new TypeError('Failed to fetch'))
    saveLiveKey({ code: 'KEPT', secret: 'KEPTSECRET', version: 3 })
    renderWith(six())
    await playerItem(user, 'Eli', board.takeBreak)
    expect(await screen.findByRole('button', { name: copy.live.reconnecting })).toBeEnabled()
    expect(screen.queryByRole('button', { name: copy.live.on })).toBeNull()
  })

  it('"Stopped" when this device can’t update it any more; the dialog says why', async () => {
    const user = userEvent.setup()
    publishLiveStack.mockReset().mockRejectedValue(new LiveError('forbidden'))
    saveLiveKey({ code: 'KEPT', secret: 'KEPTSECRET', version: 3 })
    renderWith(six())
    await playerItem(user, 'Eli', board.takeBreak)
    await user.click(await screen.findByRole('button', { name: copy.live.stopped }))
    expect(within(screen.getByRole('dialog', { name: copy.live.title })).getByText(live.stopped.forbidden)).toBeInTheDocument()
  })
})

// ---------- the session menu ----------

describe('the session menu (T10.3a)', () => {
  // T10.3b: a wide screen's header also has TV mode and End session; a phone's has neither.
  it.each([
    ['a phone', false, [] as string[]],
    ['a wide screen', true, [tv.open, end.button]],
  ])('on %s it has every option; the page itself has only Go live and the wide header’s own', async (_, wide, inHeader) => {
    const user = userEvent.setup()
    vi.stubGlobal('matchMedia', (query: string) => ({ media: query, matches: wide, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    renderWith(six())
    const inMenu = [tv.open, tv.openWindow, voice.test, board.undo, end.button, paddleStack.restart]
    expect(copy.menu).toBe('Session menu')
    for (const name of inMenu) expect(screen.queryAllByRole('button', { name }), name).toHaveLength(inHeader.includes(name) ? 1 : 0)
    expect(screen.queryByRole('checkbox', { name: voice.label })).toBeNull()
    const menu = await openMenu(user)
    for (const name of [...inMenu, copy.live.off]) expect(menu.getByRole('button', { name }), name).toBeInTheDocument()
    expect(menu.getByRole('checkbox', { name: voice.label })).toBeInTheDocument()
    expect(menu.getByText(voice.hint)).toBeInTheDocument()
    expect(menu.getByRole('button', { name: board.undo }), 'nothing to undo yet').toBeDisabled()
  })

  it.each([
    ['Go live, with no live stack', false],
    ['Live link, once there is one', true],
  ])('the live item: %s; it closes the menu and opens the Live link dialog', async (_, hasKey) => {
    const user = userEvent.setup()
    if (hasKey) saveLiveKey({ code: 'KEPT', secret: 'KEPTSECRET', version: 3 })
    renderWith(six())
    const menu = await openMenu(user)
    const [shown, other] = hasKey ? [copy.live.title, copy.live.off] : [copy.live.off, copy.live.title]
    expect(menu.queryByRole('button', { name: other })).toBeNull()
    await user.click(menu.getByRole('button', { name: shown }))
    expect(queryMenu()).toBeNull()
    expect(queryLive()).toBeInTheDocument()
  })

  it('TV mode closes the menu: it isn’t there when TV mode ends', async () => {
    const user = userEvent.setup()
    renderWith(six())
    await user.click((await openMenu(user)).getByRole('button', { name: tv.open }))
    expect(screen.getByText(tv.footer)).toBeInTheDocument()
    await user.click(button(tv.exit))
    expect(button(copy.menu)).toBeInTheDocument()
    expect(queryMenu()).toBeNull()
  })

  it('call-outs: the switch is kept, the test speaks, and the menu stays open for both', async () => {
    const user = userEvent.setup()
    renderWith(six())
    const menu = await openMenu(user)
    await user.click(menu.getByRole('checkbox', { name: voice.label }))
    expect(loadVoicePref()).toBe(true)
    await user.click(menu.getByRole('button', { name: voice.test }))
    expect(announce).toHaveBeenCalledExactlyOnceWith(callOutText(voice.sample.court, voice.sample.a, voice.sample.b))
    expect(queryMenu()).toBeInTheDocument()
    expect(menu.getByRole('checkbox', { name: voice.label })).toBeChecked()
  })

  it('a browser that can’t speak: the switch and the test are off, and the menu says why', async () => {
    const user = userEvent.setup()
    vi.mocked(canSpeak).mockReturnValue(false)
    renderWith(six())
    const menu = await openMenu(user)
    expect(menu.getByRole('checkbox', { name: voice.label })).toBeDisabled()
    expect(menu.getByRole('button', { name: voice.test })).toBeDisabled()
    expect(menu.getByText(voice.unsupported)).toBeInTheDocument()
  })

  it('End session asks first: No keeps playing, Yes ends it', async () => {
    const user = userEvent.setup()
    const s = six()
    renderWith(s)
    await user.click((await openMenu(user)).getByRole('button', { name: end.button }))
    expect(queryMenu()).toBeNull()
    expect(screen.getByRole('alertdialog')).toHaveTextContent(end.confirm)
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: end.no }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(loadStack()).toMatchObject({ session: s, ended: false })
    await user.click((await openMenu(user)).getByRole('button', { name: end.button }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: end.yes }))
    expect(loadStack()!.ended).toBe(true)
    expect(screen.getByRole('heading', { name: ended.title })).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('Start over asks first: only a yes clears the session', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderWith(six())
    await user.click((await openMenu(user)).getByRole('button', { name: paddleStack.restart }))
    expect(confirm).toHaveBeenCalledWith(paddleStack.restartConfirm)
    expect(queryMenu()).toBeNull()
    expect(loadStack()).not.toBeNull()
    confirm.mockReturnValue(true)
    await user.click((await openMenu(user)).getByRole('button', { name: paddleStack.restart }))
    expect(loadStack()).toBeNull()
    expect(button(start.submit)).toBeInTheDocument()
  })

  it('Escape closes it, and the board is as it was', async () => {
    const user = userEvent.setup()
    const s = six()
    renderWith(s)
    await openMenu(user)
    await user.keyboard('{Escape}')
    expect(queryMenu()).toBeNull()
    expect(loadStack()!.session).toEqual(s)
    expect(screen.getByRole('region', { name: standings.title })).toBeInTheDocument()
  })
})
