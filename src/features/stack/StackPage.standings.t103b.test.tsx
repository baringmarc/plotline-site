// T10.3b The standings on the organizer's board and at the end (TASKS.md Milestone 10; SPEC §4 "Standings").
// Do: "Standings show the last five results as dots (with text for screen readers), W–L and +/−; tapping a player opens
// their card, and Share is at the top." Acceptance: "no scores yet, 40 players".
//
// Once ended they are the recap's Full standings sheet (T10.6b: `recap.standings`, in the region `ended.title`), the same
// table; the recap has Share standings, and says `recap.noGames` with no scored game.
// Plan names (board and final alike): `share.button` above the table, with `standings.tip` once there are scores;
// columns `standings.place`, `.player`, `.last`, `.record` ("6–0"), `.winRate` (T12.2) and `.diff` (Points only); the dots
// are `aria-hidden`,
// with `standings.recent(results)` as text for screen readers; the player's name is the button `share.cardButtonFor(name)`
// (its card is in StackPage.share.test.tsx). Which results: `recentResults` (engine.recentResults.t103b.test.ts).
// There is no `matchMedia` here, so the standings show without opening a tab.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts, recordScore, recordWinner, skipGame, standings as standingsOf } from './engine'
import { StackPage } from './StackPage'
import { saveStack } from './storage'
import type { Session } from './types'

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { standings: copy, ended, share } = paddleStack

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

// ---------- helpers ----------

/** Singles on one court: Ana and Ben play each other every game, unless more names are given. */
const singles = (names = ['Ana', 'Ben'], scoring?: 'winner') => fillCourts(createSession({ format: 'fair', play: 'singles', courts: 1, names, scoring }))
/** Ends the game on court: this player wins (11–5), or no score for null. The court refills. */
function play(s: Session, winner: string | null): Session {
  const g = s.games.find((x) => x.status === 'playing')!
  if (winner === null) return fillCourts(skipGame(s, g.id))
  const a = g.teamA[0] === s.players.find((p) => p.name === winner)!.id
  if (s.scoring === 'winner') return fillCourts(recordWinner(s, g.id, a ? 'A' : 'B'))
  return fillCourts(recordScore(s, g.id, a ? 11 : 5, a ? 5 : 11))
}
const after = (s: Session, winners: (string | null)[]) => winners.reduce(play, s)

function renderWith(session: Session, isEnded = false) {
  saveStack({ session, ended: isEnded })
  return render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
}
const recap = () => screen.getByRole('region', { name: ended.title })
/** Where the standings are: the board's region, or the recap's sheet, opened once (T10.6b). */
function region(isEnded = false): HTMLElement {
  if (!isEnded) return screen.getByRole('region', { name: copy.title })
  const name = paddleStack.recap.standings
  if (!screen.queryByRole('dialog', { name })) fireEvent.click(within(recap()).getByRole('button', { name }))
  return screen.getByRole('dialog', { name })
}
const table = (isEnded = false) => within(region(isEnded)).getByRole('table')
/** A cell's text without the Win % under W–L (T12.2; StackPage.standings.t122.test.tsx has it). */
function own(cell: Element): string {
  const clone = cell.cloneNode(true) as Element
  clone.querySelectorAll('.st-rate-under').forEach((el) => el.remove())
  return clone.textContent!.trim()
}
const headers = (el: HTMLElement) => within(el).getAllByRole('columnheader').map(own)
/** What a screen reader gets from a cell: its text without anything `aria-hidden`. */
function spoken(cell: Element): string {
  const clone = cell.cloneNode(true) as Element
  clone.querySelectorAll('[aria-hidden="true"]').forEach((el) => el.remove())
  return clone.textContent!.trim()
}
/** The body rows, each as { column → its cell }. */
function rows(el: HTMLElement): Record<string, Element>[] {
  const columns = headers(el)
  return [...el.querySelectorAll('tbody tr')].map((r) => Object.fromEntries([...r.querySelectorAll('td, th')].map((c, i) => [columns[i], c])))
}
const row = (el: HTMLElement, name: string) => rows(el).find((r) => r[copy.player].textContent!.trim() === name)!

const BOTH: [string, boolean][] = [
  ['the board', false],
  ['the recap’s Full standings', true],
]

// ---------- copy ----------

describe('the standings’ copy (T10.3b)', () => {
  it('is in paddleStack.standings, as the plan names it', () => {
    expect(copy.last).toBe('Last games')
    expect(copy.record).toBe('W–L')
    expect(copy.tip).toBe('Tap a player for their card.')
    expect(copy.recent(['W', 'L', 'W'])).toBe('Won, lost, won')
    expect(copy.recent(['L'])).toBe('Lost')
    expect(copy.empty).toBe('No scores yet.')
  })
})

// ---------- the table ----------

describe.each(BOTH)('the standings on %s (T10.3b)', (_, isEnded) => {
  it('columns: place, player, last games, W–L, Win % (T12.2) and +/−', () => {
    renderWith(after(singles(), ['Ana', 'Ana', 'Ben']), isEnded)
    const el = table(isEnded)
    expect(headers(el)).toEqual([copy.place, copy.player, copy.last, copy.record, copy.winRate, copy.diff])
    const [ana, ben] = rows(el)
    expect([copy.place, copy.player, copy.record, copy.winRate, copy.diff].map((c) => own(ana[c]))).toEqual(['1', 'Ana', '2–1', '67%', '+6'])
    expect([copy.place, copy.player, copy.record, copy.winRate].map((c) => own(ben[c]))).toEqual(['2', 'Ben', '1–2', '33%'])
    expect(ben[copy.diff].textContent).toContain('6')
  })

  it('the last five results: dots nobody hears, and the same in words, oldest first', () => {
    // Seven games: Ana's first two (won, lost) are too old to show.
    renderWith(after(singles(), ['Ana', 'Ben', 'Ana', 'Ana', 'Ben', 'Ben', 'Ana']), isEnded)
    const el = table(isEnded)
    for (const [name, record, words] of [
      ['Ana', '4–3', 'Won, won, lost, lost, won'],
      ['Ben', '3–4', 'Lost, lost, won, won, lost'],
    ]) {
      const r = row(el, name)
      expect(own(r[copy.record]), name).toBe(record)
      expect(spoken(r[copy.last]), name).toBe(words)
      expect(r[copy.last].querySelector('[aria-hidden="true"]'), `${name}'s dots`).not.toBeNull()
    }
  })

  it('a player with no result yet has none, and a game with no score isn’t one', () => {
    // Ana beat Ben, then Cy and Dee's game had no score.
    renderWith(after(singles(['Ana', 'Ben', 'Cy', 'Dee']), ['Ana', null]), isEnded)
    const el = table(isEnded)
    expect(spoken(row(el, 'Ana')[copy.last])).toBe(copy.recent(['W']))
    for (const name of ['Cy', 'Dee']) {
      expect(own(row(el, name)[copy.record]), name).toBe('0–0')
      expect(spoken(row(el, name)[copy.last]), name).not.toMatch(/won|lost/i)
    }
  })

  it('Winner only: the same, with no +/−', () => {
    renderWith(after(singles(undefined, 'winner'), ['Ben', 'Ana', 'Ben']), isEnded)
    const el = table(isEnded)
    expect(headers(el)).toEqual([copy.place, copy.player, copy.last, copy.record, copy.winRate])
    expect(own(row(el, 'Ben')[copy.record])).toBe('2–1')
    expect(spoken(row(el, 'Ben')[copy.last])).toBe('Won, lost, won')
  })

  it('each player’s name is a button for their card, and the only button in the row', () => {
    renderWith(after(singles(['Ana', 'Ben', 'Cy']), ['Ana']), isEnded)
    for (const r of rows(table(isEnded))) {
      const name = r[copy.player].textContent!.trim()
      const button = within(r[copy.player] as HTMLElement).getByRole('button', { name: share.cardButtonFor(name) })
      expect(within(button.closest('tr')!).getAllByRole('button')).toEqual([button])
    }
  })

  it('40 players: every one is listed, in the engine’s order', () => {
    const names = Array.from({ length: 40 }, (_x, i) => `Player ${i + 1}`)
    let s = fillCourts(createSession({ format: 'fair', courts: 4, names }))
    for (const g of s.games) s = recordScore(s, g.id, 7, 11)
    s = fillCourts(s)
    renderWith(s, isEnded)
    expect(rows(table(isEnded)).map((r) => r[copy.player].textContent!.trim())).toEqual(standingsOf(s).map((r) => r.name))
  })
})

// ---------- around the table ----------

describe('around the standings (T10.3b, T10.6b)', () => {
  it('on the board, Share standings and the tip are above the table', () => {
    renderWith(after(singles(), ['Ana']))
    const el = table()
    const shareButton = within(region()).getByRole('button', { name: share.button })
    expect(shareButton).toBeEnabled()
    for (const above of [shareButton, within(region()).getByText(copy.tip)]) {
      expect(above.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('once ended, the recap has Share standings, and the table only in its sheet', () => {
    renderWith(after(singles(), ['Ana']), true)
    expect(within(recap()).getByRole('button', { name: share.button })).toBeEnabled()
    expect(screen.queryByRole('table')).toBeNull()
    expect(table(true)).toBeInTheDocument()
  })

  it('no scores yet on the board: says so, with no table and no tip, and nothing to share', () => {
    // One game ended with no score, which is still no score.
    renderWith(after(singles(), [null]))
    const el = within(region())
    expect(el.getByText(copy.empty)).toBeInTheDocument()
    expect(el.queryByRole('table')).toBeNull()
    expect(copy.tip).toBe('Tap a player for their card.')
    expect(el.queryByText(copy.tip)).toBeNull()
    expect(el.getByRole('button', { name: share.button })).toBeDisabled()
  })

  it('ended with no scores: the recap says so, with no table and no tip, and nothing to share', () => {
    renderWith(after(singles(), [null]), true)
    expect(recap()).toHaveTextContent(paddleStack.recap.noGames)
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText(copy.tip)).toBeNull()
    expect(within(recap()).getByRole('button', { name: share.button })).toBeDisabled()
  })
})
