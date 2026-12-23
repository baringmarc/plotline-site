// T9.5 Replace a player on court: the organizer's board (TASKS.md Milestone 9; SPEC §4 "Players" *Replace*; SPEC §6
// rows of 2026-12-07 and 2026-12-08).
// Do (the user's calls): "each player on a court card gets **Replace**. A small dialog asks who comes in, the next
// eligible waiting player by default or any waiting player picked from a list, and where the replaced player goes,
// **Front of the line** or **Time out** (the organizer picks each time) … voice (when on) calls out the change. A locked
// pair's partner is replaced with the pair as one side". Acceptance: "tests cover replacing with the next in line and
// with a picked player, both destinations (front keeps them next; time out until Back in line), the team spot and game
// id kept, a pair swap … the call-out".
// SPEC §6 2026-12-08: "the replace control is the player's name on the court card ("Replace Ana"), and the destination
// is two buttons, Front of the line and Time out".
//
// T10.3a moves the control: names on the card are no longer Replace buttons. The court's menu (`board.courtOptions(n)`,
// dialog `board.courtMenu(n)`) has `board.replaceOpen` "Replace a player", which shows `board.replaceWho` "Who’s going
// off?" with one button per side: a solo by name, a locked pair as "Ana & Ben".
// Plan names: that button opens `ReplaceDialog`
// (dialog named `board.replaceTitle(names)`), with a select labelled `board.replaceIn` whose first option is
// `board.replaceNext(names)`, then each candidate side; the question `board.replaceWhere(names)`; buttons
// `board.replaceFront` and `board.replaceTimeOut`, each doing the replacement; `board.cancel`. The board calls out a
// swap with `announce(swapText(court, inNames, outNames))` when voice is on. The dialog's own structure, focus and
// Escape are in `ReplaceDialog.t95.test.tsx`.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts } from './engine'
import { StackPage } from './StackPage'
import { loadStack, saveStack, saveVoicePref } from './storage'
import type { Session } from './types'
import { announce, canSpeak, swapText } from './voice'

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => true), announce: vi.fn(() => true), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { board, voice } = paddleStack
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
  vi.mocked(canSpeak).mockReset().mockReturnValue(true)
  vi.mocked(announce).mockReset().mockReturnValue(true)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Fair rotation, 1 court, 6 players: Ana & Cy vs Ben & Dee on court 1, Eli and Fay waiting. */
const six = () => fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 6) }))
/** Ana & Ben locked on court 1 against Cy & Dee; Eli, Fay, then Gus & Hal (locked) waiting. */
const withPairs = () =>
  fillCourts(
    createSession({
      format: 'fair',
      courts: 1,
      names: NAMES.slice(0, 8),
      locks: [
        ['Ana', 'Ben'],
        ['Gus', 'Hal'],
      ],
    }),
  )

function renderWith(session: Session) {
  saveStack({ session, ended: false })
  return render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
}

const court = (n: number) => screen.getByRole('region', { name: `${board.court} ${n}` })
const side = (team: string) => within(court(1)).getByRole('button', { name: board.sideWon(team, 1) })
const saved = () => loadStack()!.session
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const nameList = (s: Session, ids: readonly string[]) => ids.map((id) => s.players.find((p) => p.id === id)!.name)
const statusOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.status
const gameById = (s: Session, id: string) => s.games.find((g) => g.id === id)!

/** Opens court 1's menu and its "Who's going off?" list. */
async function openWho(user: ReturnType<typeof userEvent.setup>) {
  await user.click(within(court(1)).getByRole('button', { name: board.courtOptions(1) }))
  const menu = () => within(screen.getByRole('dialog', { name: board.courtMenu(1) }))
  await user.click(menu().getByRole('button', { name: board.replaceOpen }))
  return menu()
}

async function openReplace(user: ReturnType<typeof userEvent.setup>, label: string, title: string[]) {
  await user.click((await openWho(user)).getByRole('button', { name: label }))
  return screen.getByRole('dialog', { name: board.replaceTitle(title) })
}

// ---------- copy ----------

describe('the replace copy (T9.5)', () => {
  it('is in paddleStack.board, as the plan names it', () => {
    expect(board.replaceOpen).toBe('Replace a player')
    expect(board.replaceWho).toBe('Who’s going off?')
    expect(board.replaceTitle(['Ana'])).toBe('Replace Ana')
    expect(board.replaceTitle(['Ana', 'Ben'])).toBe('Replace Ana & Ben')
    expect(board.replaceIn).toBe('Who comes in')
    expect(board.replaceNext(['Eli'])).toBe('Next in line: Eli')
    expect(board.replaceNext(['Eli', 'Fay'])).toBe('Next in line: Eli & Fay')
    expect(board.replaceWhere(['Ana'])).toBe('Where does Ana go?')
    expect(board.replaceWhere(['Ana', 'Ben'])).toContain('Ana & Ben')
    expect(board.replaceFront).toBe('Front of the line')
    expect(board.replaceTimeOut).toBe('On a break') // T10.8: T10.3b's word for it
    expect(board.replaceNobody).toBe('Nobody is waiting to come in.')
  })

  it('the call-out is in paddleStack.voice', () => {
    expect(voice.swap(2, ['Eli'], ['Ana'])).toBe('Court 2: Eli in for Ana.')
  })
})

// ---------- the controls on the court card ----------

describe('"Who’s going off?" in the court menu has a button per side (T9.5, T10.3a)', () => {
  it('four solos: one button per player, showing the name, and none on the card itself', async () => {
    const user = userEvent.setup()
    renderWith(six())
    expect(within(court(1)).queryAllByRole('button', { name: /^Replace / })).toHaveLength(0)
    const who = await openWho(user)
    expect(who.getByText(board.replaceWho)).toBeInTheDocument()
    for (const name of ['Ana', 'Cy', 'Ben', 'Dee']) {
      expect(who.getByRole('button', { name })).toHaveTextContent(name)
    }
  })

  it('a locked pair is one button, "Ana & Ben", with no button for either partner alone', async () => {
    const user = userEvent.setup()
    renderWith(withPairs())
    const who = await openWho(user)
    expect(who.getByRole('button', { name: 'Ana & Ben' })).toBeInTheDocument()
    expect(who.queryByRole('button', { name: 'Ana' })).toBeNull()
    expect(who.queryByRole('button', { name: 'Ben' })).toBeNull()
    expect(who.getByRole('button', { name: 'Cy' })).toBeInTheDocument()
    expect(who.getByRole('button', { name: 'Dee' })).toBeInTheDocument()
  })

  it('an empty court offers no Replace, while the busy one has one button per player', async () => {
    const user = userEvent.setup()
    renderWith(fillCourts(createSession({ format: 'fair', courts: 2, names: NAMES.slice(0, 4) })))
    const who = await openWho(user)
    for (const name of ['Ana', 'Ben', 'Cy', 'Dee']) expect(who.getByRole('button', { name })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    // The free last court can still be closed, so it has a menu; Replace isn't in it.
    await user.click(within(court(2)).getByRole('button', { name: board.courtOptions(2) }))
    const menu = within(screen.getByRole('dialog', { name: board.courtMenu(2) }))
    expect(menu.queryAllByRole('button', { name: /^Replace / })).toHaveLength(0)
  })
})

// ---------- replacing ----------

describe('replacing from the board (T9.5)', () => {
  it('the next in line, to the front: Eli takes Cy\'s spot in the same game, Cy waits first in line', async () => {
    const user = userEvent.setup()
    const s = six()
    const gameId = s.games[0].id
    renderWith(s)
    const dialog = await openReplace(user, 'Cy', ['Cy'])
    await user.click(within(dialog).getByRole('button', { name: board.replaceFront }))
    expect(screen.queryByRole('dialog')).toBeNull()
    const after = saved()
    const g = gameById(after, gameId)
    expect(g.status).toBe('playing')
    expect(nameList(after, g.teamA)).toEqual(['Ana', 'Eli'])
    expect(nameList(after, g.teamB)).toEqual(['Ben', 'Dee'])
    expect(nameList(after, after.line)).toEqual(['Cy', 'Fay'])
    // The court card now shows Eli, and Cy is first in Up next.
    expect(side('Ana & Eli')).toBeInTheDocument()
    expect(court(1)).not.toHaveTextContent('Cy')
    const upNext = screen.getByRole('region', { name: board.upNext })
    expect(within(upNext).getAllByRole('listitem')[0]).toHaveTextContent('Cy')
  })

  it('a picked player, to a time out: Fay comes in, Cy is on a time out with Back in line', async () => {
    const user = userEvent.setup()
    const s = six()
    const gameId = s.games[0].id
    renderWith(s)
    const dialog = await openReplace(user, 'Cy', ['Cy'])
    const select = within(dialog).getByRole('combobox', { name: board.replaceIn })
    await user.selectOptions(select, within(select).getByRole('option', { name: 'Fay' }))
    await user.click(within(dialog).getByRole('button', { name: board.replaceTimeOut }))
    expect(screen.queryByRole('dialog')).toBeNull()
    const after = saved()
    expect(nameList(after, gameById(after, gameId).teamA)).toEqual(['Ana', 'Fay'])
    expect(statusOf(after, 'Cy')).toBe('out')
    expect(nameList(after, after.line)).toEqual(['Eli'])
    expect(screen.getByRole('button', { name: `${board.backInLine} Cy` })).toBeInTheDocument()
  })

  it('a locked pair: picking the waiting pair brings it in as the team; the pair goes to the front together', async () => {
    const user = userEvent.setup()
    const s = withPairs()
    const gameId = s.games[0].id
    renderWith(s)
    const dialog = await openReplace(user, 'Ana & Ben', ['Ana', 'Ben'])
    const select = within(dialog).getByRole('combobox', { name: board.replaceIn })
    await user.selectOptions(select, within(select).getByRole('option', { name: 'Gus & Hal' }))
    await user.click(within(dialog).getByRole('button', { name: board.replaceFront }))
    const after = saved()
    const g = gameById(after, gameId)
    expect([...nameList(after, g.teamA)].sort()).toEqual(['Gus', 'Hal'])
    expect(nameList(after, g.teamB)).toEqual(['Cy', 'Dee'])
    expect([...nameList(after, after.line.slice(0, 2))].sort()).toEqual(['Ana', 'Ben'])
    expect(nameList(after, after.line.slice(2))).toEqual(['Eli', 'Fay'])
    expect(side(nameList(after, g.teamA).join(' & '))).toBeInTheDocument()
  })

  it('a locked pair by default: the next two solos come in', async () => {
    const user = userEvent.setup()
    const s = withPairs()
    const gameId = s.games[0].id
    renderWith(s)
    const dialog = await openReplace(user, 'Ana & Ben', ['Ana', 'Ben'])
    await user.click(within(dialog).getByRole('button', { name: board.replaceTimeOut }))
    const after = saved()
    expect(nameList(after, gameById(after, gameId).teamA)).toEqual(['Eli', 'Fay'])
    expect(statusOf(after, 'Ana')).toBe('out')
    expect(statusOf(after, 'Ben')).toBe('out')
  })
})

// ---------- the call-out ----------

describe('the call-out on a swap (T9.5)', () => {
  it('with voice on, a swap is called out once: "Court 1: Eli in for Cy."', async () => {
    const user = userEvent.setup()
    saveVoicePref(true)
    renderWith(six())
    // A restored game isn't called out.
    expect(announce).not.toHaveBeenCalled()
    const dialog = await openReplace(user, 'Cy', ['Cy'])
    await user.click(within(dialog).getByRole('button', { name: board.replaceFront }))
    expect(announce).toHaveBeenCalledTimes(1)
    expect(announce).toHaveBeenCalledWith(swapText(1, ['Eli'], ['Cy']))
    expect(announce).toHaveBeenCalledWith('Court 1: Eli in for Cy.')
  })

  it('a pair swap names both: "Court 1: Gus and Hal in for Ana and Ben."', async () => {
    const user = userEvent.setup()
    saveVoicePref(true)
    renderWith(withPairs())
    const dialog = await openReplace(user, 'Ana & Ben', ['Ana', 'Ben'])
    const select = within(dialog).getByRole('combobox', { name: board.replaceIn })
    await user.selectOptions(select, within(select).getByRole('option', { name: 'Gus & Hal' }))
    await user.click(within(dialog).getByRole('button', { name: board.replaceFront }))
    expect(announce).toHaveBeenCalledTimes(1)
    const said = vi.mocked(announce).mock.calls[0][0]
    expect([swapText(1, ['Gus', 'Hal'], ['Ana', 'Ben']), swapText(1, ['Hal', 'Gus'], ['Ana', 'Ben'])]).toContain(said)
  })

  it('with voice off, nothing is said', async () => {
    const user = userEvent.setup()
    saveVoicePref(false)
    renderWith(six())
    const dialog = await openReplace(user, 'Cy', ['Cy'])
    await user.click(within(dialog).getByRole('button', { name: board.replaceFront }))
    expect(saved().players.find((p) => p.name === 'Eli')!.status).toBe('playing')
    expect(announce).not.toHaveBeenCalled()
  })
})

// ---------- ids stay stable for the saved session ----------

describe('the saved session after a swap (T9.5)', () => {
  it('records Cy in the game\'s replaced list', async () => {
    const user = userEvent.setup()
    const s = six()
    renderWith(s)
    const dialog = await openReplace(user, 'Cy', ['Cy'])
    await user.click(within(dialog).getByRole('button', { name: board.replaceFront }))
    expect(gameById(saved(), s.games[0].id).replaced).toEqual([idOf(s, 'Cy')])
  })
})
