// T12.2 Win % in the standings: the organizer's board and the recap (TASKS.md Milestone 12, the user's calls, 2026-12-30;
// SPEC §4 "Standings"). Do: "Win %, wins out of scored games as a whole percent, "—" with none, in the full standings: the
// board, a player's phone and the recap." My choices: "Where the table is narrow (a phone, and the standings panel on a
// laptop), Win % stands under W–L in the same cell …; where there's room it has its own column. The table's own width
// decides, not the screen's." Acceptance: "0, 1, 2 and 3 of 3 wins (67% rounded), no games, a tie, Points and Winner only;
// the table's three places; a screen reader hears "Win %" with its number at both widths".
//
// Plan names: columns `standings.place`, `.player`, `.last`, `.record`, `.winRate`, `.diff` (none in Winner only). Win % is
// in the page twice and stack.css shows one of the two by the table's width:
// - its own column, `th` and `td` with the class `st-rate-col`;
// - under W–L, in the W–L cell, an element with the class `st-rate-under`: in a body cell `standings.winRate` for screen
//   readers only (`sr-only`), then the percent; in the header `standings.winRate`, `aria-hidden`.
// The third place, a player's phone, is in live/PlayerView.standings.t122.test.tsx. jsdom has no container queries, so
// which of the two shows is worked out from stack.css here, and looked at in the browser specs, with the real widths.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import css from '../../styles/stack.css?raw'
import { StackPage } from './StackPage'
import { saveStack } from './storage'
import type { Game, Session } from './types'

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { standings: copy, ended, recap, share } = paddleStack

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

// ---------- sessions ----------

type Result = 'A' | 'B' | 'skipped'

/** Singles games between named players; in a Points session the winner's score is 11, the loser's 5. */
function sessionOf(names: string[], results: [a: string, b: string, result: Result][], scoring?: 'winner'): Session {
  const games = results.map(([a, b, result], i): Game => {
    const game = { id: `g${i + 1}`, court: 1, teamA: [a] as [string], teamB: [b] as [string] }
    if (result === 'skipped') return { ...game, status: result }
    if (scoring) return { ...game, status: 'scored', winner: result }
    return { ...game, status: 'scored', scoreA: result === 'A' ? 11 : 5, scoreB: result === 'A' ? 5 : 11 }
  })
  const players = names.map((name) => ({ id: name, name, status: 'waiting' as const }))
  return { title: 'Friday Open Play', play: 'singles', format: 'fair', courts: 1, players, line: [...names], games, ...(scoring ? { scoring } : {}) }
}
/** Ana wins 3 of 3, Ben 2, Cy 1 and Dee none; Ana and Ben also had a game with no score. Eve hasn't played. */
const five = (scoring?: 'winner') =>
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
const PERCENTS = { Ana: '100%', Ben: '67%', Cy: '33%', Dee: '0%', Eve: '—' }
const RECORDS = { Ana: '3–0', Ben: '2–1', Cy: '1–2', Dee: '0–3', Eve: '0–0' }

// ---------- the table ----------

/** Opens the page and gives the standings table: the board's, or the one in the recap's Full standings sheet. */
function open(session: Session, isEnded: boolean): HTMLElement {
  saveStack({ session, ended: isEnded })
  render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
  if (!isEnded) return within(screen.getByRole('region', { name: copy.title })).getByRole('table')
  fireEvent.click(within(screen.getByRole('region', { name: ended.title })).getByRole('button', { name: recap.standings }))
  return within(screen.getByRole('dialog', { name: recap.standings })).getByRole('table')
}

type Width = 'narrow' | 'wide'
const OTHER: Record<Width, string> = { narrow: '.st-rate-col', wide: '.st-rate-under' }
/** The table's rows of cells as one of its widths has them, the header row first: the other Win % isn't there. */
function rowsAt(table: HTMLElement, width: Width): Element[][] {
  const clone = table.cloneNode(true) as HTMLElement
  clone.querySelectorAll(OTHER[width]).forEach((el) => el.remove())
  return [...clone.querySelectorAll('tr')].map((r) => [...r.querySelectorAll('th, td')])
}
const text = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim()
/** Without the parts with this selector. */
function without(el: Element, selector: string): Element {
  const clone = el.cloneNode(true) as Element
  clone.querySelectorAll(selector).forEach((x) => x.remove())
  return clone
}
/** What a screen reader gets from a cell. */
const heard = (el: Element) => text(without(el, '[aria-hidden="true"]'))
/** What is on screen in a cell. */
const seen = (el: Element) => text(without(el, '.sr-only'))
/** The body rows, by the player's name. */
const byName = <T,>(table: HTMLElement, width: Width, read: (cells: Element[]) => T): Record<string, T> =>
  Object.fromEntries(rowsAt(table, width).slice(1).map((cells) => [text(cells[1]), read(cells)]))

const PLACES: [string, boolean][] = [
  ['the board', false],
  ['the recap’s Full standings', true],
]
const SCORINGS = [
  ['Points', undefined],
  ['Winner only', 'winner'],
] as const

describe.each(PLACES)('Win % on %s (T12.2)', (_, isEnded) => {
  describe.each(SCORINGS)('%s', (_, scoring) => {
    it('has its own column, after W–L, when the table is wide', () => {
      const [head, ...body] = rowsAt(open(five(scoring), isEnded), 'wide')
      const columns = [copy.place, copy.player, copy.last, copy.record, copy.winRate, ...(scoring ? [] : [copy.diff])]
      expect(head.map(text)).toEqual(columns)
      expect(head.map((th) => th.classList.contains('st-rate-col'))).toEqual(columns.map((c) => c === copy.winRate))
      expect(head[4]).toHaveAttribute('scope', 'col')
      for (const cells of body) {
        expect(cells.map((td) => td.classList.contains('st-rate-col')), text(cells[1])).toEqual(columns.map((c) => c === copy.winRate))
      }
    })

    it('is under W–L, in the same cell and in the header too, when the table is narrow', () => {
      const [head, ...body] = rowsAt(open(five(scoring), isEnded), 'narrow')
      const columns = [copy.place, copy.player, copy.last, copy.record, ...(scoring ? [] : [copy.diff])]
      expect(head.map((th) => text(without(th, '.st-rate-under')))).toEqual(columns)
      for (const cells of [head, ...body]) {
        expect(cells).toHaveLength(columns.length)
        expect(cells.map((c) => c.querySelectorAll('.st-rate-under').length), text(cells[1])).toEqual(columns.map((c) => (c === copy.record ? 1 : 0)))
        // after the W–L, so it can stand under it
        expect(cells[3].lastElementChild, text(cells[1])).toHaveClass('st-rate-under')
      }
      expect(seen(head[3].querySelector('.st-rate-under')!)).toBe(copy.winRate)
    })

    it('0, 1, 2 and 3 wins of 3, and "—" for a player with no scored game, in both', () => {
      const table = open(five(scoring), isEnded)
      expect(byName(table, 'wide', (cells) => seen(cells[4]))).toEqual(PERCENTS)
      expect(byName(table, 'narrow', (cells) => seen(cells[3].querySelector('.st-rate-under')!))).toEqual(PERCENTS)
      for (const width of ['wide', 'narrow'] as const) {
        expect(byName(table, width, (cells) => text(without(cells[3], '.st-rate-under'))), width).toEqual(RECORDS)
      }
    })

    it('a screen reader hears "Win %" with its number at both widths, once', () => {
      const table = open(five(scoring), isEnded)
      // Wide: the column's header, and the number alone in the cell.
      expect(heard(rowsAt(table, 'wide')[0][4])).toBe(copy.winRate)
      expect(byName(table, 'wide', (cells) => heard(cells[4]))).toEqual(PERCENTS)
      // Narrow: the words are in the cell, for screen readers only; the header stays plain "W–L".
      expect(heard(rowsAt(table, 'narrow')[0][3])).toBe(copy.record)
      const words = byName(table, 'narrow', (cells) => [...cells[3].querySelectorAll('.st-rate-under .sr-only')].map(text))
      expect(words).toEqual(Object.fromEntries(Object.keys(PERCENTS).map((name) => [name, [copy.winRate]])))
      for (const [name, cell] of Object.entries(byName(table, 'narrow', (cells) => heard(cells[3])))) {
        const percent = PERCENTS[name as keyof typeof PERCENTS]
        // "3–0 Win % 100%"
        expect(cell.replaceAll(' ', ''), name).toBe(`${RECORDS[name as keyof typeof RECORDS]}${copy.winRate}${percent}`.replaceAll(' ', ''))
      }
    })
  })

  it('players who tie have the same place and the same Win %', () => {
    // Ana and Ben each beat Cy 11–5.
    const table = open(sessionOf(['Ana', 'Ben', 'Cy'], [['Ana', 'Cy', 'A'], ['Cy', 'Ben', 'B']]), isEnded)
    expect(byName(table, 'wide', (cells) => [seen(cells[0]), seen(cells[4])])).toEqual({ Ana: ['1', '100%'], Ben: ['1', '100%'], Cy: ['3', '0%'] })
  })

  it('doesn’t change the order: 6–4 and 60% stands above 5–0 and 100%', () => {
    const table = open(
      sessionOf(
        ['Ana', 'Ben', 'Cy', 'Dee'],
        [
          ...Array.from({ length: 5 }, (): [string, string, Result] => ['Ben', 'Dee', 'A']),
          ...Array.from({ length: 10 }, (_, i): [string, string, Result] => ['Ana', 'Cy', i < 6 ? 'A' : 'B']),
        ],
      ),
      isEnded,
    )
    expect(rowsAt(table, 'wide').slice(1).map((cells) => [0, 1, 3, 4].map((i) => seen(cells[i])))).toEqual([
      ['1', 'Ana', '6–4', '60%'],
      ['2', 'Ben', '5–0', '100%'],
      ['3', 'Cy', '4–6', '40%'],
      ['4', 'Dee', '0–5', '0%'],
    ])
  })

  it('adds nothing to tap: a row’s one button is the player’s name', () => {
    const table = open(five(), isEnded)
    expect(table.querySelectorAll('.st-rate-col'), 'a header and five players').toHaveLength(6)
    expect(within(table).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Ana', 'Ben', 'Cy', 'Eve', 'Dee'].map(share.cardButtonFor))
  })
})

// ---------- which of the two shows ----------

interface Rule {
  /** The `@media` and `@container` it is in. */
  inside: string[]
  selector: string
  body: string
}
/** Every rule of a stylesheet, one entry per selector, in order. */
function rulesOf(sheet: string, inside: string[] = []): Rule[] {
  const out: Rule[] = []
  let from = 0
  for (let start = sheet.indexOf('{'); start >= 0; start = sheet.indexOf('{', from)) {
    const head = sheet.slice(from, start).split(';').at(-1)!.trim()
    let end = start + 1
    for (let depth = 1; depth > 0 && end < sheet.length; end++) depth += sheet[end] === '{' ? 1 : sheet[end] === '}' ? -1 : 0
    const body = sheet.slice(start + 1, end - 1)
    if (/^@(media|container|supports|layer)\b/.test(head)) out.push(...rulesOf(body, [...inside, head]))
    else if (!head.startsWith('@')) out.push(...head.split(/,(?![^(]*\))/).map((selector) => ({ inside, selector: selector.trim(), body })))
    from = end
  }
  return out
}
const RULES = rulesOf(css.replace(/\/\*[\s\S]*?\*\//g, ''))
const declared = (body: string, name: string) => [...body.matchAll(new RegExp(`(?:^|[;\\s])${name}\\s*:\\s*([^;]+)`, 'g'))].map((m) => m[1].trim())

/** How much a selector weighs, as one number: ids, then classes, then elements. `:is()` weighs as its heaviest part. */
function weight(selector: string): number {
  let s = selector
  for (let m = s.match(/:(is|not|has|where)\(([^()]*)\)/); m; m = s.match(/:(is|not|has|where)\(([^()]*)\)/)) {
    const parts = m[2].split(',').sort((a, b) => weight(b) - weight(a))
    s = s.replace(m[0], m[1] === 'where' ? '' : `${m[1] === 'is' ? '' : ' '}${parts[0].trim().replace(/^(?=[a-z])/i, ' ')}`)
  }
  const count = (re: RegExp) => {
    const n = s.match(re)?.length ?? 0
    s = s.replace(re, ' ')
    return n
  }
  const [elements, ids, classes] = [count(/::[\w-]+/g), count(/#[\w-]+/g), count(/\.[\w-]+|\[[^\]]*\]|:[\w-]+(\([^)]*\))?/g)]
  return ids * 10_000 + classes * 100 + elements + count(/[a-z][\w-]*/gi)
}
function matches(el: Element, selector: string): boolean {
  try {
    return !selector.includes('::') && el.matches(selector)
  } catch {
    return false // a selector jsdom doesn't know
  }
}
/** What stack.css makes an element's `property` when the table is narrow or wide; nothing when no rule says. */
function styleAt(el: Element, property: string, width: Width): string | undefined {
  const holds = (at: string) => at.startsWith('@container') && /\bmin-width\b/.test(at) && width === 'wide'
  return RULES.flatMap(({ inside, selector, body }, order) =>
    inside.every(holds) && declared(body, property).length > 0 && matches(el, selector)
      ? [{ value: declared(body, property).at(-1)!, order, weight: weight(selector) }]
      : [],
  )
    .sort((a, b) => Number(a.value.includes('!important')) - Number(b.value.includes('!important')) || a.weight - b.weight || a.order - b.order)
    .at(-1)
    ?.value.replace(/\s*!important$/, '')
}

describe.each(PLACES)('stack.css shows one Win % at a time, by the table’s own width, on %s (T12.2)', (_, isEnded) => {
  it('narrow: under W–L, on a line of its own, and no column', () => {
    const table = open(five(), isEnded)
    const under = [...table.querySelectorAll<HTMLElement>('.st-rate-under')]
    const column = [...table.querySelectorAll<HTMLElement>('.st-rate-col')]
    expect([under.length, column.length]).toEqual([6, 6])
    for (const el of column) expect(styleAt(el, 'display', 'narrow'), el.tagName).toBe('none')
    for (const el of under) expect(styleAt(el, 'display', 'narrow') ?? (el.tagName === 'DIV' ? 'block' : 'inline'), text(el)).toMatch(/^(block|flex|grid)$/)
  })

  it('wide: its own column, and nothing under W–L', () => {
    const table = open(five(), isEnded)
    const under = [...table.querySelectorAll<HTMLElement>('.st-rate-under')]
    const column = [...table.querySelectorAll<HTMLElement>('.st-rate-col')]
    expect([under.length, column.length]).toEqual([6, 6])
    for (const el of column) expect(styleAt(el, 'display', 'wide'), el.tagName).toBe('table-cell')
    for (const el of under) expect(styleAt(el, 'display', 'wide'), text(el)).toBe('none')
  })

  it('the table’s box is what is measured', () => {
    const box = open(five(), isEnded).closest('.sb-table')!
    const [name = '', type = ''] = (styleAt(box, 'container', 'narrow') ?? '').split('/').map((s) => s.trim())
    expect(styleAt(box, 'container-type', 'narrow') ?? type).toBe('inline-size')
    // A query with a name has to ask for this box.
    const names = `${name} ${styleAt(box, 'container-name', 'narrow') ?? ''}`.split(/\s+/)
    const queries = RULES.filter((r) => r.selector.includes('.st-rate-')).flatMap((r) => r.inside)
    expect(queries.length).toBeGreaterThan(0)
    for (const query of queries) {
      expect(query, 'the table’s width, not the screen’s').toMatch(/^@container\b.*\(\s*min-width\s*:\s*[\d.]+(px|r?em)\s*\)/)
      const asked = query.match(/^@container\s+([\w-]+)\s*\(/)?.[1]
      if (asked) expect(names, query).toContain(asked)
    }
  })
})
