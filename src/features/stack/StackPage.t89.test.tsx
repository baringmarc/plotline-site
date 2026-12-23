// T8.9 on the organizer's board (TASKS.md T8.9: 'Board: "Pair with…" on a waiting player, a locked pair shown
// together with an Unlock; Add players no longer pairs names by order'; "Decided at the start of the build (user,
// 2026-11-23)": an all-pairs Round Robin gets Add a pair instead of Add players, and Round Robin has no Unlock; SPEC §6
// T8.9 build row: Unlock where a pair is listed (the line, the time-out list), not on the court card). Copy from
// `paddleStack.board` (src/config/paddleStack.ts, re-exported by site.ts).
//
// Structure the tests rely on (the plan's names; since T10.3b a side's controls are behind its Options button,
// `board.playerOptions(names)`, which opens a dialog named by the side):
// - Up next (region `board.upNext`): where the board offers locks (doubles, not Americano, Mexicano or Round Robin),
//   each solo waiting player's menu has `board.pair`, which shows `board.pairWho` and a button per other solo player
//   waiting or out. Picking one locks the pair;
// - a locked pair is one list item showing `${a} & ${b}` (the order they joined), whose menu has `board.takeBreak`,
//   `board.leaves` and `board.unlock` (no Unlock in Round Robin); the break list shows a pair the same way with
//   `${board.backInLine} ${a} & ${b}` and Unlock in its menu;
// - an all-pairs Round Robin replaces Add players with an Add a pair form: inputs labelled `board.addPairFirst` and
//   `board.addPairSecond`, submit `board.addPairSubmit`, under `board.addPairLabel`. Elsewhere Add players
//   (`board.addLabel`) adds names one by one.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { addPlayers, createSession, fillCourts, lockPair, timeOut } from './engine'
import { StackPage } from './StackPage'
import { loadStack, saveStack } from './storage'
import type { Format, Play, Session } from './types'

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { board } = paddleStack

// Node 25's own `localStorage` global has no methods in this test environment, so use an in-memory one.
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
})

const re = (s: string) => new RegExp(`^${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal']

function renderBoard(s: Session) {
  saveStack({ session: s, ended: false })
  return render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
}

const id = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const saved = () => loadStack()!.session
const savedPlayer = (name: string) => saved().players.find((p) => p.name === name)!
const savedLine = () => {
  const s = saved()
  return s.line.map((x) => s.players.find((p) => p.id === x)!.name)
}
const upNext = () => screen.getByRole('region', { name: board.upNext })
const items = () => within(upNext()).queryAllByRole('listitem')
const court = (n: number) => screen.getByRole('region', { name: `${board.court} ${n}` })
const button = (name: string) => screen.queryByRole('button', { name })
type User = ReturnType<typeof userEvent.setup>

/** A side's Options (in the line or on a break), open. */
async function openMenu(user: User, ...names: string[]) {
  await user.click(screen.getByRole('button', { name: board.playerOptions(names) }))
  return within(screen.getByRole('dialog', { name: names.join(' & ') }))
}
/** A side's Options → this item. */
const option = async (user: User, names: string[], item: string) => user.click((await openMenu(user, ...names)).getByRole('button', { name: item }))
/** A waiting player's Options → Pair with someone → this partner. */
async function pairWith(user: User, name: string, partner: string) {
  await option(user, [name], board.pair)
  await user.click(within(screen.getByRole('dialog', { name })).getByRole('button', { name: partner }))
}
/** Who a player can pair with, from their menu (closed again after); null where it has no Pair with someone. */
async function partnersOf(user: User, name: string): Promise<string[] | null> {
  const menu = await openMenu(user, name)
  expect(menu.getByRole('button', { name: board.takeBreak }), `${name}'s menu`).toBeInTheDocument()
  const pair = menu.queryByRole('button', { name: board.pair })
  let found: string[] | null = null
  if (pair) {
    await user.click(pair)
    const who = within(screen.getByRole('dialog', { name }))
    expect(who.getByText(board.pairWho)).toBeInTheDocument()
    found = saved().players.map((p) => p.name).filter((n) => who.queryByRole('button', { name: n }))
  }
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  return found
}

/**
 * Fair rotation, one court: Ana, Ben, Cy and Dee play; Eli, Fay and Gus wait; Hal is on a time out.
 */
function base(): Session {
  let s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES }))
  s = timeOut(s, id(s, 'Hal'))
  return s
}
/** `base()` with Eli and Gus locked: the line is Fay, then Eli & Gus. */
function locked(): Session {
  const s = base()
  return lockPair(s, id(s, 'Eli'), id(s, 'Gus'))
}

describe('Up next: "Pair with someone" on a solo waiting player (T8.9, T10.3b)', () => {
  it('each solo waiting player can pair with the other solo players waiting or out, and nobody on court', async () => {
    const user = userEvent.setup()
    const s = base()
    renderBoard(s)
    for (const name of ['Eli', 'Fay', 'Gus']) {
      const others = ['Eli', 'Fay', 'Gus', 'Hal'].filter((n) => n !== name)
      expect(await partnersOf(user, name), name).toEqual(others)
    }
    // Looking changes nothing, and players on court have no Options.
    expect(saved()).toEqual(s)
    for (const name of ['Ana', 'Ben', 'Cy', 'Dee']) expect(button(board.playerOptions([name])), name).toBeNull()
  })

  it('picking a partner locks the pair: one list item "Eli & Gus" with Take a break, Leaves for the day and Unlock', async () => {
    const user = userEvent.setup()
    const s = base()
    renderBoard(s)
    await pairWith(user, 'Eli', 'Gus')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(savedPlayer('Eli').partner).toBe(id(s, 'Gus'))
    expect(savedPlayer('Gus').partner).toBe(id(s, 'Eli'))
    expect(savedLine()).toEqual(['Fay', 'Eli', 'Gus'])
    const list = items()
    expect(list).toHaveLength(2)
    expect(list[0]).toHaveTextContent('Fay')
    expect(list[1]).toHaveTextContent('Eli & Gus')
    expect(within(list[1]).getByRole('button', { name: board.playerOptions(['Eli', 'Gus']) })).toBeInTheDocument()
    const menu = await openMenu(user, 'Eli', 'Gus')
    for (const label of [board.takeBreak, board.leaves, board.unlock]) {
      expect(menu.getByRole('button', { name: label }), label).toBeInTheDocument()
    }
    expect(menu.queryByRole('button', { name: board.pair })).toBeNull()
    await user.keyboard('{Escape}')
    expect(button(board.playerOptions(['Eli']))).toBeNull()
    expect(button(board.playerOptions(['Gus']))).toBeNull()
    expect(await partnersOf(user, 'Fay')).toEqual(['Hal'])
  })

  it('Unlock splits the pair where it stands: two solo items again, each able to pair', async () => {
    const user = userEvent.setup()
    renderBoard(locked())
    await option(user, ['Eli', 'Gus'], board.unlock)
    expect(savedPlayer('Eli').partner).toBeUndefined()
    expect(savedPlayer('Gus').partner).toBeUndefined()
    expect(savedLine()).toEqual(['Fay', 'Eli', 'Gus'])
    expect(items()).toHaveLength(3)
    expect(button(board.playerOptions(['Eli', 'Gus']))).toBeNull()
    expect(await partnersOf(user, 'Eli')).toEqual(['Fay', 'Gus', 'Hal'])
    expect(await partnersOf(user, 'Gus')).toEqual(['Eli', 'Fay', 'Hal'])
  })

  it('Leaves for the day on a pair removes both partners', async () => {
    const user = userEvent.setup()
    renderBoard(locked())
    await option(user, ['Eli', 'Gus'], board.leaves)
    expect(savedPlayer('Eli').status).toBe('removed')
    expect(savedPlayer('Gus').status).toBe('removed')
    expect(savedLine()).toEqual(['Fay'])
    expect(items()).toHaveLength(1)
  })

  it('picking a partner who is on a break puts the pair on the break', async () => {
    const user = userEvent.setup()
    const s = base()
    renderBoard(s)
    await pairWith(user, 'Fay', 'Hal')
    expect(savedPlayer('Fay').status).toBe('out')
    expect(savedPlayer('Hal').status).toBe('out')
    expect(savedPlayer('Fay').partner).toBe(id(s, 'Hal'))
    expect(savedLine()).toEqual(['Eli', 'Gus'])
    const back = button(`${board.backInLine} Fay & Hal`)
    expect(back, 'the break list shows the pair').not.toBeNull()
    expect(back!.closest('li')).toHaveTextContent('Fay & Hal')
  })
})

describe('the break list shows a pair together (T8.9)', () => {
  it('Take a break on a pair takes both out; the list shows "Eli & Gus" with Back in line, and Unlock in its menu', async () => {
    const user = userEvent.setup()
    renderBoard(locked())
    await option(user, ['Eli', 'Gus'], board.takeBreak)
    expect(savedPlayer('Eli').status).toBe('out')
    expect(savedPlayer('Gus').status).toBe('out')
    expect(savedLine()).toEqual(['Fay'])
    const back = button(`${board.backInLine} Eli & Gus`)
    expect(back).not.toBeNull()
    const li = back!.closest('li')!
    expect(li).toHaveTextContent('Eli & Gus')
    expect(within(li).getByRole('button', { name: board.playerOptions(['Eli', 'Gus']) })).toBeInTheDocument()
    expect((await openMenu(user, 'Eli', 'Gus')).getByRole('button', { name: board.unlock })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(button(`${board.backInLine} Hal`)).not.toBeNull()
    await user.click(back!)
    expect(savedPlayer('Eli').status).toBe('waiting')
    expect(savedPlayer('Gus').status).toBe('waiting')
    expect(savedLine()).toEqual(['Fay', 'Eli', 'Gus'])
    expect(items()[1]).toHaveTextContent('Eli & Gus')
  })

  it('Unlock in the break list leaves both on the break, as two players', async () => {
    const user = userEvent.setup()
    let s = locked()
    s = timeOut(s, id(s, 'Eli'))
    renderBoard(s)
    await option(user, ['Eli', 'Gus'], board.unlock)
    expect(savedPlayer('Eli').partner).toBeUndefined()
    expect(savedPlayer('Eli').status).toBe('out')
    expect(savedPlayer('Gus').status).toBe('out')
    expect(button(`${board.backInLine} Eli`)).not.toBeNull()
    expect(button(`${board.backInLine} Gus`)).not.toBeNull()
  })
})

describe('where the board offers locks (T8.9)', () => {
  it('the court card offers no Unlock: a pair on court is unlocked from the line or not at all', async () => {
    const user = userEvent.setup()
    const s = fillCourts(addPlayers(createSession({ format: 'fair', courts: 1, pairs: [['Ana', 'Ben'], ['Cy', 'Dee']] }), ['Eli', 'Fay']))
    renderBoard(s)
    expect(within(court(1)).queryAllByRole('button', { name: re(board.unlock) })).toHaveLength(0)
    await user.click(within(court(1)).getByRole('button', { name: board.courtOptions(1) }))
    expect(within(screen.getByRole('dialog', { name: board.courtMenu(1) })).queryByRole('button', { name: board.unlock })).toBeNull()
    await user.keyboard('{Escape}')
    expect(await partnersOf(user, 'Eli')).toEqual(['Fay'])
  })

  it.each<[string, Play, Format]>([
    ['singles', 'singles', 'fair'],
    ['Americano', 'doubles', 'americano'],
    ['Mexicano', 'doubles', 'mexicano'],
    ['a no-pairs Round Robin', 'doubles', 'round-robin'],
  ])('%s: nobody in Up next can pair', async (_label, play, format) => {
    const user = userEvent.setup()
    const s = fillCourts(createSession({ format, play, courts: 1, names: NAMES.slice(0, 6) }))
    expect(s.line.length, 'two players wait').toBeGreaterThanOrEqual(2)
    renderBoard(s)
    for (const name of savedLine()) {
      expect(await partnersOf(user, name), name).toBeNull()
      expect((await openMenu(user, name)).queryByRole('button', { name: board.unlock }), name).toBeNull()
      await user.keyboard('{Escape}')
    }
  })

  it.each<Format>(['winners-split', 'skill-groups', 'winners-losers'])('doubles %s: the players in Up next can pair', async (format) => {
    const user = userEvent.setup()
    const s = fillCourts(createSession({ format, courts: 1, names: NAMES.slice(0, 6) }))
    renderBoard(s)
    const line = savedLine()
    expect(line).toHaveLength(2)
    for (const name of line) expect(await partnersOf(user, name), name).toEqual(line.filter((n) => n !== name))
  })
})

describe('Add players and Add a pair (T8.9; user, 2026-11-23)', () => {
  it('Add players adds names one by one, with no pairing by order, even when the session has locked pairs', async () => {
    const user = userEvent.setup()
    renderBoard(fillCourts(createSession({ format: 'fair', courts: 1, pairs: [['Ana', 'Ben'], ['Cy', 'Dee'], ['Eli', 'Fay']] })))
    await user.click(screen.getByRole('textbox', { name: board.addLabel }))
    await user.paste('Zed, Yan')
    await user.click(screen.getByRole('button', { name: board.addSubmit }))
    expect(savedPlayer('Zed').partner).toBeUndefined()
    expect(savedPlayer('Yan').partner).toBeUndefined()
    expect(savedLine()).toEqual(['Eli', 'Fay', 'Zed', 'Yan'])
    const list = items()
    expect(list).toHaveLength(3)
    expect(list[0]).toHaveTextContent('Eli & Fay')
    expect(await partnersOf(user, 'Zed')).toEqual(['Yan'])
    expect(await partnersOf(user, 'Yan')).toEqual(['Zed'])
  })

  /** An all-pairs Round Robin, one court: one pair on each side of the court, one pair waiting. */
  const allPairsRoundRobin = () =>
    fillCourts(createSession({ format: 'round-robin', courts: 1, pairs: [['Ana', 'Ben'], ['Cy', 'Dee'], ['Eli', 'Fay']] }))

  it('an all-pairs Round Robin lists the waiting pair with Take a break and Leaves for the day, and no Unlock or Pair with someone', async () => {
    const user = userEvent.setup()
    const s = allPairsRoundRobin()
    const [a, b] = s.line.map((x) => s.players.find((p) => p.id === x)!.name)
    renderBoard(s)
    const list = items()
    expect(list).toHaveLength(1)
    expect(list[0]).toHaveTextContent(`${a} & ${b}`)
    const menu = await openMenu(user, a, b)
    expect(menu.getByRole('button', { name: board.takeBreak })).toBeInTheDocument()
    expect(menu.getByRole('button', { name: board.leaves })).toBeInTheDocument()
    expect(menu.queryByRole('button', { name: board.unlock })).toBeNull()
    expect(menu.queryByRole('button', { name: board.pair })).toBeNull()
  })

  it('an all-pairs Round Robin has Add a pair instead of Add players: two name boxes and a submit, under its label', () => {
    renderBoard(allPairsRoundRobin())
    expect(screen.queryByRole('textbox', { name: board.addLabel })).toBeNull()
    const label = screen.getByText(board.addPairLabel)
    const first = screen.getByRole('textbox', { name: board.addPairFirst })
    const second = screen.getByRole('textbox', { name: board.addPairSecond })
    const submit = screen.getByRole('button', { name: board.addPairSubmit })
    expect(label.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(second.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('Add a pair: the two names join the back of the line, locked, shown as one pair', async () => {
    const user = userEvent.setup()
    const s = allPairsRoundRobin()
    const before = s.line.map((x) => s.players.find((p) => p.id === x)!.name)
    renderBoard(s)
    await user.type(screen.getByRole('textbox', { name: board.addPairFirst }), 'Gus')
    await user.type(screen.getByRole('textbox', { name: board.addPairSecond }), 'Hal')
    await user.click(screen.getByRole('button', { name: board.addPairSubmit }))
    expect(savedPlayer('Gus').partner).toBe(savedPlayer('Hal').id)
    expect(savedPlayer('Hal').partner).toBe(savedPlayer('Gus').id)
    expect(savedLine()).toEqual([...before, 'Gus', 'Hal'])
    const list = items()
    expect(list).toHaveLength(2)
    expect(list[1]).toHaveTextContent('Gus & Hal')
  })

  it('a no-pairs Round Robin keeps Add players and has no Add a pair', async () => {
    const user = userEvent.setup()
    renderBoard(fillCourts(createSession({ format: 'round-robin', courts: 1, names: NAMES.slice(0, 6) })))
    expect(screen.queryByRole('textbox', { name: board.addPairFirst })).toBeNull()
    expect(screen.queryByRole('textbox', { name: board.addPairSecond })).toBeNull()
    await user.click(screen.getByRole('textbox', { name: board.addLabel }))
    await user.paste('Zed')
    await user.click(screen.getByRole('button', { name: board.addSubmit }))
    expect(savedPlayer('Zed').partner).toBeUndefined()
    expect(savedLine().at(-1)).toBe('Zed')
  })

  it('outside Round Robin there is no Add a pair form', () => {
    renderBoard(locked())
    expect(screen.queryByRole('textbox', { name: board.addPairFirst })).toBeNull()
    expect(screen.getByRole('textbox', { name: board.addLabel })).toBeInTheDocument()
  })
})
