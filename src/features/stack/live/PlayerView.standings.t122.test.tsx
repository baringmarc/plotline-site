// T12.2 Win % in the standings: a player's phone (TASKS.md Milestone 12, the user's calls, 2026-12-30; SPEC §4 "Live
// stacks"). Do: "Win %, wins out of scored games as a whole percent, "—" with none, in the full standings: the board, a
// player's phone and the recap." Acceptance: "the table's three places; a screen reader hears "Win %" with its number at
// both widths"; Points and Winner only.
//
// The phone works the standings out from the snapshot (`sessionFromSnapshot`), in the sheet `viewer.fullStandings` opens
// and, once ended, in the recap's `recap.standings`. Win % is in the page twice, as on the board: a column of its own
// (`st-rate-col`) and under W–L (`st-rate-under`, with `standings.winRate` for screen readers only). Which of the two
// shows, by the table's width, is in ../StackPage.standings.t122.test.tsx.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import type { Game, Session } from '../types'
import type { LiveStackView } from './api'
import { PlayerView } from './PlayerView'
import { buildSnapshot } from './snapshot'
import type { ViewerState } from './viewer'

const useLiveViewer = vi.fn<(code: string) => ViewerState>()
vi.mock('./useLiveViewer', () => ({ useLiveViewer: (code: string) => useLiveViewer(code) }))

const { standings: st, viewer, recap, ended } = paddleStack

beforeEach(() => {
  useLiveViewer.mockReset()
})

// ---------- the live stack ----------

type Result = 'A' | 'B' | 'skipped' | 'playing'

/** Singles games between named players; in a Points session the winner's score is 11, the loser's 5. */
function sessionOf(results: [a: string, b: string, result: Result][], scoring?: 'winner'): Session {
  const names = ['Ana', 'Ben', 'Cy', 'Dee', 'Eve']
  const games = results.map(([a, b, result], i): Game => {
    const game = { id: `g${i + 1}`, court: 1, teamA: [a] as [string], teamB: [b] as [string] }
    if (result !== 'A' && result !== 'B') return { ...game, status: result }
    if (scoring) return { ...game, status: 'scored', winner: result }
    return { ...game, status: 'scored', scoreA: result === 'A' ? 11 : 5, scoreB: result === 'A' ? 5 : 11 }
  })
  const on = results.filter(([, , r]) => r === 'playing').flatMap(([a, b]) => [a, b])
  const players = names.map((name) => ({ id: name, name, status: on.includes(name) ? ('playing' as const) : ('waiting' as const) }))
  return { title: 'Friday Open Play', play: 'singles', format: 'fair', courts: 1, players, line: names.filter((n) => !on.includes(n)), games, ...(scoring ? { scoring } : {}) }
}
/** Ana wins 3 of 3, Ben 2, Cy 1 and Dee none; Ana and Ben also had a game with no score. Eve hasn't played. */
const ROUND: [string, string, Result][] = [
  ['Ana', 'Ben', 'A'],
  ['Cy', 'Ana', 'B'],
  ['Ana', 'Ben', 'skipped'],
  ['Ana', 'Dee', 'A'],
  ['Ben', 'Cy', 'A'],
  ['Dee', 'Ben', 'B'],
  ['Cy', 'Dee', 'A'],
]
const PERCENTS = { Ana: '100%', Ben: '67%', Cy: '33%', Dee: '0%', Eve: '—' }

const ready = (s: Session, over: Partial<LiveStackView> = {}): ViewerState => ({
  kind: 'ready',
  view: { title: s.title, courts: s.courts, snapshot: buildSnapshot(s), version: 5, ended: false, expiresAt: '2026-12-31T12:00:00Z', venue: null, ...over },
  mode: 'live',
  updatedAt: new Date('2026-12-30T04:30:00Z'),
})
const tree = () => (
  <MemoryRouter initialEntries={['/paddle-stack/live/CODE123']}>
    <Routes>
      <Route path="paddle-stack/live/:code" element={<PlayerView />} />
    </Routes>
  </MemoryRouter>
)
/** Opens the page and its Full standings: the live board's sheet, or the recap's once ended. */
function open(s: Session, isEnded = false) {
  useLiveViewer.mockReturnValue(ready(s, { ended: isEnded }))
  const page = render(tree())
  if (isEnded) fireEvent.click(within(screen.getByRole('region', { name: ended.title })).getByRole('button', { name: recap.standings }))
  else fireEvent.click(screen.getByRole('button', { name: viewer.fullStandings }))
  return page
}
const table = () => within(screen.getByRole('dialog')).getByRole('table')

// ---------- reading it ----------

const text = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim()
/** A cell's text without the parts with this selector. */
function without(el: Element, selector: string): string {
  const clone = el.cloneNode(true) as Element
  clone.querySelectorAll(selector).forEach((x) => x.remove())
  return text(clone)
}
/** By player: the W–L, the Win % in its own column, and what a screen reader gets from the one under W–L. */
function rates(): Record<string, [record: string, column: string, under: string]> {
  return Object.fromEntries(
    [...table().querySelectorAll('tbody tr')].map((r) => {
      const [, name, , record, column] = r.querySelectorAll('td, th')
      expect(column, `${text(name)}: the column after W–L`).toHaveClass('st-rate-col')
      const under = record.querySelectorAll('.st-rate-under')
      expect(under, `${text(name)}: under W–L`).toHaveLength(1)
      return [text(name), [without(record, '.st-rate-under'), text(column), without(under[0], '[aria-hidden="true"]').replaceAll(' ', '')]]
    }),
  )
}
const heard = (percent: string) => `${st.winRate}${percent}`.replaceAll(' ', '')

describe.each([
  ['while live', false],
  ['once ended, in the recap', true],
] as const)('Win % on a player’s phone, %s (T12.2)', (_, isEnded) => {
  it.each([
    ['Points', undefined],
    ['Winner only', 'winner'],
  ] as const)('%s: 0, 1, 2 and 3 wins of 3, and "—" with no scored game', (_, scoring) => {
    open(sessionOf(ROUND, scoring), isEnded)
    const columns = [st.place, st.player, st.last, st.record, st.winRate, ...(scoring ? [] : [st.diff])]
    expect(within(table()).getAllByRole('columnheader').map((h) => without(h, '.st-rate-under'))).toEqual(columns)
    expect(rates()).toEqual({
      Ana: ['3–0', PERCENTS.Ana, heard(PERCENTS.Ana)],
      Ben: ['2–1', PERCENTS.Ben, heard(PERCENTS.Ben)],
      Cy: ['1–2', PERCENTS.Cy, heard(PERCENTS.Cy)],
      Dee: ['0–3', PERCENTS.Dee, heard(PERCENTS.Dee)],
      Eve: ['0–0', PERCENTS.Eve, heard(PERCENTS.Eve)],
    })
    // Only the number is on screen under W–L; the words are for screen readers.
    for (const under of table().querySelectorAll('tbody .st-rate-under')) expect(Object.values(PERCENTS)).toContain(without(under, '.sr-only'))
  })
})

describe('Win % on a player’s phone moves with the board (T12.2)', () => {
  it('a new score changes it in the open sheet', () => {
    const { rerender } = open(sessionOf([['Ana', 'Ben', 'A'], ['Ana', 'Cy', 'playing']]))
    expect(rates()).toMatchObject({ Ana: ['1–0', '100%', heard('100%')], Cy: ['0–0', '—', heard('—')] })
    useLiveViewer.mockReturnValue(ready(sessionOf([['Ana', 'Ben', 'A'], ['Ana', 'Cy', 'B']]), { version: 6 }))
    rerender(tree())
    expect(rates()).toMatchObject({ Ana: ['1–1', '50%', heard('50%')], Cy: ['1–0', '100%', heard('100%')] })
  })
})
