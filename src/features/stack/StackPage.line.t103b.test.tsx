// T10.3b The line and its menus on the organizer's board (TASKS.md Milestone 10; SPEC §4 "Paddle Stack rules").
// Do: "The line is grouped by game, with each player's games played; tapping a player opens Pair with someone or Unlock,
// Take a break and Leaves for the day (undo instead of a confirm). The line also holds … Fixed match and waiting matches
// (T9.6), players on a break with Back in line". Acceptance: "every action above from the new menus, a match and a pair
// in the line, a player on a break, the round formats' line, an empty line, … 40 players".
//
// Plan names (copy under `paddleStack.board`): region `upNext`; with a known next game its entries stand under the h3
// `nextGame` and the rest under the h3 `afterThat`, otherwise one list with no h3. Each entry is a listitem: its place
// (a pair or a match is one place), a paddle with the initial, the names, `games(n)`, and one button
// `playerOptions(names)` or, on a match, `matchOptions(a, b)`. `names` is a list, as in `replaceTitle(names)`.
// The menus: a dialog named by the side, with `lineStatus(games, place)`; a match's is named `matchEntry(a, b)`.
// Also in StackPage.t89 (pairing, Unlock, which formats offer it), .t96 (a match's menu) and .t102 (undo of each).
// There is no `matchMedia` here, so the board shows everything at once; the phone's tabs are in StackPage.tabs.t103b.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { addMatch, addPlayers, createSession, fillCourts, lockPair, recordScore, skipGame, timeOut } from './engine'
import { StackPage } from './StackPage'
import { loadStack, saveStack } from './storage'
import type { Format, Session, Team } from './types'

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { board } = paddleStack
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu']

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

// ---------- helpers ----------

type User = ReturnType<typeof userEvent.setup>
type Start = Partial<Parameters<typeof createSession>[0]>

const start = (format: Format, count: number, more: Start = {}) =>
  fillCourts(createSession({ format, courts: 1, names: NAMES.slice(0, count), ...more }))

function renderWith(session: Session) {
  saveStack({ session, ended: false })
  return render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
}

const saved = () => loadStack()!.session
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const team = (s: Session, ...names: string[]) => names.map((n) => idOf(s, n)) as Team
const statusOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.status
/** Ends the game on court 1 (11–7 to team A, or no score) and refills it. */
function endGame(s: Session, how: 'score' | 'none'): Session {
  const g = s.games.find((x) => x.status === 'playing')!
  return fillCourts(how === 'score' ? recordScore(s, g.id, 11, 7) : skipGame(s, g.id))
}

const upNext = () => screen.getByRole('region', { name: board.upNext })
const button = (name: string) => screen.getByRole('button', { name })
const PREFIX = 'Options for '
/** A line entry as "place name", the name read from its one button. */
function readEntry(li: Element): string {
  const buttons = li.querySelectorAll('button')
  expect(buttons, `one button on ${li.textContent}`).toHaveLength(1)
  const label = buttons[0].getAttribute('aria-label') ?? buttons[0].textContent ?? ''
  expect(label.startsWith(PREFIX), label).toBe(true)
  return `${li.textContent!.match(/\d+/)?.[0]} ${label.slice(PREFIX.length)}`
}
/** The line as shown: each h3 (null for none) with the entries under it. */
function groups(): [heading: string | null, ...entries: string[]][] {
  const out: [string | null, ...string[]][] = []
  for (const el of upNext().querySelectorAll('h3, li')) {
    if (el.tagName === 'H3') out.push([el.textContent!.trim()])
    else {
      if (out.length === 0) out.push([null])
      out[out.length - 1].push(readEntry(el))
    }
  }
  return out
}
/** The entry whose button is this side's Options. */
const entryOf = (...names: string[]) => button(board.playerOptions(names)).closest('li')!

async function openOptions(user: User, ...names: string[]) {
  await user.click(button(board.playerOptions(names)))
  return within(screen.getByRole('dialog', { name: names.join(' & ') }))
}
const says = (text: string) => screen.queryAllByRole('status').some((el) => el.textContent?.includes(text))

// ---------- copy ----------

describe('the line’s copy (T10.3b)', () => {
  it('is in paddleStack.board, as the plan names it', () => {
    expect(board.nextGame).toBe('Next game')
    expect(board.afterThat).toBe('After that')
    expect(board.games(6)).toBe('6 games')
    expect(board.games(1)).toBe('1 game')
    expect(board.games(0)).toBe('0 games')
    expect(board.playerOptions(['Faye'])).toBe('Options for Faye')
    expect(board.playerOptions(['Faye', 'Gab'])).toBe('Options for Faye & Gab')
    expect(board.matchOptions('Ana & Ben', 'Cy & Dee')).toBe('Options for Ana & Ben vs Cy & Dee')
    expect(board.lineStatus(6, 3)).toBe('6 games played, 3 in line')
    expect(board.lineStatus(1, 1)).toBe('1 game played, 1 in line')
    expect(board.pair).toBe('Pair with someone')
    expect(board.pairWho).toBe('Who with?')
    expect(board.unlock).toBe('Unlock')
    expect(board.takeBreak).toBe('Take a break')
    expect(board.leaves).toBe('Leaves for the day')
    expect(board.breakDone(['Hana'])).toBe('Hana is on a break')
    expect(board.breakDone(['Faye', 'Gab'])).toBe('Faye & Gab are on a break')
    expect(board.leftDone(['Hana'])).toBe('Hana left')
    expect(board.leftDone(['Faye', 'Gab'])).toBe('Faye & Gab left')
    expect(board.onBreak).toBe('On a break')
    expect(board.backInLine).toBe('Back in line')
  })
})

// ---------- grouped by game ----------

describe('the line is grouped by game (T10.3b)', () => {
  it('with a known next game: its players under "Next game", the rest under "After that", each with their place', () => {
    renderWith(start('fair', 12))
    expect(groups()).toEqual([
      [board.nextGame, '1 Eli', '2 Fay', '3 Gus', '4 Hal'],
      [board.afterThat, '5 Ida', '6 Jo', '7 Kit', '8 Lu'],
    ])
    expect(within(upNext()).getAllByRole('heading', { level: 3 })).toHaveLength(2)
  })

  it('singles: the next two, then the rest', () => {
    renderWith(start('fair', 5, { play: 'singles' }))
    expect(groups()).toEqual([
      [board.nextGame, '1 Cy', '2 Dee'],
      [board.afterThat, '3 Eli'],
    ])
  })

  it('everyone waiting is in the next game: only that group', () => {
    renderWith(start('fair', 8))
    expect(groups()).toEqual([[board.nextGame, '1 Eli', '2 Fay', '3 Gus', '4 Hal']])
  })

  it('a pair is one entry and one place; one that doesn’t fit the next game keeps its place under "After that"', () => {
    // Eli, Fay and Gus leave one spot, so Hal & Ida wait and Jo goes on.
    renderWith(start('fair', 12, { locks: [['Hal', 'Ida']] }))
    expect(groups()).toEqual([
      [board.nextGame, '1 Eli', '2 Fay', '3 Gus', '5 Jo'],
      [board.afterThat, '4 Hal & Ida', '6 Kit', '7 Lu'],
    ])
    expect(entryOf('Hal', 'Ida')).toHaveTextContent('Hal & Ida')
  })

  it('a waiting match is one entry and one place, next game or not', () => {
    const s = start('fair', 12)
    const { unmount } = renderWith(addMatch(s, team(s, 'Eli', 'Hal'), team(s, 'Fay', 'Gus')))
    expect(groups()).toEqual([
      [board.nextGame, '1 Eli & Hal vs Fay & Gus'],
      [board.afterThat, '2 Ida', '3 Jo', '4 Kit', '5 Lu'],
    ])
    unmount()
    // At Jo's place it doesn't fit after Gus and Hal, so Kit and Lu go on with them.
    renderWith(addMatch(s, team(s, 'Eli', 'Fay'), team(s, 'Ida', 'Jo')))
    expect(groups()).toEqual([
      [board.nextGame, '1 Gus', '2 Hal', '4 Kit', '5 Lu'],
      [board.afterThat, '3 Eli & Fay vs Ida & Jo'],
    ])
    expect(button(board.matchOptions('Eli & Fay', 'Ida & Jo')).closest('li')).toHaveTextContent(board.matchEntry('Eli & Fay', 'Ida & Jo'))
  })

  it('Round Robin: the next game comes from the schedule, not the front, and the places still say who waited longest', () => {
    renderWith(start('round-robin', 9))
    // The schedule's next game is Dee & Gus against Eli & Fay; Ana, first in line, waits on.
    expect(groups()).toEqual([
      [board.nextGame, '2 Dee', '3 Eli', '4 Fay', '5 Gus'],
      [board.afterThat, '1 Ana'],
    ])
  })

  it('too few waiting for a game: one list, with no headings', () => {
    renderWith(start('fair', 7))
    expect(groups()).toEqual([[null, '1 Eli', '2 Fay', '3 Gus']])
  })

  it.each(['americano', 'mexicano'] as const)('%s: grouped like the others, now that a court refills at once (T10.6c)', (format) => {
    renderWith(start(format, 12))
    expect(groups()).toEqual([
      [board.nextGame, '1 Eli', '2 Fay', '3 Gus', '4 Hal'],
      [board.afterThat, '5 Ida', '6 Jo', '7 Kit', '8 Lu'],
    ])
  })

  it.each(['americano', 'mexicano'] as const)('%s: the next game goes by turns, so a late arrival can be in it from the back of the line (T10.6c)', (format) => {
    // Ana to Dee have played once; Eli to Hal are on; two late arrivals haven't played.
    const s = addPlayers(endGame(start(format, 8), 'score'), ['Ida', 'Jo'])
    const [first, second, third, fourth] = s.line.map((id) => s.players.find((p) => p.id === id)!.name)
    renderWith(s)
    expect(groups()).toEqual([
      [board.nextGame, `1 ${first}`, `2 ${second}`, '5 Ida', '6 Jo'],
      [board.afterThat, `3 ${third}`, `4 ${fourth}`],
    ])
  })

  it('Winners stay, whose next game isn’t settled: one list in line order, with no headings', () => {
    const s = start('winners-split', 12)
    renderWith(s)
    const line = s.line.map((id) => s.players.find((p) => p.id === id)!.name)
    expect(line).toHaveLength(8)
    expect(groups()).toEqual([[null, ...line.map((name, i) => `${i + 1} ${name}`)]])
    expect(within(upNext()).queryAllByRole('heading', { level: 3 })).toHaveLength(0)
  })

  it('an empty line: "Nobody is waiting.", with no entries and no headings; players can still be added', () => {
    renderWith(start('fair', 4))
    expect(within(upNext()).getByText(board.lineEmpty)).toBeInTheDocument()
    expect(groups()).toEqual([])
    expect(within(upNext()).getByRole('textbox', { name: board.addLabel })).toBeInTheDocument()
  })

  it('40 players: all 24 waiting are listed, each once, with their place and Options', () => {
    const names = Array.from({ length: 40 }, (_, i) => `Player ${i + 1}`)
    renderWith(fillCourts(createSession({ format: 'fair', courts: 4, names })))
    const [next, rest, ...more] = groups()
    expect(more).toEqual([])
    expect([next[0], rest[0]]).toEqual([board.nextGame, board.afterThat])
    expect(next).toHaveLength(1 + 4)
    expect([...next.slice(1), ...rest.slice(1)]).toEqual(Array.from({ length: 24 }, (_, i) => `${i + 1} Player ${i + 17}`))
  })
})

// ---------- what an entry shows ----------

describe('an entry in the line (T10.3b)', () => {
  it('shows a paddle with the initial, the name and the games played', () => {
    renderWith(start('fair', 12))
    const entry = within(entryOf('Hal'))
    expect(entry.getByText('H').closest('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(entry.getByText('Hal')).toBeInTheDocument()
    expect(entry.getByText(board.games(0))).toBeInTheDocument()
  })

  it('counts every game played, one with no score too', () => {
    // Ana–Ben scored, Cy–Dee no score, Eli–Ana scored: Dee, Eli and Ana wait.
    let s = start('fair', 5, { play: 'singles' })
    s = endGame(endGame(endGame(s, 'score'), 'none'), 'score')
    renderWith(s)
    expect(groups().flatMap(([, ...entries]) => entries)).toEqual(['1 Dee', '2 Eli', '3 Ana'])
    expect(within(entryOf('Dee')).getByText(board.games(1))).toBeInTheDocument()
    expect(within(entryOf('Eli')).getByText(board.games(1))).toBeInTheDocument()
    expect(within(entryOf('Ana')).getByText(board.games(2))).toBeInTheDocument()
  })

  it('a pair: one count when it’s the same for both, both partners’ own when it isn’t', () => {
    // Cy and Dee played the first game; Gus came late.
    const s = addPlayers(endGame(start('fair', 6), 'score'), ['Gus'])
    const { unmount } = renderWith(lockPair(s, idOf(s, 'Cy'), idOf(s, 'Dee')))
    expect(within(entryOf('Cy', 'Dee')).getByText(board.games(1))).toBeInTheDocument()
    unmount()
    renderWith(lockPair(s, idOf(s, 'Dee'), idOf(s, 'Gus')))
    expect(within(entryOf('Dee', 'Gus')).getByText('1 and 0 games')).toBeInTheDocument()
  })

  it('has no controls but Options: no Time out, Remove, Unlock, Cancel match or Pair with… on the page', () => {
    let s = start('fair', 12, { locks: [['Kit', 'Lu']] })
    s = addMatch(s, team(s, 'Eli', 'Hal'), team(s, 'Fay', 'Gus'))
    renderWith(s)
    expect(groups().flatMap(([, ...entries]) => entries)).toHaveLength(4)
    expect(screen.queryAllByRole('button', { name: /^(Time out|Remove|Unlock|Cancel)/ })).toHaveLength(0)
    expect(within(upNext()).queryAllByRole('combobox')).toHaveLength(0)
  })
})

// ---------- a player's menu ----------

describe('a waiting player’s menu (T10.3b)', () => {
  it('is named by the player, says their games and place, and has the items for a solo', async () => {
    const user = userEvent.setup()
    renderWith(start('fair', 12))
    const menu = await openOptions(user, 'Hal')
    expect(menu.getByText(board.lineStatus(0, 4))).toBeInTheDocument()
    for (const name of [board.pair, board.takeBreak, board.leaves, board.score.close]) expect(menu.getByRole('button', { name }), name).toBeInTheDocument()
    expect(menu.queryByRole('button', { name: board.unlock })).toBeNull()
  })

  it('a pair: named by both, with one place, and Unlock instead of Pair with someone', async () => {
    const user = userEvent.setup()
    renderWith(start('fair', 12, { locks: [['Hal', 'Ida']] }))
    const menu = await openOptions(user, 'Hal', 'Ida')
    expect(menu.getByText(board.lineStatus(0, 4))).toBeInTheDocument()
    for (const name of [board.unlock, board.takeBreak, board.leaves]) expect(menu.getByRole('button', { name }), name).toBeInTheDocument()
    expect(menu.queryByRole('button', { name: board.pair })).toBeNull()
  })

  it('counts the games played', async () => {
    const user = userEvent.setup()
    let s = start('fair', 5, { play: 'singles' })
    s = endGame(endGame(endGame(s, 'score'), 'none'), 'score')
    renderWith(s)
    expect((await openOptions(user, 'Ana')).getByText(board.lineStatus(2, 3))).toBeInTheDocument()
  })

  it('offers no Pair with someone when there is nobody to pair with', async () => {
    const user = userEvent.setup()
    renderWith(start('fair', 5))
    const menu = await openOptions(user, 'Eli')
    expect(menu.getByRole('button', { name: board.takeBreak })).toBeInTheDocument()
    expect(menu.queryByRole('button', { name: board.pair })).toBeNull()
  })

  it('Pair with someone asks "Who with?", then locks the pair and closes', async () => {
    const user = userEvent.setup()
    renderWith(start('fair', 7))
    const menu = await openOptions(user, 'Eli')
    expect(menu.queryByText(board.pairWho)).toBeNull()
    await user.click(menu.getByRole('button', { name: board.pair }))
    const who = screen.getByRole('dialog', { name: 'Eli' })
    expect(within(who).getByText(board.pairWho)).toBeInTheDocument()
    expect(who, 'focus stays in the menu').toContainElement(document.activeElement as HTMLElement)
    await user.click(within(who).getByRole('button', { name: 'Gus' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(groups()).toEqual([[null, '1 Fay', '2 Eli & Gus']])
    expect(saved().players.find((p) => p.name === 'Eli')!.partner).toBe(idOf(saved(), 'Gus'))
  })

  it('Close and Escape change nothing, and focus goes back to the Options button', async () => {
    const user = userEvent.setup()
    const s = start('fair', 12)
    renderWith(s)
    const menu = await openOptions(user, 'Gus')
    expect(screen.getByRole('dialog', { name: 'Gus' })).toContainElement(document.activeElement as HTMLElement)
    await user.click(menu.getByRole('button', { name: board.score.close }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(button(board.playerOptions(['Gus']))).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('dialog', { name: 'Gus' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(button(board.playerOptions(['Gus']))).toHaveFocus()
    expect(saved()).toEqual(s)
  })
})

// ---------- take a break, leaves for the day ----------

describe('Take a break and Leaves for the day act at once, with Undo in a message (T10.3b)', () => {
  const solo = () => start('fair', 12)
  const paired = () => start('fair', 12, { locks: [['Gus', 'Hal']] })
  it.each<[string, () => Session, string[], () => string, () => string, 'out' | 'removed']>([
    ['a player takes a break', solo, ['Hal'], () => board.takeBreak, () => board.breakDone(['Hal']), 'out'],
    ['a pair takes a break', paired, ['Gus', 'Hal'], () => board.takeBreak, () => board.breakDone(['Gus', 'Hal']), 'out'],
    ['a player leaves', solo, ['Hal'], () => board.leaves, () => board.leftDone(['Hal']), 'removed'],
    ['a pair leaves', paired, ['Gus', 'Hal'], () => board.leaves, () => board.leftDone(['Gus', 'Hal']), 'removed'],
  ])('%s', async (_, session, names, item, message, status) => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm')
    const s = session()
    renderWith(s)
    await user.click((await openOptions(user, ...names)).getByRole('button', { name: item() }))
    // Nothing is asked: the menu is gone and it's done.
    expect(confirm).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('alertdialog')).toBeNull()
    for (const name of names) expect(statusOf(saved(), name), name).toBe(status)
    expect(screen.queryByRole('button', { name: `${board.backInLine} ${names.join(' & ')}` }) !== null, 'on a break').toBe(status === 'out')
    expect(document.activeElement, 'focus isn’t lost').not.toBe(document.body)
    // And the message's Undo takes it back exactly.
    expect(says(message())).toBe(true)
    await user.click(button(board.undo))
    expect(saved()).toEqual(s)
    expect(says(board.undone)).toBe(true)
    expect(entryOf(...names)).toBeInTheDocument()
  })
})

// ---------- a match's menu ----------

describe('a waiting match’s menu (T10.3b)', () => {
  const withMatch = () => {
    const s = start('fair', 12, { locks: [['Ida', 'Jo']] })
    return addMatch(s, team(s, 'Eli', 'Fay'), team(s, 'Ida', 'Jo'))
  }
  async function openMatch(user: User) {
    await user.click(button(board.matchOptions('Eli & Fay', 'Ida & Jo')))
    return screen.getByRole('dialog', { name: board.matchEntry('Eli & Fay', 'Ida & Jo') })
  }

  it('has Cancel match first, then a button per side: two solos and a pair', async () => {
    const user = userEvent.setup()
    renderWith(withMatch())
    const menu = await openMatch(user)
    expect(menu).toContainElement(document.activeElement as HTMLElement)
    const names = within(menu)
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label') ?? b.textContent)
      .filter((n) => n !== board.score.close)
    expect(names).toEqual([board.matchCancel, 'Eli', 'Fay', 'Ida & Jo'])
  })

  it('Cancel match closes it, and the four are four players and a pair again', async () => {
    const user = userEvent.setup()
    const s = withMatch()
    renderWith(s)
    await user.click(within(await openMatch(user)).getByRole('button', { name: board.matchCancel }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(saved().matches).toBeUndefined()
    expect(saved().line).toEqual(s.line)
    for (const names of [['Eli'], ['Fay'], ['Ida', 'Jo']]) expect(entryOf(...names)).toBeInTheDocument()
  })

  it.each<[string, () => string, () => string, 'out' | 'removed']>([
    ['Take a break', () => board.takeBreak, () => board.breakDone(['Ida', 'Jo']), 'out'],
    ['Leaves for the day', () => board.leaves, () => board.leftDone(['Ida', 'Jo']), 'removed'],
  ])('a side opens its own menu: %s cancels the match, and Undo brings it back', async (_, item, message, status) => {
    const user = userEvent.setup()
    const s = withMatch()
    renderWith(s)
    await user.click(within(await openMatch(user)).getByRole('button', { name: 'Ida & Jo' }))
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    const side = screen.getByRole('dialog', { name: 'Ida & Jo' })
    expect(side, 'focus moves into it').toContainElement(document.activeElement as HTMLElement)
    await user.click(within(side).getByRole('button', { name: item() }))
    expect(saved().matches).toBeUndefined()
    expect([statusOf(saved(), 'Ida'), statusOf(saved(), 'Jo'), statusOf(saved(), 'Eli')]).toEqual([status, status, 'waiting'])
    expect(says(message())).toBe(true)
    await user.click(button(board.undo))
    expect(saved()).toEqual(s)
    expect(button(board.matchOptions('Eli & Fay', 'Ida & Jo'))).toBeInTheDocument()
  })
})

// ---------- on a break ----------

describe('players on a break (T10.3b)', () => {
  const resting = () => {
    const s = start('fair', 12, { locks: [['Gus', 'Hal']] })
    return timeOut(timeOut(s, idOf(s, 'Kit')), idOf(s, 'Gus'))
  }

  it('are listed under "On a break", outside the line, each with Back in line and Options', () => {
    renderWith(resting())
    const heading = screen.getByText(board.onBreak)
    for (const names of [['Kit'], ['Gus', 'Hal']]) {
      const side = names.join(' & ')
      const li = entryOf(...names)
      expect(li).toHaveTextContent(side)
      expect(heading.compareDocumentPosition(li) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(upNext()).not.toContainElement(li)
      expect(within(li).getByRole('button', { name: `${board.backInLine} ${side}` })).toHaveTextContent(board.backInLine)
    }
    expect(groups().flatMap(([, ...entries]) => entries).join()).not.toMatch(/Kit|Gus|Hal/)
  })

  it('nobody on a break: no such list', () => {
    renderWith(start('fair', 12))
    expect(upNext()).toBeInTheDocument()
    expect(board.onBreak).toBe('On a break')
    expect(screen.queryByText(board.onBreak)).toBeNull()
  })

  it('Back in line puts a player at the back', async () => {
    const user = userEvent.setup()
    renderWith(resting())
    await user.click(button(`${board.backInLine} Kit`))
    expect(statusOf(saved(), 'Kit')).toBe('waiting')
    expect(saved().line.at(-1)).toBe(idOf(saved(), 'Kit'))
    expect(screen.queryByRole('button', { name: `${board.backInLine} Kit` })).toBeNull()
  })

  it('a player’s menu has Leaves for the day only; a pair’s has Unlock too', async () => {
    const user = userEvent.setup()
    renderWith(resting())
    const solo = await openOptions(user, 'Kit')
    expect(solo.getByRole('button', { name: board.leaves })).toBeInTheDocument()
    for (const name of [board.pair, board.unlock, board.takeBreak]) expect(solo.queryByRole('button', { name }), name).toBeNull()
    await user.keyboard('{Escape}')
    const pair = await openOptions(user, 'Gus', 'Hal')
    for (const name of [board.unlock, board.leaves]) expect(pair.getByRole('button', { name }), name).toBeInTheDocument()
    for (const name of [board.pair, board.takeBreak]) expect(pair.queryByRole('button', { name }), name).toBeNull()
  })

  it.each<[string, string[]]>([
    ['a player', ['Kit']],
    ['a pair', ['Gus', 'Hal']],
  ])('Leaves for the day from a break: %s, and Undo puts them back on it', async (_, side) => {
    const user = userEvent.setup()
    const s = resting()
    renderWith(s)
    await user.click((await openOptions(user, ...side)).getByRole('button', { name: board.leaves }))
    for (const name of side) expect(statusOf(saved(), name), name).toBe('removed')
    expect(screen.queryByRole('button', { name: `${board.backInLine} ${side.join(' & ')}` })).toBeNull()
    expect(says(board.leftDone(side))).toBe(true)
    await user.click(button(board.undo))
    expect(saved()).toEqual(s)
    expect(button(`${board.backInLine} ${side.join(' & ')}`)).toBeInTheDocument()
  })
})
