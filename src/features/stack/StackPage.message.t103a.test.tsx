// T10.3a The message after a result, with Undo (TASKS.md Milestone 10; SPEC §6 rows of 2026-12-23).
// Do: "After either, a message with Undo". Acceptance: "tests cover … undo from the message".
// Plan: "after a score, a winner or a no score, a `status` with `board.score.won(team, high, low)` 'Andrew & Juan won
// 11–7', `board.teamWon(team)` or `board.score.noneDone(n)` 'No score kept, court 1', and an Undo button. It goes after
// 10 s, or at the next change; undone, it says `board.undone` 'Undone'."
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts, timeOut } from './engine'
import { StackPage } from './StackPage'
import { STACK_STORAGE_KEY, loadStack, saveStack } from './storage'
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
  vi.useFakeTimers()
  // Just before midnight in Manila (UTC+8), so the message can outlive the day.
  vi.setSystemTime(Date.parse('2026-12-23T23:59:55+08:00'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------- helpers ----------

/** Fair rotation, 1 court, 6 players: Ana & Cy against Ben & Dee on court 1; Eli, Fay waiting. */
const six = () => fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 6) }))

function renderWith(session: Session) {
  saveStack({ session, ended: false })
  return render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
}
const saved = () => loadStack()!.session
const court = (n: number) => screen.getByRole('region', { name: `${board.court} ${n}` })
const click = (el: HTMLElement) => fireEvent.click(el)
const button = (name: string) => screen.getByRole('button', { name })

/** Taps a team's side on court `n`, then the loser's points. */
function score(n: number, team: string, loser: number) {
  click(within(court(n)).getByRole('button', { name: board.sideWon(team, n) }))
  click(within(screen.getByRole('dialog', { name: board.score.title(n) })).getByRole('button', { name: board.score.points(loser) }))
}
function noScore(n: number) {
  click(within(court(n)).getByRole('button', { name: board.courtOptions(n) }))
  click(within(screen.getByRole('dialog', { name: board.courtMenu(n) })).getByRole('button', { name: board.score.none }))
}
/** The status messages on screen that say something. */
const messages = () => screen.queryAllByRole('status').filter((el) => el.textContent?.trim())
const says = (text: string) => messages().some((el) => el.textContent!.includes(text))
const undoButton = () => screen.queryByRole('button', { name: board.undo })
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))

// ---------- what it says ----------

describe('the message after a result (T10.3a)', () => {
  it('its copy is in paddleStack.board, as the plan names it', () => {
    expect(board.score.won('Andrew & Juan', 11, 7)).toBe('Andrew & Juan won 11–7')
    expect(board.teamWon('Andrew & Juan')).toBe('Andrew & Juan won')
    expect(board.score.noneDone(1)).toBe('No score kept, court 1')
    expect(board.undone).toBe('Undone')
  })

  it('a score: "Ana & Cy won 11–7", with Undo', () => {
    renderWith(six())
    expect(messages()).toHaveLength(0)
    expect(undoButton()).toBeNull()
    score(1, 'Ana & Cy', 7)
    expect(says(board.score.won('Ana & Cy', 11, 7))).toBe(true)
    expect(undoButton()).toBeEnabled()
  })

  it('names the winner and puts their points first when team B won', () => {
    renderWith(six())
    score(1, 'Ben & Dee', 4)
    expect(says(board.score.won('Ben & Dee', 11, 4))).toBe(true)
  })

  it('a typed score says the winner of what was typed', () => {
    renderWith(six())
    click(within(court(1)).getByRole('button', { name: board.sideWon('Ana & Cy', 1) }))
    const sheet = within(screen.getByRole('dialog', { name: board.score.title(1) }))
    click(sheet.getByRole('button', { name: board.score.other }))
    const [a, b] = sheet.getAllByRole('textbox')
    fireEvent.change(a, { target: { value: '10' } })
    fireEvent.change(b, { target: { value: '11' } })
    click(sheet.getByRole('button', { name: board.saveScore }))
    expect(says(board.score.won('Ben & Dee', 11, 10))).toBe(true)
  })

  it('Winner only: "Ana & Cy won", with no points', () => {
    renderWith(fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 6), scoring: 'winner' })))
    click(within(court(1)).getByRole('button', { name: board.sideWon('Ana & Cy', 1) }))
    expect(says(board.teamWon('Ana & Cy'))).toBe(true)
    expect(messages()[0].textContent).not.toMatch(/\d/)
    expect(undoButton()).toBeEnabled()
  })

  it('no score: "No score kept, court 2", for the court it was on', () => {
    renderWith(fillCourts(createSession({ format: 'fair', courts: 2, names: NAMES })))
    noScore(2)
    expect(says(board.score.noneDone(2))).toBe(true)
    expect(undoButton()).toBeEnabled()
  })
})

// ---------- undo ----------

describe('Undo in the message (T10.3a)', () => {
  it.each<[string, () => void]>([
    ['a score', () => score(1, 'Ana & Cy', 7)],
    ['no score', () => noScore(1)],
  ])('%s: puts the game back exactly as it was, and says "Undone"', (_, result) => {
    const s = six()
    renderWith(s)
    result()
    expect(saved()).not.toEqual(s)
    click(button(board.undo))
    expect(saved()).toEqual(s)
    expect(within(court(1)).getByRole('button', { name: board.sideWon('Ana & Cy', 1) })).toBeInTheDocument()
    expect(says(board.undone)).toBe(true)
    expect(says(board.score.won('Ana & Cy', 11, 7))).toBe(false)
    expect(says(board.score.noneDone(1))).toBe(false)
  })

  it('a winner (Winner only) too', () => {
    const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 6), scoring: 'winner' }))
    renderWith(s)
    click(within(court(1)).getByRole('button', { name: board.sideWon('Ben & Dee', 1) }))
    click(button(board.undo))
    expect(saved()).toEqual(s)
    expect(says(board.undone)).toBe(true)
  })
})

// ---------- when it goes ----------

describe('the message goes after 10 s, or at the next change (T10.3a)', () => {
  it('is there at 9 s and gone after 10', () => {
    renderWith(six())
    score(1, 'Ana & Cy', 7)
    wait(9_000)
    expect(says(board.score.won('Ana & Cy', 11, 7))).toBe(true)
    expect(undoButton()).toBeEnabled()
    wait(1_500)
    expect(says(board.score.won('Ana & Cy', 11, 7))).toBe(false)
    expect(undoButton()).toBeNull()
  })

  it('the next score replaces it, with its own 10 s', () => {
    renderWith(fillCourts(createSession({ format: 'fair', courts: 2, names: NAMES })))
    score(1, 'Ana & Cy', 7)
    wait(8_000)
    score(2, 'Fay & Hal', 5)
    expect(says(board.score.won('Ana & Cy', 11, 7))).toBe(false)
    expect(says(board.score.won('Fay & Hal', 11, 5))).toBe(true)
    // The first message's 10 s are up; the second's aren't.
    wait(4_000)
    expect(says(board.score.won('Fay & Hal', 11, 5))).toBe(true)
    wait(6_500)
    expect(says(board.score.won('Fay & Hal', 11, 5))).toBe(false)
  })

  it('another change on the board takes it away, so its Undo can’t undo something else', () => {
    renderWith(six())
    score(1, 'Ana & Cy', 7)
    // A change with no message of its own (Take a break has one since T10.3b; the next test).
    click(button(board.addCourt))
    expect(saved().courts).toBe(2)
    expect(says(board.score.won('Ana & Cy', 11, 7))).toBe(false)
    expect(undoButton()).toBeNull()
  })

  it('a break replaces it with its own message, whose Undo takes back the break and not the score (T10.3b)', () => {
    renderWith(six())
    score(1, 'Ana & Cy', 7)
    const scored = saved()
    // Eli & Ana went on against Fay & Ben, so Cy is first in line.
    click(button(board.playerOptions(['Cy'])))
    click(within(screen.getByRole('dialog', { name: 'Cy' })).getByRole('button', { name: board.takeBreak }))
    expect(saved().players.find((p) => p.name === 'Cy')!.status).toBe('out')
    expect(says(board.score.won('Ana & Cy', 11, 7))).toBe(false)
    expect(says(board.breakDone(['Cy']))).toBe(true)
    click(button(board.undo))
    expect(saved()).toEqual(scored)
  })

  it('a change from the other window takes it away too', () => {
    renderWith(six())
    score(1, 'Ana & Cy', 7)
    const s = saved()
    saveStack({ session: timeOut(s, s.line[0]), ended: false })
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STACK_STORAGE_KEY, newValue: localStorage.getItem(STACK_STORAGE_KEY) }))
    })
    expect(says(board.score.won('Ana & Cy', 11, 7))).toBe(false)
    expect(undoButton()).toBeNull()
  })
})
