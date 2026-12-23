// T10.6a Players' live view: pick your name once and see where you stand (TASKS.md Milestone 10, T10.6a; SPEC §4 "Player
// view"). Acceptance: "tests cover no name yet, each state above, a name that leaves, two stacks on one phone, storage
// blocked, singles, pairs, a Winner only stack, a stack from an older organizer page (no start times) and live updates
// moving the player up".
//
// Plan names (copy under `paddleStack.viewer.me`): a region `label`. With no name: heading `ask`, a combobox `pickLabel`
// (first option `pickPrompt`, then the players still in the stack, by name) and the button `show`, disabled until one is
// picked. With a name: `you(name)` and, in an `aria-live` block, `onCourt(court)` with `teams(with, against)`, or
// `inLine(place)` with `ahead(n)` or `lineOnly`, or `onBreak` with `onBreakHint`, or `waiting` with `waitingHint`; the
// button `change(name)` asks again. `teams` takes two lists of names. The name is kept with `saveMyName` (myName.ts).
// `useLiveViewer` is mocked, as in PlayerView.test.tsx; everything goes through `PlayerView`.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { createSession, fillCourts, recordScore, recordWinner, removePlayer, timeOut } from '../engine'
import type { Format, Session } from '../types'
import type { LiveStackView } from './api'
import { clearMyName, loadMyName, saveMyName } from './myName'
import { PlayerView } from './PlayerView'
import { buildSnapshot, type LiveSnapshot } from './snapshot'
import type { ViewerState } from './viewer'

const useLiveViewer = vi.fn<(code: string) => ViewerState>()
vi.mock('./useLiveViewer', () => ({ useLiveViewer: (code: string) => useLiveViewer(code) }))

/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const me = () => paddleStack.viewer.me

const CODE = 'AbC_123-x'
const OTHER = 'ZyX_987-w'
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu']

class MemoryStorage {
  items = new Map<string, string>()
  getItem(k: string) {
    return this.items.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.items.set(k, String(v))
  }
  removeItem(k: string) {
    this.items.delete(k)
  }
}
const useStorage = (value: unknown) => {
  vi.stubGlobal('localStorage', value)
  Object.defineProperty(window, 'localStorage', { value, configurable: true })
}

let storage: MemoryStorage
beforeEach(() => {
  useLiveViewer.mockReset()
  storage = new MemoryStorage()
  useStorage(storage)
  // Whatever the store keeps in memory for a visit, too.
  for (const code of [CODE, OTHER]) clearMyName(code)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------- helpers ----------

/** Fair rotation on one court: Ana & Cy against Ben & Dee, Eli first in line. */
const start = (count: number, more: Partial<Parameters<typeof createSession>[0]> = {}) =>
  fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, count), title: 'Tuesday Open Play', ...more }))
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const on = (s: Session) => s.games.find((g) => g.status === 'playing')!
const scoreOne = (s: Session) => fillCourts(recordScore(s, on(s).id, 11, 7))

let version = 1
function show(s: Session, over: Partial<LiveStackView> = {}) {
  const view: LiveStackView = {
    title: s.title,
    courts: s.courts,
    snapshot: buildSnapshot(s),
    version: ++version,
    ended: false,
    expiresAt: '2026-12-24T12:00:00Z',
    venue: null,
    ...over,
  }
  useLiveViewer.mockReturnValue({ kind: 'ready', view, mode: 'live', updatedAt: new Date('2026-12-23T04:30:00Z') })
}
const tree = (code: string) => (
  <MemoryRouter initialEntries={[`/paddle-stack/live/${code}`]}>
    <Routes>
      <Route path="paddle-stack/live/:code" element={<PlayerView />} />
    </Routes>
  </MemoryRouter>
)
/** Opens the link on this board; `update` then brings a newer one, as a broadcast does. */
function open(s: Session, { code = CODE, ...over }: Partial<LiveStackView> & { code?: string } = {}) {
  show(s, over)
  const { rerender, unmount } = render(tree(code))
  return {
    unmount,
    update: (next: Session, more: Partial<LiveStackView> = {}) => {
      show(next, more)
      rerender(tree(code))
    },
  }
}
/** The same, with this player's name picked on an earlier visit. */
function openAs(name: string, s: Session, over: Partial<LiveStackView> & { code?: string } = {}) {
  saveMyName(over.code ?? CODE, idOf(s, name))
  return open(s, over)
}

const card = () => screen.getByRole('region', { name: me().label })
const picker = () => within(card()).queryByRole('combobox', { name: me().pickLabel })
const options = () => within(picker()!).getAllByRole('option').map((o) => o.textContent!.trim())
const showButton = () => within(card()).getByRole('button', { name: me().show })
function pick(name: string) {
  const option = within(picker()!).getByRole<HTMLOptionElement>('option', { name })
  fireEvent.change(picker()!, { target: { value: option.value } })
  fireEvent.click(showButton())
}
const clickChange = (name: string) => fireEvent.click(within(card()).getByRole('button', { name: me().change(name) }))
/** The block a screen reader reads out when it changes. */
const live = () => card().querySelector('[aria-live]')
function expectAsking() {
  expect(within(card()).getByRole('heading', { name: me().ask })).toBeInTheDocument()
  expect(picker()).toBeInTheDocument()
}
function expectNoCount() {
  for (const n of [0, 1, 2, 3]) expect(card()).not.toHaveTextContent(me().ahead(n))
}

// ---------- no name yet ----------

describe('no name yet (T10.6a)', () => {
  it('asks who they are: every player still in the stack, by name, after a prompt', () => {
    // Joined out of name order, with one on a break (still in the stack) and one who left.
    let s = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Maria', 'Ben', 'Andrew', 'Juan', 'Cy', 'Ana', 'Zoe'] }))
    s = removePlayer(timeOut(s, idOf(s, 'Cy')), idOf(s, 'Zoe'))
    open(s)
    expectAsking()
    expect(options()).toEqual([me().pickPrompt, 'Ana', 'Andrew', 'Ben', 'Cy', 'Juan', 'Maria'])
    expect(card()).not.toHaveTextContent(me().inLine(1))
  })

  it('can’t be shown before a name is picked', () => {
    open(start(10))
    expect(showButton()).toBeDisabled()
    const option = within(picker()!).getByRole<HTMLOptionElement>('option', { name: 'Eli' })
    fireEvent.change(picker()!, { target: { value: option.value } })
    expect(showButton()).toBeEnabled()
    fireEvent.change(picker()!, { target: { value: '' } })
    expect(showButton()).toBeDisabled()
  })

  it('picking one shows where they stand, and keeps the name on this phone, by id, for this link', () => {
    const s = start(10)
    open(s)
    pick('Ida')
    expect(picker()).toBeNull()
    expect(card()).toHaveTextContent(me().you('Ida'))
    expect(card()).toHaveTextContent('5th in line')
    expect(card()).toHaveTextContent('One game goes on before yours.')
    expect(loadMyName(CODE)).toBe(idOf(s, 'Ida'))
    expect(loadMyName(OTHER)).toBeNull()
    expect([...storage.items.values()].join(' ')).not.toContain('Ida')
  })

  it('never sends the name', () => {
    const fetched = vi.fn(() => Promise.reject(new Error('no network here')))
    vi.stubGlobal('fetch', fetched)
    open(start(10))
    pick('Ida')
    expect(card()).toHaveTextContent(me().you('Ida'))
    expect(fetched).not.toHaveBeenCalled()
  })

  it('is not asked before the board has started', () => {
    open(start(10), { snapshot: null, version: 0 })
    expect(screen.queryByRole('region', { name: me().label })).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
  })
})

// ---------- each state ----------

describe('where they stand (T10.6a)', () => {
  it('on court: which court, with and against whom', () => {
    openAs('Hal', start(12, { courts: 2 }))
    expect(card()).toHaveTextContent(me().you('Hal'))
    expect(card()).toHaveTextContent(me().onCourt(2))
    expect(card()).toHaveTextContent(me().teams(['Fay'], ['Eli', 'Gus']))
    expect(card()).not.toHaveTextContent(/in line/)
  })

  it('on court in singles: only an opponent', () => {
    openAs('Ben', start(5, { play: 'singles' }))
    expect(card()).toHaveTextContent(me().onCourt(1))
    expect(card()).toHaveTextContent(me().teams([], ['Ana']))
  })

  it.each([
    ['Eli', '1st in line', 'You’re in the next game.'],
    ['Hal', '4th in line', 'You’re in the next game.'],
    ['Ida', '5th in line', 'One game goes on before yours.'],
    ['Lu', '8th in line', 'One game goes on before yours.'],
  ])('in line: %s is %s. %s', (name, place, ahead) => {
    openAs(name, start(12))
    expect(card()).toHaveTextContent(place)
    expect(card()).toHaveTextContent(ahead)
    expect(card()).not.toHaveTextContent(me().lineOnly)
  })

  it('in line in singles: a game goes on for every two before them', () => {
    openAs('Gus', start(7, { play: 'singles' }))
    expect(card()).toHaveTextContent('5th in line')
    expect(card()).toHaveTextContent('2 games go on before yours.')
  })

  it('with pairs in the line: a pair that doesn’t fit waits, and the solo behind it goes on first', () => {
    // In line: the pair Eli & Fay, Gus, the pair Hal & Ida, Jo.
    const s = start(10, { locks: [['Eli', 'Fay'], ['Hal', 'Ida']] })
    const first = openAs('Hal', s)
    expect(card()).toHaveTextContent('4th in line')
    expect(card()).toHaveTextContent('One game goes on before yours.')
    first.unmount()
    openAs('Jo', s)
    expect(card()).toHaveTextContent('6th in line')
    expect(card()).toHaveTextContent('You’re in the next game.')
  })

  it('a lone solo among locked pairs: the place, with no number of games', () => {
    // On court: Ana & Ben against Cy & Dee. In line: Eli, then the pair Fay & Gus, who go on without her.
    const s = start(7, { locks: [['Ana', 'Ben'], ['Cy', 'Dee'], ['Fay', 'Gus']] })
    const first = openAs('Eli', s)
    expect(card()).toHaveTextContent('1st in line')
    expect(card()).toHaveTextContent(me().lineOnly)
    expect(card()).not.toHaveTextContent(/null|undefined|NaN/)
    expectNoCount()
    first.unmount()
    openAs('Fay', s)
    expect(card()).toHaveTextContent('2nd in line')
    expect(card()).toHaveTextContent('You’re in the next game.')
  })

  it.each<Format>(['winners-split', 'skill-groups', 'winners-losers'])('in line in %s: the place, with no number of games', (format) => {
    openAs('Ida', start(10, { format }))
    expect(card()).toHaveTextContent('5th in line')
    expect(card()).toHaveTextContent(me().lineOnly)
    expectNoCount()
  })

  it.each<Format>(['americano', 'mexicano', 'round-robin'])('waiting in %s: no place and no number of games', (format) => {
    const s = start(6, { format })
    const name = s.players.find((p) => p.id === s.line[0])!.name
    openAs(name, s)
    expect(card()).toHaveTextContent(me().waiting)
    expect(card()).toHaveTextContent(me().waitingHint)
    expect(card()).not.toHaveTextContent(/\d/)
    expectNoCount()
  })

  it('on a break', () => {
    const s = start(10)
    openAs('Fay', timeOut(s, idOf(s, 'Fay')))
    expect(card()).toHaveTextContent(me().you('Fay'))
    expect(card()).toHaveTextContent(me().onBreak)
    expect(card()).toHaveTextContent(me().onBreakHint)
    expect(card()).not.toHaveTextContent(/\d(st|nd|rd|th)\b/)
  })

  it('a Winner only stack, the same', () => {
    let s = start(12, { scoring: 'winner' })
    const { update } = openAs('Ida', s)
    expect(card()).toHaveTextContent('5th in line')
    expect(card()).toHaveTextContent('One game goes on before yours.')
    s = fillCourts(recordWinner(s, on(s).id, 'B'))
    update(s)
    expect(card()).toHaveTextContent('1st in line')
    expect(card()).toHaveTextContent('You’re in the next game.')
  })

  it('a stack from an older organizer page (no start times, no games ahead) still says it all', () => {
    const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 10), locks: [['Eli', 'Fay'], ['Hal', 'Ida']] }), Date.now())
    const old = JSON.parse(JSON.stringify(buildSnapshot(s))) as LiveSnapshot
    delete old.ahead
    for (const g of old.games) delete g.startedAt
    const first = openAs('Ida', s, { snapshot: old })
    expect(card()).toHaveTextContent('5th in line')
    // Without the list, the line is counted four at a time.
    expect(card()).toHaveTextContent('One game goes on before yours.')
    first.unmount()
    openAs('Ana', s, { snapshot: old })
    expect(card()).toHaveTextContent(me().onCourt(1))
    expect(card()).toHaveTextContent(me().teams(['Cy'], ['Ben', 'Dee']))
  })
})

// ---------- live updates ----------

describe('as the board moves (T10.6a)', () => {
  it('moves the player up the line and onto the court, in one block read out as it changes', () => {
    let s = start(12)
    const { update } = openAs('Ida', s)
    expect(live()).toHaveAttribute('aria-live', 'polite')
    const block = live()
    expect(block).toHaveTextContent('5th in line')
    expect(block).toHaveTextContent('One game goes on before yours.')

    s = scoreOne(s)
    update(s)
    expect(card()).toHaveTextContent('1st in line')
    expect(card()).not.toHaveTextContent('5th in line')
    expect(card()).toHaveTextContent('You’re in the next game.')
    expect(live()).toBe(block)

    s = scoreOne(s)
    update(s)
    expect(block).toHaveTextContent(me().onCourt(1))
    expect(block).toHaveTextContent(me().teams(['Kit'], ['Jo', 'Lu']))
    expect(card()).not.toHaveTextContent(/in line/)
    expect(live()).toBe(block)
  })

  it('a name someone is about to pick isn’t lost when the board changes', () => {
    const s = start(12)
    const { update } = open(s)
    const option = within(picker()!).getByRole<HTMLOptionElement>('option', { name: 'Ida' })
    fireEvent.change(picker()!, { target: { value: option.value } })
    update(scoreOne(s))
    expect(picker()).toHaveValue(option.value)
    fireEvent.click(showButton())
    expect(card()).toHaveTextContent('1st in line')
  })
})

// ---------- keeping, changing and dropping the name ----------

describe('the name on this phone (T10.6a)', () => {
  it('is remembered: the next visit asks nothing, and takes no focus', () => {
    const s = start(10)
    const first = open(s)
    pick('Eli')
    first.unmount()
    open(s)
    expect(picker()).toBeNull()
    expect(card()).toHaveTextContent(me().you('Eli'))
    expect(document.body).toHaveFocus()
  })

  it('Change the name asks again, and the new name replaces the old', () => {
    const s = start(10)
    openAs('Eli', s)
    clickChange('Eli')
    expectAsking()
    expect(options()).toContain('Eli')
    pick('Jo')
    expect(card()).toHaveTextContent(me().you('Jo'))
    expect(card()).toHaveTextContent('6th in line')
    expect(loadMyName(CODE)).toBe(idOf(s, 'Jo'))
  })

  it('focus stays on the card when a name is picked and when it is changed', () => {
    open(start(10))
    showButton().focus()
    pick('Eli')
    expect(card()).toContainElement(document.activeElement as HTMLElement)
    within(card()).getByRole('button', { name: me().change('Eli') }).focus()
    clickChange('Eli')
    expectAsking()
    expect(card()).toContainElement(document.activeElement as HTMLElement)
  })

  it('two stacks on one phone: a name on one link says nothing on the other', () => {
    const tuesday = start(10)
    // Another group: the same player ids, other people.
    const friday = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Rio', 'Sam', 'Tess', 'Uma', 'Vic', 'Wes'] }))
    expect(idOf(friday, 'Vic')).toBe(idOf(tuesday, 'Eli'))
    const first = openAs('Eli', tuesday)
    expect(card()).toHaveTextContent(me().you('Eli'))
    first.unmount()

    const second = open(friday, { code: OTHER })
    expectAsking()
    pick('Wes')
    expect(card()).toHaveTextContent(me().you('Wes'))
    second.unmount()

    open(tuesday)
    expect(card()).toHaveTextContent(me().you('Eli'))
    expect(loadMyName(CODE)).toBe(idOf(tuesday, 'Eli'))
    expect(loadMyName(OTHER)).toBe(idOf(friday, 'Wes'))
  })

  it('a name that leaves is dropped, and the card asks again', () => {
    const s = start(10)
    const { update } = openAs('Eli', s)
    expect(card()).toHaveTextContent(me().you('Eli'))
    update(removePlayer(s, idOf(s, 'Eli')))
    expectAsking()
    expect(options()).not.toContain('Eli')
    expect(card()).not.toHaveTextContent(me().you('Eli'))
    expect(loadMyName(CODE)).toBeNull()
  })

  it('a kept name that isn’t in the stack any more is dropped on the next visit too', () => {
    const s = start(10)
    openAs('Eli', removePlayer(s, idOf(s, 'Eli')))
    expectAsking()
    expect(loadMyName(CODE)).toBeNull()
  })

  it('the same link open twice: a tab with no name picked never drops the one another tab just kept', () => {
    let s = start(12)
    const { update } = open(s)
    expectAsking()
    // The other tab, on this phone and this link.
    saveMyName(CODE, idOf(s, 'Ida'))
    s = scoreOne(s)
    update(s)
    expect(loadMyName(CODE)).toBe(idOf(s, 'Ida'))
    update(scoreOne(s))
    expect(loadMyName(CODE)).toBe(idOf(s, 'Ida'))
  })

  it('is dropped when the stack ends, with the card', () => {
    const s = scoreOne(start(10))
    const { update } = openAs('Eli', s)
    expect(card()).toHaveTextContent(me().you('Eli'))
    update(s, { ended: true })
    expect(screen.queryByRole('region', { name: me().label })).toBeNull()
    expect(loadMyName(CODE)).toBeNull()
  })

  it('opening a stack that has ended drops it too, and leaves other links alone', () => {
    const s = scoreOne(start(10))
    saveMyName(OTHER, 'p2')
    openAs('Eli', s, { ended: true })
    expect(loadMyName(CODE)).toBeNull()
    expect(loadMyName(OTHER)).toBe('p2')
  })

  it('with storage blocked, the name still works for the visit', () => {
    const refuse = () => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    }
    useStorage({ getItem: refuse, setItem: refuse, removeItem: refuse })
    const s = start(12)
    const { update } = open(s)
    pick('Ida')
    expect(card()).toHaveTextContent('5th in line')
    update(scoreOne(s))
    expect(picker()).toBeNull()
    expect(card()).toHaveTextContent('1st in line')
    clickChange('Ida')
    expectAsking()
  })
})
