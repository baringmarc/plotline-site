// T9.5 Replace a player on court: the Replace dialog (TASKS.md Milestone 9; SPEC §4 "Players" *Replace*; SPEC §6 row of
// 2026-12-08). Do: "A small dialog asks who comes in, the next eligible waiting player by default or any waiting player
// picked from a list, and where the replaced player goes, **Front of the line** or **Time out** … Refused with clear
// codes when nobody is waiting". Acceptance: "the device matrix passes with the dialog open on a phone" (e2e, not here).
//
// Plan names: `src/features/stack/ReplaceDialog.tsx`, opened since T10.3a from the court's menu (`board.courtOptions(n)`,
// dialog `board.courtMenu(n)`, `board.replaceOpen`, then the side under `board.replaceWho`): `role="dialog"`, `aria-modal`, accessible name `board.replaceTitle(names)`, focus inside,
// Escape closes it and focus goes back to the opener; a select labelled `board.replaceIn` whose first option is
// `board.replaceNext(names)`, then each candidate side (a solo by name, a pair as "A & B"); the question
// `board.replaceWhere(names)` with `board.replaceFront` and `board.replaceTimeOut`; `board.cancel`; with nobody to bring
// in, `board.replaceNobody` and only Cancel.
// The dialog's props aren't part of the plan, so it is exercised through the board that opens it.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts } from './engine'
import { StackPage } from './StackPage'
import { loadStack, saveStack } from './storage'
import type { Session } from './types'

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { board } = paddleStack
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
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const start = (count: number, locks: [string, string][] = []) =>
  fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, count), locks }))

function renderWith(session: Session) {
  saveStack({ session, ended: false })
  return render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
}

const court = (n: number) => screen.getByRole('region', { name: `${board.court} ${n}` })
const optionsButton = () => within(court(1)).getByRole('button', { name: board.courtOptions(1) })
/** Opens the Replace dialog for a side (a player, or a locked pair as "A & B") through the court's menu. */
async function openReplace(user: ReturnType<typeof userEvent.setup>, side: string) {
  await user.click(optionsButton())
  const menu = () => within(screen.getByRole('dialog', { name: board.courtMenu(1) }))
  await user.click(menu().getByRole('button', { name: board.replaceOpen }))
  await user.click(menu().getByRole('button', { name: side }))
}
const options = (select: HTMLElement) => within(select).getAllByRole('option').map((o) => o.textContent?.trim())

describe('the Replace dialog (T9.5)', () => {
  it('is a modal dialog named "Replace Ana", with focus inside', async () => {
    const user = userEvent.setup()
    // Ana & Cy vs Ben & Dee; Eli, Fay waiting.
    renderWith(start(6))
    await openReplace(user, 'Ana')
    const dialog = screen.getByRole('dialog', { name: board.replaceTitle(['Ana']) })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
  })

  it('asks who comes in: the next in line first, then each waiting solo in line order', async () => {
    const user = userEvent.setup()
    renderWith(start(6))
    await openReplace(user, 'Ana')
    const dialog = screen.getByRole('dialog', { name: board.replaceTitle(['Ana']) })
    const select = within(dialog).getByRole('combobox', { name: board.replaceIn })
    expect(options(select)).toEqual([board.replaceNext(['Eli']), 'Eli', 'Fay'])
    expect((select as HTMLSelectElement).selectedIndex).toBe(0)
  })

  it('for a solo, a waiting pair is not offered', async () => {
    const user = userEvent.setup()
    // Ana & Cy vs Ben & Dee; Eli, then Fay & Gus (locked), then Hal.
    renderWith(start(8, [['Fay', 'Gus']]))
    await openReplace(user, 'Ana')
    const select = within(screen.getByRole('dialog')).getByRole('combobox', { name: board.replaceIn })
    expect(options(select)).toEqual([board.replaceNext(['Eli']), 'Eli', 'Hal'])
  })

  it('for a locked pair: named "Replace Ana & Ben", offering the next two solos by default, the solos and the waiting pair', async () => {
    const user = userEvent.setup()
    // Ana & Ben (locked) vs Cy & Dee; Eli, Fay, then Gus & Hal (locked).
    renderWith(
      start(8, [
        ['Ana', 'Ben'],
        ['Gus', 'Hal'],
      ]),
    )
    await openReplace(user, 'Ana & Ben')
    const dialog = screen.getByRole('dialog', { name: board.replaceTitle(['Ana', 'Ben']) })
    expect(dialog).toHaveAccessibleName('Replace Ana & Ben')
    const select = within(dialog).getByRole('combobox', { name: board.replaceIn })
    expect(options(select)).toEqual([board.replaceNext(['Eli', 'Fay']), 'Eli', 'Fay', 'Gus & Hal'])
    expect(within(dialog).getByText(board.replaceWhere(['Ana', 'Ben']))).toBeInTheDocument()
  })

  it('asks "Where does Ana go?" with Front of the line and Time out, and offers Cancel', async () => {
    const user = userEvent.setup()
    renderWith(start(6))
    await openReplace(user, 'Ana')
    const dialog = screen.getByRole('dialog', { name: board.replaceTitle(['Ana']) })
    expect(within(dialog).getByText(board.replaceWhere(['Ana']))).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: board.replaceFront })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: board.replaceTimeOut })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: board.cancel })).toBeInTheDocument()
  })

  it('Cancel closes it and changes nothing', async () => {
    const user = userEvent.setup()
    const s = start(6)
    renderWith(s)
    await openReplace(user, 'Ana')
    const dialog = screen.getByRole('dialog', { name: board.replaceTitle(['Ana']) })
    await user.click(within(dialog).getByRole('button', { name: board.cancel }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(loadStack()!.session).toEqual(s)
    expect(within(court(1)).getByRole('button', { name: board.sideWon('Ana & Cy', 1) })).toBeInTheDocument()
  })

  it('Escape closes it, changes nothing, and focus goes back to the court’s options button that led to it', async () => {
    const user = userEvent.setup()
    const s = start(6)
    renderWith(s)
    await openReplace(user, 'Cy')
    expect(screen.getByRole('dialog', { name: board.replaceTitle(['Cy']) })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(loadStack()!.session).toEqual(s)
    expect(optionsButton()).toHaveFocus()
  })

  it('with nobody to bring in: "Nobody is waiting to come in." and only Cancel', async () => {
    const user = userEvent.setup()
    // Four players, all on court.
    const s = start(4)
    renderWith(s)
    await openReplace(user, 'Ana')
    const dialog = screen.getByRole('dialog', { name: board.replaceTitle(['Ana']) })
    expect(within(dialog).getByText(board.replaceNobody)).toBeInTheDocument()
    expect(within(dialog).queryByRole('combobox')).toBeNull()
    expect(within(dialog).queryByRole('button', { name: board.replaceFront })).toBeNull()
    expect(within(dialog).queryByRole('button', { name: board.replaceTimeOut })).toBeNull()
    const buttons = within(dialog).getAllByRole('button')
    expect(buttons).toHaveLength(1)
    expect(buttons[0]).toHaveAccessibleName(board.cancel)
    await user.click(buttons[0])
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(loadStack()!.session).toEqual(s)
  })

  it('with only a pair waiting, a solo has nobody to bring in', async () => {
    const user = userEvent.setup()
    // Ana & Cy vs Ben & Dee; only Eli & Fay (locked) waiting.
    renderWith(start(6, [['Eli', 'Fay']]))
    await openReplace(user, 'Ana')
    const dialog = screen.getByRole('dialog', { name: board.replaceTitle(['Ana']) })
    expect(within(dialog).getByText(board.replaceNobody)).toBeInTheDocument()
    expect(within(dialog).queryByRole('combobox')).toBeNull()
  })
})
