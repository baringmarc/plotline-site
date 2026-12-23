// T10.3a Focus and the keyboard on the new board (TASKS.md Milestone 10; SPEC §6 rows of 2026-12-23).
// Acceptance: "keyboard and screen reader names, focus into and out of each sheet". As in T9.5's Replace dialog: focus
// goes into a dialog when it opens, Tab stays in it, Escape closes it, and focus goes back to the button that opened it.
// Where that button is gone (a game that ended, an item of a menu that closed), focus stays on the board rather than
// falling back to the page's start.
// Plan names: the dialogs `board.score.title(n)`, `board.courtMenu(n)`, `session.menu`, `session.live.title`, and the
// `alertdialog` with `end.confirm`. The Replace dialog's own focus is in ReplaceDialog.t95 and ReplaceDialog.focus.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts } from './engine'
import { StackPage } from './StackPage'
import { loadStack, saveStack } from './storage'

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => true), announce: vi.fn(() => true), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { board, session: copy, end } = paddleStack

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
  // Ana & Cy against Ben & Dee on court 1; Eli, Fay waiting.
  saveStack({ session: fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay'] })), ended: false })
  render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------- helpers ----------

type User = ReturnType<typeof userEvent.setup>

const active = () => document.activeElement as HTMLElement
const button = (name: string) => screen.getByRole('button', { name })
const dialog = (name: string) => screen.getByRole('dialog', { name })
const sideName = () => board.sideWon('Ana & Cy', 1)
/** Opens something from a button on the board, with the keyboard. */
async function open(user: User, name: string) {
  button(name).focus()
  await user.keyboard('{Enter}')
}
async function expectTabStaysIn(user: User, el: HTMLElement) {
  const count = el.querySelectorAll('button, input, select, a[href]').length
  for (let i = 0; i <= count + 1; i++) {
    await user.tab()
    expect(el, `tab ${i + 1}`).toContainElement(active())
  }
  for (let i = 0; i <= count + 1; i++) {
    await user.tab({ shift: true })
    expect(el, `shift+tab ${i + 1}`).toContainElement(active())
  }
}

// ---------- every dialog opened from the board ----------

describe('focus goes into each dialog and back out (T10.3a)', () => {
  it.each<[string, () => string, () => string]>([
    ['the score sheet', sideName, () => board.score.title(1)],
    ['the court menu', () => board.courtOptions(1), () => board.courtMenu(1)],
    ['the session menu', () => copy.menu, () => copy.menu],
    ['the Live link dialog', () => copy.live.off, () => copy.live.title],
  ])('%s', async (_, opener, title) => {
    const user = userEvent.setup()
    await open(user, opener())
    const el = dialog(title())
    expect(el).toHaveAttribute('aria-modal', 'true')
    expect(el).toContainElement(active())
    await expectTabStaysIn(user, el)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(button(opener())).toHaveFocus()
  })

  it('Close on the score sheet puts focus back on the side that was tapped', async () => {
    const user = userEvent.setup()
    await open(user, sideName())
    await user.click(within(dialog(board.score.title(1))).getByRole('button', { name: board.score.close }))
    expect(button(sideName())).toHaveFocus()
  })
})

// ---------- moving about inside a dialog ----------

describe('focus isn’t lost when a dialog changes (T10.3a)', () => {
  it('on the score sheet: 10 or more and back, Other score and back', async () => {
    const user = userEvent.setup()
    await open(user, sideName())
    for (const name of [board.score.more, board.score.fewer, board.score.other, board.score.back]) {
      await user.click(within(dialog(board.score.title(1))).getByRole('button', { name }))
      expect(dialog(board.score.title(1)), name).toContainElement(active())
    }
  })

  it('in the court menu: Replace a player, then the Replace dialog', async () => {
    const user = userEvent.setup()
    await open(user, board.courtOptions(1))
    await user.click(within(dialog(board.courtMenu(1))).getByRole('button', { name: board.replaceOpen }))
    expect(dialog(board.courtMenu(1))).toContainElement(active())
    await user.click(within(dialog(board.courtMenu(1))).getByRole('button', { name: 'Ana' }))
    expect(dialog(board.replaceTitle(['Ana']))).toContainElement(active())
  })

  it('from the session menu to the Live link dialog, and out of it', async () => {
    const user = userEvent.setup()
    await open(user, copy.menu)
    await user.click(within(dialog(copy.menu)).getByRole('button', { name: copy.live.off }))
    expect(dialog(copy.live.title)).toContainElement(active())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(active()).not.toBe(document.body)
  })

  it('End session: focus goes into the question; Escape keeps playing, and focus stays on the board', async () => {
    const user = userEvent.setup()
    await open(user, copy.menu)
    await user.click(within(dialog(copy.menu)).getByRole('button', { name: end.button }))
    expect(screen.getByRole('alertdialog')).toContainElement(active())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(loadStack()!.ended).toBe(false)
    expect(active()).not.toBe(document.body)
  })
})

// ---------- by keyboard ----------

describe('scoring with the keyboard (T10.3a)', () => {
  it('Enter on a side, Enter on the points: saved, and focus isn’t lost', async () => {
    const user = userEvent.setup()
    await open(user, sideName())
    within(dialog(board.score.title(1))).getByRole('button', { name: board.score.points(7) }).focus()
    await user.keyboard('{Enter}')
    expect(loadStack()!.session.games[0]).toMatchObject({ status: 'scored', scoreA: 11, scoreB: 7 })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(active()).not.toBe(document.body)
  })

  it('Enter in an Other score box saves it', async () => {
    const user = userEvent.setup()
    await open(user, sideName())
    const sheet = within(dialog(board.score.title(1)))
    await user.click(sheet.getByRole('button', { name: board.score.other }))
    const [a, b] = sheet.getAllByRole('textbox')
    await user.type(a, '11')
    await user.type(b, '10{Enter}')
    expect(loadStack()!.session.games[0]).toMatchObject({ status: 'scored', scoreA: 11, scoreB: 10 })
  })

  it('No score from the court menu doesn’t lose focus either', async () => {
    const user = userEvent.setup()
    await open(user, board.courtOptions(1))
    await user.click(within(dialog(board.courtMenu(1))).getByRole('button', { name: board.score.none }))
    expect(loadStack()!.session.games[0].status).toBe('skipped')
    expect(active()).not.toBe(document.body)
  })
})
