// Sharing from the Stack page. T5.5 added "Share standings"; T8.7 (TASKS.md T8.7; SPEC §6 "T8.7 plan gate",
// 2026-11-18) turns it into share cards: "Per player from the standings ("Share card" on a row) and the group from the
// standings and the final standings". The group card replaces the T5.5 standings image behind "Share standings"
// (reverses the 2026-11-13 "every player" row for the shared image; the page's standings still list everyone).
// T8.3: there's no session-name box; the card's heading is the session title.
// T9.1 (SPEC §6 2026-12-07): the group card shows every player again (two columns, then more images past two full
// columns), shared together through `shareOrDownloadMany` ({ blob, fileName } per image; `share.groupFileName` for one
// image); the player card is unchanged (`shareOrDownload`).
// T10.7a: on the group card the top three are a podium (`podium`) and everyone else is in `rows`.
//
// Structure the tests rely on (the plan's names):
// - in the board's standings (the region named `standings.title`) and in the final standings (the region named
//   `ended.title`): a button `share.button`, disabled until a game is scored (skipped games don't count), and no text
//   box; in each standings row the player's name is a button named `share.cardButtonFor(name)` (T10.3b: it was a
//   "Share card" button in a column of its own); since T10.6b the final rows are in the recap's `recap.standings` sheet;
// - "Share standings" opens `ShareCardDialog` for the group card (a dialog named `share.dialogTitle`), a row's button
//   opens it for that player; nothing is shared until the dialog's `share.shareButton`; Close closes it.
// `./shareCards/drawCard` and `./shareImage` are mocked; the dialog and the card data are real.
// T10.7b: the dialog is the card studio, the same from every place ("The organizer's page, the recap and players' Make
// my card all open the same studio; the standings card offers Font, Court and size only"); a player's card is shared
// through `shareOrDownloadMany` too, and Close is the board's `Sheet`'s.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts, recordScore, skipGame, standings as standingsOf } from './engine'
import { groupCardPages, playerCardData } from './shareCards/cardData'
import { drawGroupCard, drawPlayerCard } from './shareCards/drawCard'
import { saveImages, shareOrDownloadMany } from './shareImage'
import { StackPage } from './StackPage'
import { saveStack } from './storage'
import type { Session } from './types'

const mocks = vi.hoisted(() => ({ blob: new Blob(['png'], { type: 'image/png' }) }))

vi.mock('./shareCards/drawCard', () => ({
  drawPlayerCard: vi.fn(() => Promise.resolve(mocks.blob)),
  drawGroupCard: vi.fn(() => Promise.resolve(mocks.blob)),
}))

vi.mock('./shareImage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./shareImage')>()
  return {
    ...actual,
    saveImages: vi.fn(),
    shareOrDownloadMany: vi.fn(() => Promise.resolve('downloaded' as const)),
  }
})

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return {
    ...actual,
    canSpeak: vi.fn(() => false),
    announce: vi.fn(() => false),
    requestWakeLock: vi.fn(() => Promise.resolve(() => {})),
  }
})

const { share, standings, ended } = paddleStack
const SIX = ['Andrew', 'Maria', 'Juan', 'Jose', 'Ana', 'Ben']

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
}

/** A started session saved before the page renders; `scored` games get 11–5 on court 1, `skipped` are skipped. */
function seed(opts: { scored?: number; skipped?: number; ended?: boolean; title?: string } = {}): Session {
  let session = fillCourts(createSession({ format: 'fair', courts: 1, names: SIX, title: opts.title }))
  for (let i = 0; i < (opts.skipped ?? 0); i++) {
    const g = session.games.find((x) => x.status === 'playing')!
    session = fillCourts(skipGame(session, g.id))
  }
  for (let i = 0; i < (opts.scored ?? 0); i++) {
    const g = session.games.find((x) => x.status === 'playing')!
    session = fillCourts(recordScore(session, g.id, 11, 5))
  }
  saveStack({ session, ended: opts.ended ?? false })
  return session
}

const boardStandings = () => screen.getByRole('region', { name: standings.title })
const finalStandings = () => screen.getByRole('region', { name: ended.title })
const shareButton = (scope: HTMLElement) => within(scope).getByRole('button', { name: share.button })
const dialog = () => screen.getByRole('dialog', { name: share.dialogTitle })
/** The studio's tabs: all four for a player, Font and Court for the standings (T10.7b). */
const tabs = () => within(dialog()).getAllByRole('tab').map((t) => t.textContent)
/** Presses Share in the studio, once the card is drawn. */
async function pressShare(user: ReturnType<typeof userEvent.setup>) {
  const button = within(dialog()).getByRole('button', { name: share.shareButton })
  await waitFor(() => expect(button).toBeEnabled())
  await user.click(button)
}

/** The standings row for `name` (its row in the table, not the header): one of its cells reads just the name. */
function rowOf(scope: HTMLElement, name: string): HTMLElement {
  const cells = (r: HTMLElement) => [...within(r).queryAllByRole('rowheader'), ...within(r).queryAllByRole('cell')]
  const rows = within(scope).getAllByRole('row').filter((r) => within(r).queryAllByRole('cell').length > 0)
  const row = rows.find((r) => cells(r).some((c) => c.textContent?.trim() === name))
  expect(row, `standings row for ${name}`).toBeDefined()
  return row!
}
/** The row's one button: the player's name, which opens their card (T10.3b). */
function cardButton(row: HTMLElement, name: string): HTMLElement {
  const button = within(row).getByRole('button', { name: share.cardButtonFor(name) })
  expect(within(row).getAllByRole('button')).toEqual([button])
  expect(button.textContent?.trim()).toBe(name)
  return button
}

class MemoryStorage {
  #items = new Map<string, string>()
  get length() {
    return this.#items.size
  }
  key(i: number) {
    return [...this.#items.keys()][i] ?? null
  }
  getItem(k: string) {
    return this.#items.has(k) ? this.#items.get(k)! : null
  }
  setItem(k: string, v: string) {
    this.#items.set(k, String(v))
  }
  removeItem(k: string) {
    this.#items.delete(k)
  }
  clear() {
    this.#items.clear()
  }
}

beforeEach(() => {
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:http://localhost/card'), configurable: true, writable: true })
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true, writable: true })
  vi.mocked(drawPlayerCard).mockImplementation(() => Promise.resolve(mocks.blob))
  vi.mocked(drawGroupCard).mockImplementation(() => Promise.resolve(mocks.blob))
  vi.mocked(shareOrDownloadMany).mockImplementation(() => Promise.resolve('downloaded'))
})
afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('Share standings on the board (T5.5, T8.7)', () => {
  it('shows the share button in the standings, with no session name box (T8.3)', () => {
    seed({ scored: 1, title: 'Saturday open play' })
    renderPage()
    expect(shareButton(boardStandings())).toBeInTheDocument()
    expect(within(boardStandings()).queryByRole('textbox')).not.toBeInTheDocument()
    expect(share).not.toHaveProperty('nameLabel')
    expect(share).not.toHaveProperty('namePlaceholder')
  })

  it('keeps the button disabled until a game is scored', () => {
    seed()
    renderPage()
    expect(shareButton(boardStandings())).toBeDisabled()
  })

  it('keeps the button disabled when games were only skipped', () => {
    seed({ skipped: 2 })
    renderPage()
    expect(shareButton(boardStandings())).toBeDisabled()
  })

  it('enables the button once a game is scored', () => {
    seed({ scored: 1 })
    renderPage()
    expect(shareButton(boardStandings())).toBeEnabled()
  })

  it('opens the share dialog with the group card instead of sharing straight away (T8.7)', async () => {
    const user = userEvent.setup()
    const session = seed({ scored: 2, title: 'Saturday open play' })
    renderPage()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.click(shareButton(boardStandings()))
    expect(dialog()).toBeInTheDocument()
    await waitFor(() => expect(drawGroupCard).toHaveBeenCalled())
    expect(drawPlayerCard).not.toHaveBeenCalled()
    expect(tabs()).toEqual(['Font', 'Court'])
    expect(within(dialog()).getByRole('radiogroup', { name: share.sizeLabel })).toBeInTheDocument()
    expect(saveImages).not.toHaveBeenCalled()
    expect(shareOrDownloadMany).not.toHaveBeenCalled()
    const [data, opts] = vi.mocked(drawGroupCard).mock.calls[0]
    expect(data).toEqual(groupCardPages(session, { date: new Date(), size: opts.size })[0])
    expect(data.title).toBe('Saturday open play')
  })

  it('shares the group card from the dialog by the group file name', async () => {
    const user = userEvent.setup()
    seed({ scored: 2 })
    renderPage()
    await user.click(shareButton(boardStandings()))
    await waitFor(() => expect(drawGroupCard).toHaveBeenCalled())
    await pressShare(user)
    await waitFor(() => expect(shareOrDownloadMany).toHaveBeenCalledWith([{ blob: mocks.blob, fileName: share.groupFileName }]))
    expect(saveImages).not.toHaveBeenCalled()
  })

  it('uses the default heading on the group card when the session has no title', async () => {
    const user = userEvent.setup()
    seed({ scored: 1 })
    renderPage()
    await user.click(shareButton(boardStandings()))
    await waitFor(() => expect(drawGroupCard).toHaveBeenCalled())
    expect(vi.mocked(drawGroupCard).mock.calls[0][0].title).toBe(share.defaultTitle)
  })

  it('closes the dialog with Close', async () => {
    const user = userEvent.setup()
    seed({ scored: 1 })
    renderPage()
    await user.click(shareButton(boardStandings()))
    await user.click(within(dialog()).getByRole('button', { name: paddleStack.board.score.close }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(saveImages).not.toHaveBeenCalled()
    expect(shareOrDownloadMany).not.toHaveBeenCalled()
  })

  it('puts all 24 players of a 24-player session on the group card, with no "+N more" (T9.1)', async () => {
    const user = userEvent.setup()
    const names = Array.from({ length: 24 }, (_, i) => `Player ${i + 1}`)
    let session = fillCourts(createSession({ format: 'fair', courts: 2, names }))
    for (const g of session.games.filter((x) => x.status === 'playing')) session = recordScore(session, g.id, 11, 6)
    session = fillCourts(session)
    saveStack({ session, ended: false })
    renderPage()
    await user.click(shareButton(boardStandings()))
    await waitFor(() => expect(drawGroupCard).toHaveBeenCalled())
    const [data, opts] = vi.mocked(drawGroupCard).mock.calls.at(-1)!
    // T10.7a: the first three are the podium, everyone else is in the rows; all 24 once, in standings order.
    expect(data.podium).toHaveLength(3)
    expect(data.rows).toHaveLength(21)
    expect([...data.podium, ...data.rows].map((r) => r.name)).toEqual(standingsOf(session).map((r) => r.name))
    expect(data).toMatchObject({ columns: 2, page: 1, pages: 1 })
    expect(data).not.toHaveProperty('more')
    expect(data).toEqual(groupCardPages(session, { date: new Date(), size: opts.size })[0])
  })

  it('still lists every player in the page’s standings', () => {
    const session = seed({ scored: 2 })
    renderPage()
    for (const r of standingsOf(session)) expect(rowOf(boardStandings(), r.name)).toBeInTheDocument()
  })
})

describe('a player’s card from their name in the standings (T8.7, T10.3b)', () => {
  it('every standings row’s name is the button for that player’s card, with no "Share card" column', () => {
    const session = seed({ scored: 2 })
    renderPage()
    for (const r of standingsOf(session)) expect(cardButton(rowOf(boardStandings(), r.name), r.name), r.name).toBeInTheDocument()
    expect(within(boardStandings()).queryByRole('columnheader', { name: /share/i })).toBeNull()
  })

  it('gives each row’s button a name that says whose card it is', () => {
    seed({ scored: 2 })
    renderPage()
    const maria = cardButton(rowOf(boardStandings(), 'Maria'), 'Maria')
    const juan = cardButton(rowOf(boardStandings(), 'Juan'), 'Juan')
    expect(maria).toHaveAccessibleName(expect.stringContaining('Maria'))
    expect(juan).toHaveAccessibleName(expect.stringContaining('Juan'))
  })

  it('opens the dialog with that player’s card', async () => {
    const user = userEvent.setup()
    const session = seed({ scored: 2, title: 'Friday night' })
    renderPage()
    await user.click(cardButton(rowOf(boardStandings(), 'Maria'), 'Maria'))
    expect(dialog()).toBeInTheDocument()
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    expect(drawGroupCard).not.toHaveBeenCalled()
    const [data] = vi.mocked(drawPlayerCard).mock.calls[0]
    const id = session.players.find((p) => p.name === 'Maria')!.id
    expect(data).toEqual(playerCardData(session, id, { date: new Date() }))
    expect(data.name).toBe('Maria')
    expect(data.title).toBe('Friday night')
    expect(tabs()).toEqual(['Font', 'Court', 'Layout', 'Show'])
    expect(shareOrDownloadMany).not.toHaveBeenCalled()
    expect(saveImages).not.toHaveBeenCalled()
  })

  it('Escape closes the studio and goes back to the name that opened it (T10.7b)', async () => {
    const user = userEvent.setup()
    seed({ scored: 2 })
    renderPage()
    const name = cardButton(rowOf(boardStandings(), 'Maria'), 'Maria')
    await user.click(name)
    expect(dialog()).toContainElement(document.activeElement as HTMLElement)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(name).toHaveFocus()
  })

  it('shares that player’s card by the player’s file name', async () => {
    const user = userEvent.setup()
    seed({ scored: 2 })
    renderPage()
    await user.click(cardButton(rowOf(boardStandings(), 'Juan'), 'Juan'))
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    await pressShare(user)
    await waitFor(() => expect(shareOrDownloadMany).toHaveBeenCalledWith([{ blob: mocks.blob, fileName: share.playerFileName('Juan') }]))
  })

  it('makes a card for a player with no scored games yet', async () => {
    const user = userEvent.setup()
    const session = seed({ scored: 1 }) // 4 played, Ana and Ben waited
    renderPage()
    const waited = standingsOf(session).find((r) => r.games === 0)!
    await user.click(cardButton(rowOf(boardStandings(), waited.name), waited.name))
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    const [data] = vi.mocked(drawPlayerCard).mock.calls[0]
    expect(data.name).toBe(waited.name)
    expect(data.games).toBe(0)
    expect(data.winRate).toBeNull()
  })

  it('makes no network request when making and sharing a card', async () => {
    const user = userEvent.setup()
    const fetchSpy = vi.fn(() => Promise.reject(new Error('no network in tests')))
    vi.stubGlobal('fetch', fetchSpy)
    seed({ scored: 1 })
    renderPage()
    await user.click(cardButton(rowOf(boardStandings(), 'Andrew'), 'Andrew'))
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    await pressShare(user)
    await waitFor(() => expect(shareOrDownloadMany).toHaveBeenCalledTimes(1))
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

describe('Sharing from the final standings (T5.5, T8.7)', () => {
  it('shows an enabled share button and no name box after the session ends with scores', () => {
    seed({ scored: 2, ended: true })
    renderPage()
    expect(shareButton(finalStandings())).toBeEnabled()
    expect(within(finalStandings()).queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('keeps the button disabled when the session ended with no scores', () => {
    seed({ ended: true })
    renderPage()
    expect(shareButton(finalStandings())).toBeDisabled()
  })

  it('opens the group card for the final standings, with the session title', async () => {
    const user = userEvent.setup()
    const session = seed({ scored: 3, ended: true, title: '  Friday night  ' })
    renderPage()
    await user.click(shareButton(finalStandings()))
    await waitFor(() => expect(drawGroupCard).toHaveBeenCalled())
    const [data, opts] = vi.mocked(drawGroupCard).mock.calls[0]
    expect(data).toEqual(groupCardPages(session, { date: new Date(), size: opts.size })[0])
    expect(data.title).toBe('Friday night')
    await pressShare(user)
    await waitFor(() => expect(shareOrDownloadMany).toHaveBeenCalledWith([{ blob: mocks.blob, fileName: share.groupFileName }]))
  })

  it('each final standings row’s name is a button that opens that player’s card (in the recap’s sheet since T10.6b)', async () => {
    const user = userEvent.setup()
    const session = seed({ scored: 3, ended: true })
    renderPage()
    await user.click(within(finalStandings()).getByRole('button', { name: paddleStack.recap.standings }))
    const sheet = screen.getByRole('dialog', { name: paddleStack.recap.standings })
    for (const r of standingsOf(session)) expect(cardButton(rowOf(sheet, r.name), r.name), r.name).toBeInTheDocument()
    await user.click(cardButton(rowOf(sheet, 'Jose'), 'Jose'))
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    expect(vi.mocked(drawPlayerCard).mock.calls[0][0].name).toBe('Jose')
    expect(tabs(), 'the same studio from the recap').toEqual(['Font', 'Court', 'Layout', 'Show'])
  })
})
