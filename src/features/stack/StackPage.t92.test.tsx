// T9.2 The winner needs at least 11 (TASKS.md Milestone 9; SPEC §4 "Results"): typing a score. Since T10.3a the two
// boxes are in the score sheet (dialog `board.score.title(n)`, opened by a side on the court) after Other score.
// Names from the approved plan: on Save score with a winning score under 11 the sheet shows
// `paddleStack.board.lowScore` the same way it shows `board.tie` / `board.badScore`, records nothing, and stays
// open with the typed values. Accessible structure as in StackPage.test.tsx: each court a region "Court N", the
// score inputs named "Score for <team names>" (team A first), buttons `board.score.other` / `board.saveScore`.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { StackPage } from './StackPage'
import { loadStack } from './storage'

const { start, board } = paddleStack
const SIX = '1. Andrew\n2. Maria\n3. Juan\n4. Jose\n5. Ana\n6. Ben'

type User = ReturnType<typeof userEvent.setup>

function renderPage() {
  return render(
    <MemoryRouter>
      <StackPage />
    </MemoryRouter>,
  )
}

const re = (s: string) => new RegExp(`^${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
const formatLabel = (id: string) => paddleStack.formats.find((f) => f.id === id)!.label

/** The Courts stepper (T10.4). */
async function chooseCourts(user: User, n: number) {
  const group = within(screen.getByRole('group', { name: start.courtsLabel }))
  const from = Number(group.getByRole('status').textContent)
  for (let i = 0; i < Math.abs(n - from); i++) {
    await user.click(group.getByRole('button', { name: n > from ? start.moreCourts : start.fewerCourts }))
  }
}

async function chooseFormat(user: User, id: string) {
  const radio = screen.queryByRole('radio', { name: re(formatLabel(id)) })
  if (radio) {
    await user.click(radio)
    return
  }
  const select = screen.getByRole('combobox', { name: start.formatLabel })
  await user.selectOptions(select, screen.getByRole('option', { name: re(formatLabel(id)) }))
}

async function startStack(user: User) {
  await chooseCourts(user, 1)
  await chooseFormat(user, 'fair')
  const box = screen.getByRole('textbox', { name: start.namesLabel })
  await user.clear(box)
  await user.click(box)
  await user.paste(SIX)
  await user.click(screen.getByRole('button', { name: start.submitWith(6, 1) }))
}

const court = (n: number) => screen.getByRole('region', { name: `${board.court} ${n}` })
const sheet = (n: number) => screen.getByRole('dialog', { name: board.score.title(n) })
const scoreInputs = (n: number) => within(sheet(n)).getAllByLabelText(re(board.scoreFor)) as HTMLInputElement[]

/** Opens Other score for court n (unless it is open), types a and b, and presses Save score. */
async function enterScore(user: User, n: number, a: number, b: number) {
  if (!screen.queryByRole('dialog', { name: board.score.title(n) })) {
    const sides = within(court(n)).getAllByRole('button', { name: (name) => name.endsWith(board.sideWon('', n)) })
    await user.click(sides[b > a ? 1 : 0])
    await user.click(within(sheet(n)).getByRole('button', { name: board.score.other }))
  }
  const inputs = scoreInputs(n)
  expect(inputs).toHaveLength(2)
  await user.clear(inputs[0])
  await user.type(inputs[0], String(a))
  await user.clear(inputs[1])
  await user.type(inputs[1], String(b))
  await user.click(within(sheet(n)).getByRole('button', { name: board.saveScore }))
}

function expectOnCourt(n: number, names: string[]) {
  const c = court(n)
  for (const name of names) expect(c, `${name} on court ${n}`).toHaveTextContent(name)
}

const scoredGames = () => loadStack()?.session.games.filter((g) => g.status === 'scored') ?? []

// Node 25's own (file-less) `localStorage` global shadows jsdom's in this test environment and has no methods,
// so each test gets a fresh in-memory Storage on both `globalThis` and `window`.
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
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the low-score message (T9.2)', () => {
  it('lives in config as "The winning score must be 11 or more"', () => {
    expect(board.lowScore).toMatch(/^The winning score must be 11 or more\.?$/)
  })
})

describe('Other score refuses a winner under 11 (T9.2)', () => {
  it.each([
    [10, 8],
    [1, 0],
    [9, 7],
    [8, 10],
  ])('refuses %i–%i: shows the message, records nothing and keeps the sheet open with the typed values', async (a, b) => {
    const user = userEvent.setup()
    renderPage()
    await startStack(user)
    await enterScore(user, 1, a, b)

    // The message, shown like the tie and bad-score ones, inside court 1's sheet.
    expect(within(sheet(1)).getByRole('alert')).toHaveTextContent(board.lowScore)
    // The sheet stays open with the typed values.
    expect(within(sheet(1)).getByRole('button', { name: board.saveScore })).toBeInTheDocument()
    const inputs = scoreInputs(1)
    expect(inputs.map((x) => x.value)).toEqual([String(a), String(b)])
    // Nothing recorded: the same four on court, no scored game saved.
    expectOnCourt(1, ['Andrew', 'Maria', 'Juan', 'Jose'])
    expect(scoredGames()).toHaveLength(0)
  })

  it('a tie still shows the tie message, not the low-score one (9–9)', async () => {
    const user = userEvent.setup()
    renderPage()
    await startStack(user)
    await enterScore(user, 1, 9, 9)
    expect(screen.getByText(board.tie)).toBeInTheDocument()
    expect(screen.queryByText(board.lowScore)).not.toBeInTheDocument()
  })

  it('a score above 99 still shows the bad-score message, not the low-score one', async () => {
    const user = userEvent.setup()
    renderPage()
    await startStack(user)
    await enterScore(user, 1, 100, 5)
    expect(screen.getByText(board.badScore)).toBeInTheDocument()
    expect(screen.queryByText(board.lowScore)).not.toBeInTheDocument()
  })

  it('correcting 10–8 to 11–8 saves the score and closes the sheet', async () => {
    const user = userEvent.setup()
    renderPage()
    await startStack(user)
    await enterScore(user, 1, 10, 8)
    expect(screen.getByText(board.lowScore)).toBeInTheDocument()

    await enterScore(user, 1, 11, 8)
    expect(screen.queryByText(board.lowScore)).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const scored = scoredGames()
    expect(scored).toHaveLength(1)
    expect([scored[0].scoreA, scored[0].scoreB]).toEqual([11, 8])
    // Fair rotation: the court refills from the line.
    expectOnCourt(1, ['Ana', 'Ben', 'Andrew', 'Maria'])
  })

  it.each([
    [11, 0],
    [11, 9],
    [15, 13],
    [21, 19],
  ])('accepts %i–%i from Other score', async (a, b) => {
    const user = userEvent.setup()
    renderPage()
    await startStack(user)
    await enterScore(user, 1, a, b)
    expect(screen.queryByText(board.lowScore)).not.toBeInTheDocument()
    const scored = scoredGames()
    expect(scored).toHaveLength(1)
    expect([scored[0].scoreA, scored[0].scoreB]).toEqual([a, b])
  })
})
