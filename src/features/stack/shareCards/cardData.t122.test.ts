// T12.2 Win % on the standings card: the data (TASKS.md Milestone 12, the user's calls, 2026-12-30; SPEC §4 "Share cards").
// Do: "beside W–L in the rows, and with the place on the top three's paddles … Where the rows need two columns (from 20
// players on a story, 17 on a post) they stay as they are today: W–L and +/−, no Win %." My choices: "When a list takes
// more than one image, the rows on all of them have the same columns. In a Winner only session there is no +/−, so
// two-column rows show Win % in its place. One function works the percentage out for the table, the player card and the
// standings card." Acceptance: "0, 1, 2 and 3 of 3 wins (67% rounded), no games, a tie, Points and Winner only; … the card
// with 3, 16, 17, 19, 20, 40 and 70 players on both sizes (… the right columns)".
//
// Plan names: `GroupCardRow.winRate: number | null` (null with no scored game), on the podium and in the rows;
// `GroupCardData.rates?: boolean`, true when the rows have a Win % column, the same on every image of one list; absent
// counts as false. A card with no rows (three players) may say either. The drawing is in drawCard.group.t122.test.ts.
import { describe, expect, it } from 'vitest'
import type { Game, Session } from '../types'
import { groupCardPages, playerCardData, type CardSize, type GroupCardData } from './cardData'

const DATE = new Date('2026-12-30T04:00:00Z')
const SIZES: CardSize[] = ['story', 'post']
type Scoring = 'winner' | undefined
const SCORINGS: [string, Scoring][] = [
  ['Points', undefined],
  ['Winner only', 'winner'],
]
type Result = 'A' | 'B' | 'skipped'

/** Singles games between named players; in a Points session the winner's score is 11, the loser's 5. */
function sessionOf(names: string[], results: [a: string, b: string, result: Result][], scoring: Scoring): Session {
  const games = results.map(([a, b, result], i): Game => {
    const game = { id: `g${i + 1}`, court: 1, teamA: [a] as [string], teamB: [b] as [string] }
    if (result === 'skipped') return { ...game, status: result }
    if (scoring) return { ...game, status: 'scored', winner: result }
    return { ...game, status: 'scored', scoreA: result === 'A' ? 11 : 5, scoreB: result === 'A' ? 5 : 11 }
  })
  const players = names.map((name) => ({ id: name, name, status: 'waiting' as const }))
  return { title: '', play: 'singles', format: 'fair', courts: 1, players, line: [...names], games, ...(scoring ? { scoring } : {}) }
}
/** `n` players; each beats the next one, so everybody has played and there are few games. */
function crowd(n: number, scoring?: Scoring): Session {
  const names = Array.from({ length: n }, (_, i) => `Player ${i + 1}`)
  return sessionOf(names, names.slice(1).map((name, i) => [names[i], name, 'A']), scoring)
}
const pagesOf = (s: Session, size: CardSize) => groupCardPages(s, { date: DATE, size })
/** Everyone on the images: the podium, then the rows. */
const everyone = (pages: GroupCardData[]) => pages.flatMap((p) => [...p.podium, ...p.rows])

// ---------- each row's Win % ----------

describe.each(SCORINGS)('GroupCardRow.winRate (T12.2), %s', (_, scoring) => {
  /** Ana wins 3 of 3, Ben 2, Cy 1 and Dee none; Ana and Ben also had a game with no score. Eve hasn't played. */
  const five = () =>
    sessionOf(
      ['Ana', 'Ben', 'Cy', 'Dee', 'Eve'],
      [
        ['Ana', 'Ben', 'A'],
        ['Cy', 'Ana', 'B'],
        ['Ana', 'Ben', 'skipped'],
        ['Ana', 'Dee', 'A'],
        ['Ben', 'Cy', 'A'],
        ['Dee', 'Ben', 'B'],
        ['Cy', 'Dee', 'A'],
      ],
      scoring,
    )

  it('is a whole percent on the podium and in the rows, and null for a player with no scored game', () => {
    for (const size of SIZES) {
      const [page] = pagesOf(five(), size)
      expect(page.podium.map((r) => [r.name, r.winRate]), size).toEqual([
        ['Ana', 100],
        ['Ben', 67],
        ['Cy', 33],
      ])
      expect(Object.fromEntries(page.rows.map((r) => [r.name, r.winRate])), size).toEqual({ Dee: 0, Eve: null })
    }
  })

  it('is the one on the player’s own card', () => {
    for (const s of [five(), crowd(24, scoring)]) {
      for (const r of everyone(pagesOf(s, 'post'))) {
        expect(r, r.name).toHaveProperty('winRate', playerCardData(s, r.name, { date: DATE })!.winRate)
      }
    }
  })

  it('is the same for players who tie', () => {
    // Ana and Ben each beat Cy.
    const [page] = pagesOf(sessionOf(['Ana', 'Ben', 'Cy'], [['Ana', 'Cy', 'A'], ['Cy', 'Ben', 'B']], scoring), 'story')
    expect(page.podium.map((r) => [r.place, r.name, r.winRate])).toEqual([
      [1, 'Ana', 100],
      [1, 'Ben', 100],
      [3, 'Cy', 0],
    ])
  })

  it('doesn’t change the order: 6–4 stands above 5–0', () => {
    const s = sessionOf(
      ['Ana', 'Ben', 'Cy', 'Dee'],
      [
        ...Array.from({ length: 5 }, (): [string, string, Result] => ['Ben', 'Dee', 'A']),
        ...Array.from({ length: 10 }, (_, i): [string, string, Result] => ['Ana', 'Cy', i < 6 ? 'A' : 'B']),
      ],
      scoring,
    )
    expect(everyone(pagesOf(s, 'post')).map((r) => [r.place, r.name, r.record, r.winRate])).toEqual([
      [1, 'Ana', '6–4', 60],
      [2, 'Ben', '5–0', 100],
      [3, 'Cy', '4–6', 40],
      [4, 'Dee', '0–5', 0],
    ])
  })
})

// ---------- which cards have the column ----------

describe('GroupCardData.rates (T12.2)', () => {
  /** On every image; absent counts as false. */
  const rates = (s: Session, size: CardSize) => pagesOf(s, size).map((p) => p.rates ?? false)

  it.each([
    ['story', 16, true],
    ['story', 17, true],
    ['story', 19, true],
    ['story', 20, false],
    ['story', 40, false],
    ['story', 70, false],
    ['post', 16, true],
    ['post', 17, false],
    ['post', 19, false],
    ['post', 20, false],
    ['post', 40, false],
    ['post', 70, false],
  ] as const)('%s, %i players: Win % in the rows of a Points session: %s; of a Winner only one, always', (size, n, one) => {
    for (const scoring of [undefined, 'winner'] as const) {
      const s = crowd(n, scoring)
      const pages = pagesOf(s, size)
      expect(pages[0].columns, `${n} players: columns of rows`).toBe(one ? 1 : 2)
      expect(rates(s, size), scoring ?? 'points').toEqual(pages.map(() => one || scoring === 'winner'))
    }
  })

  it('Points: a short last image has no Win % either, as the images before it have none', () => {
    // 40 on a post: the podium and two full columns, then one short column.
    const pages = pagesOf(crowd(40), 'post')
    expect(pages.map((p) => p.columns)).toEqual([2, 1])
    expect(pages.map((p) => p.rates ?? false)).toEqual([false, false])
    expect(pagesOf(crowd(40, 'winner'), 'post').map((p) => p.rates)).toEqual([true, true])
  })

  it('counts the players on the card, not those who left', () => {
    for (const [size, most] of [
      ['story', 19],
      ['post', 16],
    ] as const) {
      const s = crowd(most + 1)
      expect(rates(s, size), `${size}, ${most + 1} players`).toEqual([false])
      s.players[most] = { ...s.players[most], status: 'removed' }
      expect(rates(s, size), `${size}, one of them removed`).toEqual([true])
    }
  })

  it('before the first score, with no podium: a list in one column has it, with no numbers yet', () => {
    for (const size of SIZES) {
      const names = Array.from({ length: 12 }, (_, i) => `Player ${i + 1}`)
      const [page] = pagesOf(sessionOf(names, [], undefined), size)
      expect([page.podium.length, page.columns, page.rates]).toEqual([0, 1, true])
      expect(page.rows.map((r) => r.winRate)).toEqual(names.map(() => null))
    }
  })
})
