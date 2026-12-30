// T12.3 More about each player: how the stats read (TASKS.md Milestone 12, the user's calls, 2026-12-30; SPEC §4
// "Session recap"). Do: "Average points ("10.2 scored, 7.8 given up"), Best partner ("Ana, 4–1 together") and Best win
// streak". My choices: "ties name up to three, then "and n more" … A stat with nothing to say is left out, with no empty
// line". Acceptance: "long names at 360 px" (here: whole, never cut; the width is the browser spec's).
//
// Plan names: `MyStats({ session, playerId })`, a `dl` with a `dt` and a `dd` for each stat, in that order; nothing at all
// when none has anything to say. Copy: `myStats`, with `recap.inARow(n)` and `recap.andMore(n)`. With more than three tied
// two are named, as in the recap's Highlights; which two isn't set, so it isn't checked. The numbers themselves are in
// ../recapData.t123.test.ts.
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { paddleStack } from '../../../config/site'
import type { Game, Session, Team } from '../types'
import { MyStats } from './MyStats'

/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const copy = () => paddleStack.myStats
const { recap } = paddleStack

// ---------- helpers ----------

type Result = [number, number] | 'A' | 'B' | 'skipped' | 'cancelled'
type Row = [teamA: string[], teamB: string[], result: Result]

const REST = ['Kit', 'Lu', 'Cy', 'Dee', 'Ben']
/** Long names, as organizers type them. */
const LONG = ['Maria Consolacion dela Cruz Villanueva', 'Juan Miguel delos Santos Reyes', 'Jose Antonio de Guzman Magsaysay', 'Ana Liza Mercado San Agustin']

/** A session with exactly these games; a player's id is their name. */
function sessionOf(rows: Row[], scoring?: 'winner'): Session {
  const names = [...new Set([...rows.flatMap(([a, b]) => [...a, ...b]), ...REST])]
  const games = rows.map(([a, b, result], i): Game => {
    const game = { id: `g${i + 1}`, court: 1, teamA: a as Team, teamB: b as Team }
    if (result === 'A' || result === 'B') return { ...game, status: 'scored', winner: result }
    if (typeof result === 'string') return { ...game, status: result }
    return { ...game, status: 'scored', scoreA: result[0], scoreB: result[1] }
  })
  const players = names.map((name) => ({ id: name, name, status: 'waiting' as const }))
  return { title: '', play: rows.some(([a]) => a.length === 2) ? 'doubles' : 'singles', format: 'fair', courts: 1, players, line: names, games, ...(scoring ? { scoring } : {}) }
}
/** Ana's games beside `mate`, against Kit and Lu, her side's points first. */
const beside = (mate: string, ...results: Result[]): Row[] => results.map((r) => [['Ana', mate], ['Kit', 'Lu'], r])
const singles = (...results: Result[]): Row[] => results.map((r) => [['Ana'], ['Kit'], r])

const text = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim()
const show = (session: Session, playerId = 'Ana') => render(<MyStats session={session} playerId={playerId} />)
/** The list as it reads: each `dt` with the `dd` after it. */
function lines(container: HTMLElement): [label: string, value: string][] {
  const parts = [...container.querySelectorAll('dl dt, dl dd')]
  expect(parts.map((el) => el.tagName)).toEqual(parts.map((_, i) => (i % 2 ? 'DD' : 'DT')))
  return parts.flatMap((el, i): [string, string][] => (i % 2 ? [] : [[text(el), text(parts[i + 1])]]))
}
const value = (container: HTMLElement, label: string) => lines(container).find(([l]) => l === label)?.[1]

// ---------- the three ----------

describe('MyStats (T12.3)', () => {
  it('has average points, best partner and best win streak, in that order', () => {
    // Ana & Ben 4–1. Points: 11–7, 11–8, 11–7, 7–11 and 11–6: 51 and 39 over 5 games.
    const { container } = show(sessionOf(beside('Ben', [11, 7], [11, 8], [11, 7], [7, 11], [11, 6])))
    expect(container.querySelectorAll('dl')).toHaveLength(1)
    expect(lines(container)).toEqual([
      [copy().average, '10.2 scored, 7.8 given up'],
      [copy().partner, 'Ben, 4–1 together'],
      [copy().streak, recap.inARow(3)],
    ])
  })

  it('a whole average has its decimal too', () => {
    const { container } = show(sessionOf(beside('Ben', [11, 7])))
    expect(value(container, copy().average)).toBe('11.0 scored, 7.0 given up')
  })
})

// ---------- left out ----------

describe('MyStats: a stat with nothing to say is left out, with no empty line (T12.3)', () => {
  const averages = (scored: number, givenUp: number) => () => [copy().average, copy().averageOf(scored, givenUp)]
  const partner = (wins: number, losses: number) => () => [copy().partner, copy().together('Ben', wins, losses)]
  const streak = (n: number) => () => [copy().streak, recap.inARow(n)]

  it.each([
    ['one game: the average alone', sessionOf(beside('Ben', [11, 7])), [averages(11, 7)]],
    ['no two wins in a row: no streak', sessionOf(beside('Ben', [11, 7], [7, 11], [11, 7])), [averages(9.7, 8.3), partner(2, 1)]],
    ['singles: no partner', sessionOf(singles([11, 7], [11, 6])), [averages(11, 6.5), streak(2)]],
    ['Winner only: no average', sessionOf(beside('Ben', 'A', 'A'), 'winner'), [partner(2, 0), streak(2)]],
    ['Winner only, singles: the streak alone', sessionOf(singles('A', 'A', 'A'), 'winner'), [streak(3)]],
    ['Winner only, no two wins in a row: the partner alone', sessionOf(beside('Ben', 'A', 'B', 'A'), 'winner'), [partner(2, 1)]],
  ])('%s', (_, session, expected) => {
    const { container } = show(session)
    expect(lines(container)).toEqual(expected.map((line) => line()))
    for (const line of container.querySelector('dl')!.children) expect(text(line)).not.toBe('')
  })

  it.each([
    ['no games', sessionOf([])],
    ['only a skipped and a cancelled game', sessionOf(beside('Ben', 'skipped', 'cancelled'))],
    ['Winner only, one win', sessionOf(beside('Ben', 'A'), 'winner')],
  ])('%s: nothing at all, not even an empty list', (_, session) => {
    expect(show(session).container).toBeEmptyDOMElement()
  })
})

// ---------- ties ----------

describe('MyStats: partners who tie (T12.3)', () => {
  /** Ana 2–0 with each of these. */
  const tied = (names: string[]) => sessionOf(names.flatMap((name) => beside(name, [11, 7], [11, 6])))
  /** Who is named, without the ", 2–0 together" after them. */
  function who(container: HTMLElement) {
    const said = value(container, copy().partner)!
    const rest = copy().together('', 2, 0)
    expect(said.endsWith(rest), said).toBe(true)
    return said.slice(0, -rest.length)
  }

  it.each([
    ['two', ['Ben', 'Cy']],
    ['three', ['Ben', 'Cy', 'Dee']],
    ['three with long names', LONG.slice(0, 3)],
  ])('%s: all named, with commas', (_, names) => {
    expect(who(show(tied(names)).container).split(', ').sort()).toEqual([...names].sort())
  })

  it.each([
    ['four', ['Ben', 'Cy', 'Dee', 'Eli']],
    ['four with long names', LONG],
    ['twelve', Array.from({ length: 12 }, (_, i) => `Player ${String(i + 1).padStart(2, '0')}`)],
  ])('%s: two named, then how many more', (_, names) => {
    const said = who(show(tied(names)).container)
    const more = ` ${recap.andMore(names.length - 2)}`
    expect(said.endsWith(more), said).toBe(true)
    const named = said.slice(0, -more.length).split(', ')
    expect(new Set(named).size).toBe(2)
    for (const name of named) expect(names).toContain(name)
  })

  it('one long name is there whole', () => {
    expect(who(show(tied([LONG[0]])).container)).toBe(LONG[0])
  })
})
