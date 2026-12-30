// T10.6b Session recap: what it shows (TASKS.md Milestone 10, T10.6b; SPEC §4 "Player view", "Standings").
// Do: "date, players, games and courts; the top three as a podium of paddles; Highlights …; Find your name; Full
// standings; All games (winner, score, court); and Share."
//
// Plan names: `Recap({ session, date, children })`, `date` a Date shown as a day in the phone's own time zone; a region
// and h2 `ended.title`; `recap.summary(date, players, games, courts)`; the podium a list, each with name, W–L and
// `recap.place(n)`; `recap.noGames`; a searchbox `recap.find` with the matches as buttons, `recap.found(n)` as a status
// and Enter for the only match; a player's sheet with `recap.playerNote(place, won, lost)`, `MyGamesList` and
// `recap.card`; a region `recap.highlights`; sheets `recap.standings` and `recap.games`; `share.button` for the group card.
// What the podium, games and highlights hold is in recapData.t106b.test.ts; the two pages are in
// StackPage.recap.t106b.test.tsx and live/PlayerView.recap.t106b.test.tsx. The courts counted are the open ones (T10.8).
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { Recap } from './Recap'
import type { Game, Session, Team } from './types'

vi.mock('./shareCards/ShareCardDialog', () => ({
  ShareCardDialog: ({ playerId, onClose }: { playerId?: string; onClose: () => void }) => (
    <div role="dialog" aria-label="Share a card (mock)" data-player-id={playerId ?? 'group'}>
      <button type="button" onClick={onClose}>
        Close mock card
      </button>
    </div>
  ),
}))

const { share, standings: st, ended, viewer } = paddleStack
/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const copy = () => paddleStack.recap

// ---------- helpers ----------

type Result = [number, number] | 'A' | 'B' | 'skipped' | 'playing'
type Row = [teamA: string[], teamB: string[], result: Result, court?: number]
const SIX = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay']
/** Long names, as organizers type them. */
const LONG = ['Maria Consolacion dela Cruz Villanueva', 'Juan Miguel delos Santos Reyes', 'Jose Antonio de Guzman Magsaysay', 'Ana Liza Mercado San Agustin']

const idIn = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id

/** An ended session with exactly these games, in the order they went on court. */
function sessionOf(names: string[], rows: Row[], over: Partial<Session> & { removed?: string[] } = {}): Session {
  const { removed = [], ...more } = over
  const id = (name: string) => `p${names.indexOf(name) + 1}`
  const players = names.map((name) => ({ id: id(name), name, status: removed.includes(name) ? ('removed' as const) : ('waiting' as const) }))
  const games = rows.map(([a, b, result, court = 1], i): Game => {
    const game = { id: `g${i + 1}`, court, teamA: a.map(id) as Team, teamB: b.map(id) as Team }
    if (result === 'A' || result === 'B') return { ...game, status: 'scored', winner: result }
    if (typeof result === 'string') return { ...game, status: result }
    return { ...game, status: 'scored', scoreA: result[0], scoreB: result[1] }
  })
  return {
    title: 'Friday night',
    play: rows.some(([a]) => a.length === 2) ? 'doubles' : 'singles',
    format: 'fair',
    courts: 2,
    players,
    line: players.filter((p) => p.status === 'waiting').map((p) => p.id),
    games,
    ...more,
  }
}

/** Doubles on two courts: Ana & Ben 2–0 (11–5, 11–4), Cy & Dee 1–1, Eli & Fay 0–2, the last one 9–11. */
const doubles = (over: Parameters<typeof sessionOf>[2] = {}) =>
  sessionOf(
    SIX,
    [
      [['Ana', 'Ben'], ['Cy', 'Dee'], [11, 5], 1],
      [['Eli', 'Fay'], ['Ana', 'Ben'], [4, 11], 2],
      [['Eli', 'Fay'], ['Cy', 'Dee'], [9, 11], 1],
    ],
    over,
  )
/** Singles: Ana 2–0, Ben 1–1, Cy 0–2, Winner only. */
const singlesWinnerOnly = () => sessionOf(['Ana', 'Ben', 'Cy'], [[['Ana'], ['Ben'], 'A'], [['Cy'], ['Ana'], 'B'], [['Ben'], ['Cy'], 'A']], { scoring: 'winner' })

const EVENING = new Date(2026, 11, 23, 21, 15)
const show = (session: Session, children?: React.ReactNode, date = EVENING) => render(<Recap session={session} date={date}>{children}</Recap>)

const region = () => screen.getByRole('region', { name: ended.title })
const button = (name: string) => within(region()).getByRole('button', { name })
const highlightsRegion = () => screen.queryByRole('region', { name: copy().highlights })
const dialog = (name: string) => screen.getByRole('dialog', { name })
const card = () => screen.queryByRole('dialog', { name: 'Share a card (mock)' })

/** The podium's items, or [] when there is no podium. */
function podiumItems(): HTMLElement[] {
  const list = within(region()).queryAllByRole('list').find((l) => l.textContent!.includes(copy().place(1)))
  return list ? within(list).getAllByRole('listitem') : []
}
const onPodium = (name: string) => podiumItems().find((li) => li.textContent!.includes(name))!

const box = () => within(region()).getByRole('searchbox', { name: copy().find })
/** The players offered for what's typed: the longest player name in each button's own name. */
function offered(s: Session): string[] {
  const names = s.players.map((p) => p.name).sort((a, b) => b.length - a.length)
  return within(region())
    .queryAllByRole('button')
    .flatMap((b) => names.find((n) => b.textContent!.includes(n)) ?? [])
    .sort()
}
const statuses = () => within(region()).queryAllByRole('status').map((el) => el.textContent!.trim())
/** The entries that name both sides of a game in the open sheet of games, one a game. */
const gameEntries = () => {
  const el = within(dialog(copy().games))
  return [...el.queryAllByRole('listitem'), ...el.queryAllByRole('row')].filter((x) => /beat/i.test(x.textContent!))
}
/** The column headers, without the Win % under W–L (T12.2; StackPage.standings.t122.test.tsx has it). */
const headers = (el: HTMLElement) =>
  within(el)
    .getAllByRole('columnheader')
    .map((h) => {
      const clone = h.cloneNode(true) as Element
      clone.querySelectorAll('.st-rate-under').forEach((x) => x.remove())
      return clone.textContent!.trim()
    })

// ---------- the top ----------

describe('the recap’s top (T10.6b)', () => {
  it('is a region with an h2, "Final standings"', () => {
    show(doubles())
    expect(within(region()).getByRole('heading', { level: 2, name: ended.title })).toBeInTheDocument()
  })

  it('says the day, the players, the games and the courts', () => {
    show(doubles())
    const parts = copy().summary('|', 6, 3, 2).split('|').map((part) => part.trim()).filter(Boolean)
    expect(parts.length).toBeGreaterThan(0)
    for (const part of parts) expect(region()).toHaveTextContent(part)
    expect(region()).toHaveTextContent(/(?<!\d)23(?!\d)/)
    expect(region()).toHaveTextContent(/Dec/)
  })

  it('counts the courts that are open, not the highest number: Court 1 of 3 closed is 2 courts (T10.8)', () => {
    const { unmount } = show(doubles({ courts: 3, closed: [1] }))
    expect(region()).toHaveTextContent('2 courts')
    expect(region()).not.toHaveTextContent('3 courts')
    unmount()
    show(doubles({ courts: 3, closed: [1, 2] }))
    expect(region()).toHaveTextContent(/(?<!\d)1 court(?!s)/)
  })

  it('has its page’s own part inside', () => {
    show(doubles(), <button type="button">Again</button>)
    expect(button('Again')).toBeInTheDocument()
  })
})

// ---------- the podium ----------

describe('the podium (T10.6b)', () => {
  it('names the top three, each with their place and W–L', () => {
    // Singles: Ana 3–0, Ben 2–1, Cy 1–2, Dee 0–3.
    show(
      sessionOf(['Ana', 'Ben', 'Cy', 'Dee'], [
        [['Ana'], ['Ben'], [11, 5]],
        [['Cy'], ['Ana'], [5, 11]],
        [['Ana'], ['Dee'], [11, 5]],
        [['Ben'], ['Cy'], [11, 5]],
        [['Dee'], ['Ben'], [5, 11]],
        [['Cy'], ['Dee'], [11, 5]],
      ]),
    )
    expect(podiumItems()).toHaveLength(3)
    for (const [name, place, record] of [['Ana', 1, '3–0'], ['Ben', 2, '2–1'], ['Cy', 3, '1–2']] as const) {
      expect(onPodium(name), name).toHaveTextContent(copy().place(place))
      expect(onPodium(name), name).toHaveTextContent(record)
    }
  })

  it('players who tie are all there, with the same place', () => {
    // Winner only doubles: Ana and Ben 1–0 share 1st; Cy and Dee 0–1 share 3rd.
    show(sessionOf(SIX, [[['Ana', 'Ben'], ['Cy', 'Dee'], 'A']], { scoring: 'winner' }))
    expect(podiumItems()).toHaveLength(4)
    for (const [name, place, record] of [['Ana', 1, '1–0'], ['Ben', 1, '1–0'], ['Cy', 3, '0–1'], ['Dee', 3, '0–1']] as const) {
      expect(onPodium(name), name).toHaveTextContent(copy().place(place))
      expect(onPodium(name), name).toHaveTextContent(record)
    }
    expect(region()).not.toHaveTextContent(copy().place(2))
  })

  it('2 players: two places', () => {
    show(sessionOf(['Ana', 'Ben'], [[['Ana'], ['Ben'], [7, 11]]]))
    expect(podiumItems()).toHaveLength(2)
    expect(onPodium('Ben')).toHaveTextContent(copy().place(1))
    expect(onPodium('Ana')).toHaveTextContent(copy().place(2))
  })

  it('five-word names are there whole', () => {
    show(sessionOf(LONG, [[[LONG[0], LONG[1]], [LONG[2], LONG[3]], [11, 9]]]))
    for (const name of LONG) expect(onPodium(name), name).toHaveTextContent(name)
  })

  it('a removed player isn’t on it', () => {
    show(doubles({ removed: ['Ana'] }))
    expect(podiumItems().length).toBeGreaterThan(0)
    expect(onPodium('Ana')).toBeUndefined()
    expect(onPodium('Ben')).toHaveTextContent(copy().place(1))
  })
})

// ---------- no scored games ----------

describe('a session with no scored games (T10.6b)', () => {
  it.each([
    ['no games at all', []],
    ['a game with no score, and one still on court', [[['Ana', 'Ben'], ['Cy', 'Dee'], 'skipped'], [['Eli', 'Fay'], ['Ana', 'Ben'], 'playing']]],
  ] as [string, Row[]][])('%s: says so, with no podium, no highlights and nothing to share', (_, rows) => {
    show(sessionOf(SIX, rows))
    expect(region()).toHaveTextContent(copy().noGames)
    expect(podiumItems()).toEqual([])
    expect(highlightsRegion()).toBeNull()
    expect(button(share.button)).toBeDisabled()
    expect(region()).not.toHaveTextContent(/undefined|null|NaN/)
  })

  it('isn’t said once a game has a winner', () => {
    show(singlesWinnerOnly())
    expect(region()).not.toHaveTextContent(copy().noGames)
  })
})

// ---------- the highlights ----------

describe('Highlights (T10.6b)', () => {
  it('has the streak, the best pair and the closest game', () => {
    // Ana & Ben won 2 in a row together; Cy & Dee beat Eli & Fay 11–9.
    show(doubles())
    const text = highlightsRegion()!
    for (const label of [copy().streak, copy().pair, copy().closest, copy().inARow(2)]) expect(text).toHaveTextContent(label)
    expect(text).toHaveTextContent('Ana & Ben')
    expect(text).toHaveTextContent('2–0')
    expect(text).toHaveTextContent(/Cy & Dee.*beat.*Eli & Fay/i)
    expect(text).toHaveTextContent('11–9')
    expect(region()).toContainElement(text)
  })

  it('is left out when there are none', () => {
    // Winner only, and nobody won twice in a row or twice with the same partner.
    show(sessionOf(SIX, [[['Ana', 'Ben'], ['Cy', 'Dee'], 'A']], { scoring: 'winner' }))
    expect(podiumItems()).toHaveLength(4)
    expect(highlightsRegion()).toBeNull()
  })

  it('singles has no best pair', () => {
    show(sessionOf(['Ana', 'Ben', 'Cy'], [[['Ana'], ['Ben'], [11, 5]], [['Ana'], ['Cy'], [11, 10]]]))
    expect(highlightsRegion()).toHaveTextContent(copy().streak)
    expect(highlightsRegion()).toHaveTextContent(copy().closest)
    expect(highlightsRegion()).not.toHaveTextContent(copy().pair)
  })

  it('Winner only has no closest game', () => {
    show(singlesWinnerOnly())
    expect(highlightsRegion()).toHaveTextContent(copy().inARow(2))
    expect(highlightsRegion()).not.toHaveTextContent(copy().closest)
    expect(highlightsRegion()).not.toHaveTextContent(/undefined|null|NaN/)
  })

  it('nobody won 2 in a row: no streak', () => {
    show(sessionOf(SIX, [[['Ana', 'Ben'], ['Cy', 'Dee'], [11, 5]]]))
    expect(highlightsRegion()).toHaveTextContent(copy().closest)
    expect(highlightsRegion()).not.toHaveTextContent(copy().streak)
    expect(highlightsRegion()).not.toHaveTextContent(copy().pair)
  })

  /** Singles, Winner only, so the streak is the only highlight: the first `n` players each beat two others in a row. */
  const tiedStreaks = (n: number) => {
    const names = Array.from({ length: n * 3 }, (_, i) => `Player ${String(i + 1).padStart(2, '0')}`)
    const rows = names.slice(0, n).flatMap((w, i): Row[] => [[[w], [names[n + 2 * i]], 'A'], [[w], [names[n + 2 * i + 1]], 'A']])
    return { names: names.slice(0, n), session: sessionOf(names, rows, { scoring: 'winner' }) }
  }
  const named = (names: string[]) => names.filter((n) => highlightsRegion()!.textContent!.includes(n))

  it('three share the streak: all three are named', () => {
    const { names, session } = tiedStreaks(3)
    show(session)
    expect(named(names)).toEqual(names)
    expect(highlightsRegion()).not.toHaveTextContent(copy().andMore(1))
  })

  it.each([4, 13])('%i share the streak: two are named, and how many more', (n) => {
    const { names, session } = tiedStreaks(n)
    show(session)
    expect(named(names)).toHaveLength(2)
    expect(highlightsRegion()).toHaveTextContent(copy().andMore(n - 2))
  })

  it('five pairs share the best: two pairs are named, and how many more', () => {
    // Winner only. Each pair wins, loses and wins against others who play once, so nobody has a streak.
    const names = Array.from({ length: 40 }, (_, i) => `Player ${String(i + 1).padStart(2, '0')}`)
    const pairs = [0, 1, 2, 3, 4].map((i) => names.slice(2 * i, 2 * i + 2))
    const others = names.slice(10)
    const rows = pairs.flatMap((p, i): Row[] => (['A', 'B', 'A'] as const).map((r, j) => [p, others.slice(6 * i + 2 * j, 6 * i + 2 * j + 2), r]))
    show(sessionOf(names, rows, { scoring: 'winner' }))
    expect(highlightsRegion()).toHaveTextContent('2–1')
    expect(highlightsRegion()).not.toHaveTextContent(copy().streak)
    expect(named(names.slice(0, 10))).toHaveLength(4)
    expect(pairs.filter((p) => named(p).length === 2)).toHaveLength(2)
    expect(highlightsRegion()).toHaveTextContent(copy().andMore(3))
  })
})

// ---------- find your name ----------

describe('Find your name (T10.6b)', () => {
  /** 40 players: two Anas, long names, and numbered others. */
  const forty = () => {
    const names = [...LONG, 'Ana', 'Niño dela Peña', ...Array.from({ length: 34 }, (_, i) => `Player ${String(i + 1).padStart(2, '0')}`)]
    return sessionOf(names, [[[LONG[0], LONG[1]], [LONG[2], LONG[3]], [11, 9]], [['Ana', 'Niño dela Peña'], ['Player 01', 'Player 02'], [5, 11]]])
  }

  it('offers nobody until something is typed', () => {
    const s = forty()
    show(s)
    expect(box()).toHaveValue('')
    expect(offered(s)).toEqual([])
  })

  it('lists the players whose name holds the text, and says how many', async () => {
    const user = userEvent.setup()
    const s = forty()
    show(s)
    await user.type(box(), 'Player')
    expect(offered(s)).toHaveLength(34)
    expect(statuses()).toContain(copy().found(34))
    await user.clear(box())
    // In the middle of a name, and more than one word.
    await user.type(box(), 'dela Cruz')
    expect(offered(s)).toEqual([LONG[0]])
    expect(statuses()).toContain(copy().found(1))
  })

  it('takes capitals and a phone keyboard’s trailing space as they come', async () => {
    const user = userEvent.setup()
    const s = forty()
    show(s)
    await user.type(box(), 'maria ')
    expect(offered(s)).toEqual([LONG[0]])
    await user.clear(box())
    await user.type(box(), 'NIÑO')
    expect(offered(s)).toEqual(['Niño dela Peña'])
  })

  it('nobody matches: says so, and Enter opens nothing', async () => {
    const user = userEvent.setup()
    const s = forty()
    show(s)
    await user.type(box(), 'Zed{Enter}')
    expect(offered(s)).toEqual([])
    expect(statuses()).toContain(copy().found(0))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Enter opens the only match, and closing goes back to the box', async () => {
    const user = userEvent.setup()
    show(forty())
    await user.type(box(), 'delos{Enter}')
    expect(dialog(LONG[1])).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(box()).toHaveFocus()
  })

  it('Enter opens nothing while more than one matches; a tap picks one', async () => {
    const user = userEvent.setup()
    const s = forty()
    show(s)
    await user.type(box(), 'ana{Enter}')
    expect(offered(s)).toEqual(['Ana', LONG[3]])
    expect(screen.queryByRole('dialog')).toBeNull()
    const ana = within(region()).getAllByRole('button').find((b) => b.textContent!.includes('Ana') && !b.textContent!.includes(LONG[3]))!
    await user.click(ana)
    expect(dialog('Ana')).toBeInTheDocument()
  })

  it('a removed player isn’t offered', async () => {
    const user = userEvent.setup()
    const s = doubles({ removed: ['Ana'] })
    show(s)
    await user.type(box(), 'Ana')
    expect(offered(s)).toEqual([])
    expect(statuses()).toContain(copy().found(0))
  })
})

describe('a player’s own sheet (T10.6b)', () => {
  async function openPlayer(s: Session, name: string) {
    const user = userEvent.setup()
    show(s)
    await user.type(box(), `${name}{Enter}`)
    return { user, sheet: dialog(name) }
  }

  it('has their place, wins and losses, then their games with their own points first', async () => {
    // Cy: lost 5–11 to Ana & Ben, beat Eli & Fay 11–9. Ana and Ben share 1st, so Cy and Dee are 3rd.
    const { sheet } = await openPlayer(doubles(), 'Cy')
    expect(sheet).toHaveTextContent(copy().playerNote(3, 1, 1))
    const games = within(sheet).getAllByRole('listitem')
    expect(games).toHaveLength(2)
    const lost = games.find((g) => g.textContent!.includes('Ana'))!
    const won = games.find((g) => g.textContent!.includes('Eli'))!
    expect(lost).toHaveTextContent('5–11')
    expect(lost).toHaveTextContent(viewer.games.against('Ana & Ben'))
    expect(lost).toHaveTextContent(viewer.games.with('Dee'))
    expect(lost).toHaveTextContent(viewer.games.lost)
    expect(won).toHaveTextContent('11–9')
    expect(won).toHaveTextContent(viewer.games.won)
  })

  it('singles, Winner only: against whom, with no score and no partner', async () => {
    const { sheet } = await openPlayer(singlesWinnerOnly(), 'Ben')
    expect(sheet).toHaveTextContent(copy().playerNote(2, 1, 1))
    expect(within(sheet).getAllByRole('listitem')).toHaveLength(2)
    expect(sheet).toHaveTextContent(viewer.games.against('Ana'))
    expect(sheet).toHaveTextContent(viewer.games.against('Cy'))
    expect(within(sheet).getAllByRole('listitem').map((li) => li.textContent).join(' ')).not.toMatch(/undefined|null|NaN|\d/)
  })

  // Where focus goes after the card is in live/PlayerView.share.extra.test.tsx, with the real dialog.
  it('"Make this card" opens that player’s card', async () => {
    const s = doubles()
    const { user, sheet } = await openPlayer(s, 'Dee')
    await user.click(within(sheet).getByRole('button', { name: copy().card }))
    expect(card()).toHaveAttribute('data-player-id', idIn(s, 'Dee'))
    await user.click(screen.getByRole('button', { name: 'Close mock card' }))
    expect(card()).toBeNull()
  })

  it('a player who never played has a sheet too', async () => {
    const { sheet } = await openPlayer(sessionOf(['Ana', 'Ben', 'Cy'], [[['Ana'], ['Ben'], [11, 5]]]), 'Cy')
    expect(within(sheet).queryAllByRole('listitem')).toEqual([])
    expect(sheet).not.toHaveTextContent(/undefined|null|NaN/)
  })
})

// ---------- the sheets ----------

describe('Full standings (T10.6b)', () => {
  it('opens the standings in a sheet: they aren’t on the page', async () => {
    const user = userEvent.setup()
    show(doubles())
    expect(within(region()).queryByRole('table')).toBeNull()
    await user.click(button(copy().standings))
    const table = within(dialog(copy().standings)).getByRole('table')
    expect(headers(table)).toEqual([st.place, st.player, st.last, st.record, st.winRate, st.diff])
    const names = within(table).getAllByRole('button').map((b) => b.textContent!.trim())
    expect(names).toEqual(SIX)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(button(copy().standings)).toHaveFocus()
  })

  it('Winner only: no +/−', async () => {
    const user = userEvent.setup()
    show(singlesWinnerOnly())
    await user.click(button(copy().standings))
    expect(headers(dialog(copy().standings))).toEqual([st.place, st.player, st.last, st.record, st.winRate])
  })

  it('a name opens that player’s card', async () => {
    const user = userEvent.setup()
    const s = doubles()
    show(s)
    await user.click(button(copy().standings))
    await user.click(within(dialog(copy().standings)).getByRole('button', { name: share.cardButtonFor('Eli') }))
    expect(card()).toHaveAttribute('data-player-id', idIn(s, 'Eli'))
  })

  it('a removed player isn’t in them', async () => {
    const user = userEvent.setup()
    show(doubles({ removed: ['Ben'] }))
    await user.click(button(copy().standings))
    const sheet = within(dialog(copy().standings))
    expect(sheet.getAllByRole('button', { name: (n) => n.startsWith(share.cardButtonFor('')) })).toHaveLength(5)
    expect(sheet.queryByRole('button', { name: share.cardButtonFor('Ben') })).toBeNull()
  })
})

describe('All games (T10.6b)', () => {
  it('has every game: the winners, who they beat, the winner’s points first and the court', async () => {
    const user = userEvent.setup()
    show(doubles({ removed: ['Dee'] }))
    await user.click(button(copy().games))
    expect(gameEntries()).toHaveLength(3)
    for (const [winners, losers, score, court] of [
      ['Ana & Ben', 'Cy & Dee', '11–5', 1],
      ['Ana & Ben', 'Eli & Fay', '11–4', 2],
      ['Cy & Dee', 'Eli & Fay', '11–9', 1],
    ] as const) {
      const entry = gameEntries().find((el) => el.textContent!.includes(score))!
      const text = entry.textContent!
      expect(text, score).toMatch(new RegExp(`${winners}.*beat.*${losers}`, 'i'))
      expect(text, score).toContain(`${paddleStack.board.court} ${court}`)
    }
    await user.keyboard('{Escape}')
    expect(button(copy().games)).toHaveFocus()
  })

  it('leaves out games with no winner', async () => {
    const user = userEvent.setup()
    show(sessionOf(SIX, [[['Ana', 'Ben'], ['Cy', 'Dee'], 'skipped'], [['Eli', 'Fay'], ['Ana', 'Ben'], [11, 6]], [['Cy', 'Dee'], ['Eli', 'Fay'], 'playing']]))
    await user.click(button(copy().games))
    expect(gameEntries()).toHaveLength(1)
    expect(gameEntries()[0]).toHaveTextContent('11–6')
  })

  it('Winner only: no score', async () => {
    const user = userEvent.setup()
    show(singlesWinnerOnly())
    await user.click(button(copy().games))
    expect(gameEntries()).toHaveLength(3)
    for (const el of gameEntries()) {
      expect(el).toHaveTextContent(`${paddleStack.board.court} 1`)
      expect(el).not.toHaveTextContent(/undefined|null|NaN|\d+–\d*/)
    }
  })
})

// ---------- share ----------

describe('Share standings on the recap (T10.6b)', () => {
  it('opens the group card', async () => {
    const user = userEvent.setup()
    show(doubles())
    expect(card()).toBeNull()
    await user.click(button(share.button))
    expect(card()).toHaveAttribute('data-player-id', 'group')
    await user.click(screen.getByRole('button', { name: 'Close mock card' }))
    expect(card()).toBeNull()
  })
})
