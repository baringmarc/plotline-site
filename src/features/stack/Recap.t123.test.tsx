// T12.3 More about each player: the recap (TASKS.md Milestone 12, the user's calls, 2026-12-30; SPEC §4 "Session recap").
// Do: "a player's own page gets Average points, Best partner and Best win streak. The page is the one behind their name in
// the recap (Find your name) … Not in the standings table and not on the share cards."
//
// Plan names: `MyStats` (a `dl`) in the sheet Find your name opens; copy `myStats`. How each stat reads and is left out is
// in live/MyStats.t123.test.tsx, what it's worked out from in recapData.t123.test.ts, and the same numbers on the player's
// phone in live/PlayerView.t123.test.tsx.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { paddleStack } from '../../config/site'
import { Recap } from './Recap'
import type { Game, Session, Team } from './types'

/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const copy = () => paddleStack.myStats
const labels = () => [copy().average, copy().partner, copy().streak]
const { recap, ended } = paddleStack

// ---------- helpers ----------

type Result = [number, number] | 'A' | 'B' | 'skipped' | 'cancelled'
type Row = [teamA: string[], teamB: string[], result: Result]

/** An ended session with exactly these games; a player's id is their name. */
function sessionOf(names: string[], rows: Row[], over: Partial<Session> & { removed?: string[] } = {}): Session {
  const { removed = [], ...more } = over
  const players = names.map((name) => ({ id: name, name, status: removed.includes(name) ? ('removed' as const) : ('waiting' as const) }))
  const games = rows.map(([a, b, result], i): Game => {
    const game = { id: `g${i + 1}`, court: 1, teamA: a as Team, teamB: b as Team }
    if (result === 'A' || result === 'B') return { ...game, status: 'scored', winner: result }
    if (typeof result === 'string') return { ...game, status: result }
    return { ...game, status: 'scored', scoreA: result[0], scoreB: result[1] }
  })
  return {
    title: 'Friday night',
    play: rows.some(([a]) => a.length === 2) ? 'doubles' : 'singles',
    format: 'fair',
    courts: 1,
    players,
    line: players.filter((p) => p.status === 'waiting').map((p) => p.id),
    games,
    ...more,
  }
}
/** Ana & Ben beat Cy & Dee 11–5, lose 7–11 to Eli & Fay, then beat Cy & Dee 11–8 and Eli & Fay 11–9. */
const doubles = (over: Parameters<typeof sessionOf>[2] = {}) =>
  sessionOf(
    ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay'],
    [
      [['Ana', 'Ben'], ['Cy', 'Dee'], [11, 5]],
      [['Eli', 'Fay'], ['Ana', 'Ben'], [11, 7]],
      [['Ana', 'Ben'], ['Cy', 'Dee'], [11, 8]],
      [['Cy', 'Dee'], ['Ana', 'Ben'], 'skipped'],
      [['Eli', 'Fay'], ['Ana', 'Ben'], [9, 11]],
    ],
    over,
  )

const show = (session: Session) => render(<Recap session={session} date={new Date(2026, 11, 30, 21, 15)} />)
/** Finds a name in the recap and opens their sheet. */
async function openPlayer(session: Session, name: string) {
  const user = userEvent.setup()
  show(session)
  await user.type(screen.getByRole('searchbox', { name: recap.find }), `${name}{Enter}`)
  return screen.getByRole('dialog', { name })
}
const text = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim()
/** The stats in a sheet, as they read. */
function statsIn(el: HTMLElement): [label: string, value: string][] {
  const values = [...el.querySelectorAll('dd')].map(text)
  const terms = [...el.querySelectorAll('dt')].map(text)
  expect(values).toHaveLength(terms.length)
  return terms.map((t, i) => [t, values[i]])
}

// ---------- a player's sheet ----------

describe('a player’s own sheet in the recap: their stats (T12.3)', () => {
  it('has their average points, best partner and best win streak, beside their games', async () => {
    // 40 and 33 points over 4 games; a win, a loss, then two wins with a skipped game between them.
    const sheet = await openPlayer(doubles(), 'Ana')
    expect(statsIn(sheet)).toEqual([
      [copy().average, copy().averageOf(10, 8.3)],
      [copy().partner, copy().together('Ben', 3, 1)],
      [copy().streak, recap.inARow(2)],
    ])
    expect(within(sheet).getAllByRole('listitem')).toHaveLength(4)
  })

  it('they are the player’s who was opened, not the winner’s', async () => {
    // Eli & Fay: 11–7 and 9–11. No best partner at 1–1, and one win is no streak.
    const sheet = await openPlayer(doubles(), 'Eli')
    expect(statsIn(sheet)).toEqual([[copy().average, copy().averageOf(10, 9)]])
  })

  it('a partner who was removed isn’t named', async () => {
    const sheet = await openPlayer(doubles({ removed: ['Ben'] }), 'Ana')
    expect(statsIn(sheet)).toEqual([
      [copy().average, copy().averageOf(10, 8.3)],
      [copy().streak, recap.inARow(2)],
    ])
  })

  it('singles, Winner only: the streak alone', async () => {
    const sheet = await openPlayer(sessionOf(['Ana', 'Ben', 'Cy'], [[['Ana'], ['Ben'], 'A'], [['Cy'], ['Ana'], 'B']], { scoring: 'winner' }), 'Ana')
    expect(statsIn(sheet)).toEqual([[copy().streak, recap.inARow(2)]])
  })

  it('a player with no scored game has none, and no empty list', async () => {
    const session = sessionOf(['Ana', 'Ben', 'Cy'], [[['Ana'], ['Ben'], [11, 5]], [['Cy'], ['Ana'], 'skipped']])
    const sheet = await openPlayer(session, 'Cy')
    expect(sheet.querySelector('dl')).toBeNull()
    for (const label of labels()) expect(sheet).not.toHaveTextContent(label)
    expect(sheet).not.toHaveTextContent(/undefined|null|NaN/)
  })
})

describe('the recap without a name opened (T12.3)', () => {
  it('has none of them, nor does the standings table', async () => {
    const user = userEvent.setup()
    show(doubles())
    const page = screen.getByRole('region', { name: ended.title })
    for (const label of labels()) expect(page).not.toHaveTextContent(label)
    await user.click(within(page).getByRole('button', { name: recap.standings }))
    const standings = screen.getByRole('dialog', { name: recap.standings })
    expect(within(standings).getByRole('table')).toBeInTheDocument()
    for (const label of labels()) expect(standings).not.toHaveTextContent(label)
  })
})
