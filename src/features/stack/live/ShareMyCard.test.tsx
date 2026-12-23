// Make my card on the player view (TASKS.md T6.5 "Share my card", redone in T10.6a). T6.5: "pick your name, then the
// T8.7 card is made on the phone"; Acceptance: "component tests (pick a name, card made from the snapshot)". T10.6a: the
// name is picked once, so with one picked the card opens at once.
// Plan names: `ShareMyCard` in src/features/stack/live/ShareMyCard.tsx, tested here through `PlayerView`, which gives it
// the session rebuilt with `sessionFromSnapshot`. The button `viewer.myCard.button` is disabled until a game is scored.
// With a name picked it opens the existing `ShareCardDialog` for that player at once; else a sheet named
// `viewer.myCard.pickTitle` with the names (a combobox `viewer.me.pickLabel`: `viewer.me.pickPrompt`, then the players
// still in the stack, by name) and `viewer.myCard.make`, which also keeps the name. Once the stack has ended the recap
// makes the cards instead (T10.6b: `recap.find`, then `recap.card` in the player's sheet), and no name is kept. The dialog
// is mocked here so the assertion is on what it is given.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { createSession, fillCourts, recordScore, removePlayer, skipGame } from '../engine'
import type { Session } from '../types'
import { clearMyName, loadMyName, saveMyName } from './myName'
import { PlayerView } from './PlayerView'
import { buildSnapshot, sessionFromSnapshot } from './snapshot'
import type { ViewerState } from './viewer'

const dialogProps = vi.hoisted(() => ({ calls: [] as { session: unknown; playerId?: string }[] }))

vi.mock('../shareCards/ShareCardDialog', () => ({
  ShareCardDialog: ({ session, playerId, onClose }: { session: unknown; playerId?: string; onClose: () => void }) => {
    dialogProps.calls.push({ session, playerId })
    return (
      <div role="dialog" aria-label="Share a card (mock)" data-player-id={playerId ?? ''}>
        <button type="button" onClick={onClose}>
          Close mock dialog
        </button>
      </div>
    )
  },
}))

const useLiveViewer = vi.fn<(code: string) => ViewerState>()
vi.mock('./useLiveViewer', () => ({ useLiveViewer: (code: string) => useLiveViewer(code) }))

/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const my = () => paddleStack.viewer.myCard
const me = () => paddleStack.viewer.me

const CODE = 'AbC_123-x'
// Joined out of name order on purpose, so "ordered by name" is checked.
const NAMES = ['Maria', 'Ben', 'Andrew', 'Juan', 'Cy', 'Ana']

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

function started(): Session {
  return fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES, title: 'Tuesday Open Play' }))
}

function scored(): Session {
  const s = started()
  return fillCourts(recordScore(s, s.games.find((g) => g.status === 'playing')!.id, 11, 7))
}

/** The session as the player view has it: published as a snapshot, rebuilt from it. */
const fromSnapshot = (s: Session) => sessionFromSnapshot(buildSnapshot(s))
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id

const tree = () => (
  <MemoryRouter initialEntries={[`/paddle-stack/live/${CODE}`]}>
    <Routes>
      <Route path="paddle-stack/live/:code" element={<PlayerView />} />
    </Routes>
  </MemoryRouter>
)
function open(s: Session, { ended = false, as }: { ended?: boolean; as?: string } = {}) {
  if (as) saveMyName(CODE, idOf(s, as))
  useLiveViewer.mockReturnValue({
    kind: 'ready',
    view: { title: s.title, courts: s.courts, snapshot: buildSnapshot(s), version: 3, ended, expiresAt: '2026-12-24T12:00:00Z', venue: null },
    mode: 'live',
    updatedAt: new Date('2026-12-23T04:30:00Z'),
  })
  return render(tree())
}

const shareBtn = () => screen.getByRole('button', { name: my().button })
const pickSheet = () => screen.queryByRole('dialog', { name: my().pickTitle })
const sheet = () => within(pickSheet()!)
const picker = () => sheet().getByRole('combobox', { name: me().pickLabel })
const optionTexts = () => within(picker()).getAllByRole('option').map((o) => o.textContent?.trim() ?? '')
const mockDialog = () => screen.queryByRole('dialog', { name: 'Share a card (mock)' })
type User = ReturnType<typeof userEvent.setup>
const choose = (user: User, name: string) => user.selectOptions(picker(), within(picker()).getByRole('option', { name }))
const make = (user: User) => user.click(sheet().getByRole('button', { name: my().make }))

beforeEach(() => {
  dialogProps.calls = []
  useLiveViewer.mockReset()
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  clearMyName(CODE)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Make my card: copy (T6.5, T10.6a)', () => {
  it('has the plan’s copy under paddleStack.viewer.myCard, and the names’ under viewer.me', () => {
    expect(my()).toMatchObject({ button: 'Make my card', pickTitle: expect.any(String), make: expect.any(String) })
    expect(me()).toMatchObject({ pickLabel: expect.any(String), pickPrompt: expect.any(String) })
  })
})

describe('Make my card: the button (T6.5)', () => {
  it('shows a "Make my card" button and no sheet or dialog yet', () => {
    open(scored())
    expect(shareBtn()).toBeEnabled()
    expect(pickSheet()).not.toBeInTheDocument()
    expect(mockDialog()).not.toBeInTheDocument()
  })

  it.each([undefined, 'Juan'])('is disabled until a game in the session is scored (name picked: %s)', (as) => {
    open(started(), { as })
    expect(shareBtn()).toBeDisabled()
  })

  it('stays disabled when games were only skipped', () => {
    let s = started()
    s = fillCourts(skipGame(s, s.games.find((g) => g.status === 'playing')!.id))
    open(s)
    expect(shareBtn()).toBeDisabled()
  })
})

describe('Make my card: pick your name (T6.5, T10.6a)', () => {
  it('with no name, opens a sheet with the names after a prompt, and a button to make the card', async () => {
    const user = userEvent.setup()
    open(scored())
    await user.click(shareBtn())
    expect(picker()).toBeInTheDocument()
    expect(optionTexts()[0]).toBe(me().pickPrompt)
    expect(sheet().getByRole('button', { name: my().make })).toBeInTheDocument()
    expect(mockDialog()).not.toBeInTheDocument()
  })

  it('lists every player in the standings, ordered by name', async () => {
    const user = userEvent.setup()
    open(scored())
    await user.click(shareBtn())
    expect(optionTexts().slice(1)).toEqual(['Ana', 'Andrew', 'Ben', 'Cy', 'Juan', 'Maria'])
  })

  it('leaves out removed players', async () => {
    const user = userEvent.setup()
    let s = scored()
    s = removePlayer(s, idOf(s, 'Ben'))
    open(s)
    await user.click(shareBtn())
    expect(optionTexts().slice(1)).toEqual(['Ana', 'Andrew', 'Cy', 'Juan', 'Maria'])
    expect(optionTexts()).not.toContain('Ben')
  })

  it('does not make a card before a name is picked', async () => {
    const user = userEvent.setup()
    open(scored())
    await user.click(shareBtn())
    expect(sheet().getByRole('button', { name: my().make })).toBeDisabled()
    expect(mockDialog()).not.toBeInTheDocument()
    expect(dialogProps.calls).toHaveLength(0)
  })

  it('closing the sheet makes no card and keeps no name', async () => {
    const user = userEvent.setup()
    open(scored())
    await user.click(shareBtn())
    await choose(user, 'Juan')
    await user.keyboard('{Escape}')
    expect(pickSheet()).not.toBeInTheDocument()
    expect(mockDialog()).not.toBeInTheDocument()
    expect(loadMyName(CODE)).toBeNull()
    expect(shareBtn()).toHaveFocus()
  })
})

describe('Make my card: the card is made from the snapshot (T6.5)', () => {
  it('opens ShareCardDialog with the board’s session and the picked player’s id, and keeps the name', async () => {
    const user = userEvent.setup()
    const s = scored()
    const { rerender } = open(s)
    await user.click(shareBtn())
    await choose(user, 'Juan')
    await make(user)
    expect(pickSheet()).not.toBeInTheDocument()
    expect(mockDialog()).toHaveAttribute('data-player-id', idOf(s, 'Juan'))
    const last = dialogProps.calls[dialogProps.calls.length - 1]
    expect(last.session).toEqual(fromSnapshot(s))
    expect(last.playerId).toBe(idOf(s, 'Juan'))
    expect(loadMyName(CODE)).toBe(idOf(s, 'Juan'))
    expect(screen.getByRole('region', { name: me().label })).toHaveTextContent(me().you('Juan'))
    // One session per board: the open card isn't drawn again when the page renders without a new one.
    rerender(tree())
    expect(dialogProps.calls[dialogProps.calls.length - 1].session).toBe(last.session)
  })

  it('makes the card for whichever name is picked last', async () => {
    const user = userEvent.setup()
    const s = scored()
    open(s)
    await user.click(shareBtn())
    await choose(user, 'Maria')
    await choose(user, 'Ana')
    await make(user)
    expect(dialogProps.calls[dialogProps.calls.length - 1].playerId).toBe(idOf(s, 'Ana'))
  })

  it('closing the dialog closes it', async () => {
    const user = userEvent.setup()
    open(scored())
    await user.click(shareBtn())
    await choose(user, 'Cy')
    await make(user)
    await user.click(screen.getByRole('button', { name: 'Close mock dialog' }))
    expect(mockDialog()).not.toBeInTheDocument()
    expect(shareBtn()).toBeInTheDocument()
  })
})

describe('Make my card: with a name, and once ended (T10.6a)', () => {
  it('with a name picked, that player’s card opens at once, and focus comes back to the button', async () => {
    const user = userEvent.setup()
    const s = scored()
    open(s, { as: 'Juan' })
    await user.click(shareBtn())
    expect(pickSheet()).not.toBeInTheDocument()
    expect(mockDialog()).toHaveAttribute('data-player-id', idOf(s, 'Juan'))
    await user.click(screen.getByRole('button', { name: 'Close mock dialog' }))
    expect(mockDialog()).not.toBeInTheDocument()
    expect(shareBtn()).toHaveFocus()
  })

  it('once ended, any player’s card comes from the recap, and no name is kept (T10.6b)', async () => {
    const user = userEvent.setup()
    const s = scored()
    open(s, { ended: true, as: 'Juan' })
    const box = within(screen.getByRole('region', { name: paddleStack.ended.title })).getByRole('searchbox', { name: paddleStack.recap.find })
    for (const name of ['Ana', 'Maria']) {
      await user.clear(box)
      await user.type(box, `${name}{Enter}`)
      expect(mockDialog()).not.toBeInTheDocument()
      await user.click(within(screen.getByRole('dialog', { name })).getByRole('button', { name: paddleStack.recap.card }))
      expect(mockDialog()).toHaveAttribute('data-player-id', idOf(s, name))
      expect(dialogProps.calls[dialogProps.calls.length - 1].session).toEqual(fromSnapshot(s))
      await user.click(screen.getByRole('button', { name: 'Close mock dialog' }))
      expect(loadMyName(CODE)).toBeNull()
      // Back to the recap, whether or not the player's sheet is still open.
      if (screen.queryByRole('dialog', { name })) await user.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).toBeNull()
    }
  })
})
