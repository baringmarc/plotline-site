// T11.5 "The same Tuesday, run two ways" (TASKS.md Milestone 11): #features, one sample day by court with a switch,
// Before (what the group chat knows, its messages under it) and With Plotline (the legend, Needs attention and the open
// slots picture, all worked out from the same blocks as the board).
// Plan names: `DayBoard` from ./DayBoard (section id `features`), `hourLabel`, `hourRange`, `openSlots` and
// `proofsToReview` from ./sampleDay (their tests and the day's own: sampleDay.test.ts), `dayBoard` in src/config/site.ts
// (its words: src/config/content.test.ts), and the classes `hp-switch`, `hp-block` (`-paid`, `-proof`, `-open`,
// `-closed`, `-maybe`, `-clash`), `hp-legend`, `hp-proofs`, `hp-open-slots`, `hp-chat`.
// The board's sideways scrolling, the court names that stay put, the start at 4 PM, layouts and axe need a browser:
// e2e/landing.spec.ts.
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dayBoard, peso, pricing } from '../../config/site'
import { DayBoard } from './DayBoard'
import { useVenueDraft } from './draft'
import { hourRange, openSlots, proofsToReview, type DayCourt } from './sampleDay'
import { VenueDraftProvider } from './VenueDraftProvider'

type View = 'before' | 'with'

/** Stands in for the form: the box for the venue's name. */
function NameBox() {
  const { fields, set } = useVenueDraft()
  return <input aria-label="venueName" value={fields.venueName} onChange={(e) => set('venueName', e.target.value)} />
}

const typeName = (value: string) => fireEvent.change(screen.getByLabelText('venueName'), { target: { value } })

function renderSection() {
  const { container } = render(
    <VenueDraftProvider>
      <NameBox />
      <DayBoard />
    </VenueDraftProvider>,
  )
  const section = container.querySelector<HTMLElement>('section#features')
  if (!section) throw new Error('no section#features')
  return section
}

/** The section on that day, whichever it opens on. */
function renderDay(view: View) {
  const section = renderSection()
  fireEvent.click(button(section, view))
  return section
}

const oneSpace = (text: string) => text.replace(/\s+/g, ' ').trim()
/** Everything written in it, the drawings included. */
const shown = (el: Element) => oneSpace(el.textContent ?? '')
/** What a screen reader gets: without what's aria-hidden. */
function read(el: Element): string {
  if (el.closest('[aria-hidden="true"]')) return ''
  const copy = el.cloneNode(true) as Element
  copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove())
  return shown(copy)
}
/** Whether some element in it says exactly these words. */
const says = (el: Element, words: string) => [el, ...el.querySelectorAll('*')].some((e) => shown(e) === words)
/** An amount as written, and not as the start of a longer one. */
const amount = (pesos: number) => new RegExp(`${peso(pesos)}(?![\\d,])`)

/** The one element with that class, in `el`. */
function part(el: Element, name: string): HTMLElement {
  const found = el.querySelectorAll<HTMLElement>(`.${name}`)
  expect(found, `.${name}`).toHaveLength(1)
  return found[0]
}

const button = (section: HTMLElement, view: View) => within(section).getByRole('button', { name: dayBoard.views[view] })
const board = (section: HTMLElement) => within(section).getByRole('region', { name: dayBoard.boardLabel })
/** The part a screen reader reads out by itself when it changes. */
function live(section: HTMLElement): HTMLElement {
  const found = section.querySelectorAll<HTMLElement>('[aria-live], [role="status"], [role="alert"]')
  expect(found, 'one live region').toHaveLength(1)
  return found[0]
}

/** The board's list: each court's item, and the items of its own list of blocks. */
function courtsOf(section: HTMLElement) {
  const [list] = within(board(section)).getAllByRole('list')
  return ([...list.children] as HTMLElement[]).map((el) => {
    const blocks = within(el).getAllByRole('list')
    expect(blocks, 'one list of blocks per court').toHaveLength(1)
    return { el, blocks: [...blocks[0].children] as HTMLElement[] }
  })
}

const count = (day: DayCourt[], status?: string) =>
  day.flatMap((c) => c.blocks).filter((b) => !status || b.status === status).length

/** The board shows that day: its courts, and each of its blocks in its own colours. */
function expectDay(section: HTMLElement, view: View) {
  const day: DayCourt[] = dayBoard.days[view]
  const courts = courtsOf(section)
  expect(courts).toHaveLength(day.length)
  day.forEach((c, i) => {
    expect(shown(courts[i].el), c.court).toContain(c.court)
    expect(courts[i].blocks, c.court).toHaveLength(c.blocks.length)
    c.blocks.forEach((b, j) => {
      expect(shown(courts[i].blocks[j]), c.court).toContain(b.who)
      expect(shown(courts[i].blocks[j]), c.court).toContain(b.note)
    })
  })
  expect(section.querySelectorAll('.hp-block')).toHaveLength(count(day))
  for (const status of ['paid', 'proof', 'open', 'closed', 'maybe', 'clash']) {
    expect(board(section).querySelectorAll(`.hp-block.hp-block-${status}`), status).toHaveLength(count(day, status))
  }
}

const FOCUSABLE =
  'a[href], button, input, select, textarea, summary, iframe, video, audio, [contenteditable], [tabindex]'

describe('DayBoard: the head and the venue’s name (T11.5)', () => {
  it('is headed "The same Tuesday, run two ways", with its lead', () => {
    const section = renderSection()
    expect(within(section).getAllByRole('heading', { level: 2 }).map(shown)).toEqual(['The same Tuesday, run two ways'])
    expect(read(section)).toContain(dayBoard.lead)
  })

  it('names the board for the stand-in while there’s no name, or only spaces', () => {
    const section = renderSection()
    const standIn = dayBoard.heading(dayBoard.sampleName)
    expect(within(section).getByRole('heading', { name: standIn })).toBeVisible()
    typeName('   ')
    expect(within(section).getByRole('heading', { name: standIn })).toBeVisible()
  })

  it.each([
    ['a name with an accent and an apostrophe', 'Leonard’s Café Court'],
    ['an 80-character name with no spaces', 'P'.repeat(80)],
  ])('names it for the venue as it’s typed, on both days: %s', (_, name) => {
    const section = renderSection()
    typeName(` ${name} `)
    for (const view of ['before', 'with'] as const) {
      fireEvent.click(button(section, view))
      expect(within(section).getByRole('heading', { name: dayBoard.heading(name) }), view).toBeVisible()
      expect(shown(section), view).not.toContain(dayBoard.sampleName)
    }
    typeName('')
    expect(within(section).getByRole('heading', { name: dayBoard.heading(dayBoard.sampleName) })).toBeVisible()
    expect(shown(section)).not.toContain(name)
  })
})

describe('DayBoard: the switch (T11.5)', () => {
  it('is a named group of two buttons, Before and With Plotline, and opens on With Plotline', () => {
    const section = renderSection()
    const group = within(section).getByRole('group', { name: dayBoard.switchLabel })
    expect(part(section, 'hp-switch')).toContainElement(button(section, 'with'))
    expect(within(group).getAllByRole('button').map(shown)).toEqual(['Before', 'With Plotline'])
    expect(button(section, 'before')).toHaveAttribute('aria-pressed', 'false')
    expect(button(section, 'with')).toHaveAttribute('aria-pressed', 'true')
    expectDay(section, 'with')
  })

  it('a click shows the other day, and another one brings the first back', async () => {
    const user = userEvent.setup()
    const section = renderSection()
    await user.click(button(section, 'before'))
    expect(button(section, 'before')).toHaveAttribute('aria-pressed', 'true')
    expect(button(section, 'with')).toHaveAttribute('aria-pressed', 'false')
    expectDay(section, 'before')
    await user.click(button(section, 'with'))
    expect(button(section, 'before')).toHaveAttribute('aria-pressed', 'false')
    expect(button(section, 'with')).toHaveAttribute('aria-pressed', 'true')
    expectDay(section, 'with')
  })

  it('a click on the day already shown changes nothing', async () => {
    const user = userEvent.setup()
    const section = renderSection()
    await user.click(button(section, 'with'))
    expect(button(section, 'with')).toHaveAttribute('aria-pressed', 'true')
    expect(button(section, 'before')).toHaveAttribute('aria-pressed', 'false')
    expectDay(section, 'with')
  })

  it('works with the keyboard: Tab to a button, Enter or Space to press it, and the focus stays there', async () => {
    const user = userEvent.setup()
    const section = renderSection()
    screen.getByLabelText('venueName').focus()
    await user.tab()
    expect(button(section, 'before')).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(button(section, 'before')).toHaveAttribute('aria-pressed', 'true')
    expect(button(section, 'before')).toHaveFocus()
    expectDay(section, 'before')
    await user.tab()
    expect(button(section, 'with')).toHaveFocus()
    await user.keyboard(' ')
    expect(button(section, 'with')).toHaveAttribute('aria-pressed', 'true')
    expect(button(section, 'with')).toHaveFocus()
    expectDay(section, 'with')
  })
})

describe('DayBoard: the note says it’s a sample, and is read out when the day changes (T11.5)', () => {
  it('is one polite live region with the note alone, there before the first change', () => {
    const section = renderSection()
    const note = live(section)
    expect(note.getAttribute('aria-live') ?? note.getAttribute('role')).toMatch(/^(polite|status)$/)
    expect(note.closest('[aria-hidden="true"]')).toBeNull()
    expect(shown(note)).toBe(dayBoard.notes.with)
    fireEvent.click(button(section, 'before'))
    // the same element: one put in with its words already there isn't read out
    expect(live(section)).toBe(note)
    expect(shown(note)).toBe(dayBoard.notes.before)
    fireEvent.click(button(section, 'with'))
    expect(shown(note)).toBe(dayBoard.notes.with)
  })

  it('doesn’t speak up as the venue’s name is typed', () => {
    const section = renderSection()
    typeName('Sample Pickle Park')
    expect(shown(live(section))).toBe(dayBoard.notes.with)
  })

  it.each(['before', 'with'] as const)('says "sample" on both days (%s)', (view) => {
    expect(shown(live(renderDay(view)))).toMatch(/\bsample\b/i)
  })
})

describe('DayBoard: the board, for a screen reader (T11.5)', () => {
  it.each(['before', 'with'] as const)('%s: a list of courts, each read by its name, then its blocks', (view) => {
    const section = renderDay(view)
    const courts = courtsOf(section)
    dayBoard.days[view].forEach((c, i) => {
      expect(courts[i].el.tagName, c.court).toBe('LI')
      expect(read(courts[i].el).startsWith(c.court), c.court).toBe(true)
      for (const b of courts[i].blocks) expect(b.tagName, c.court).toBe('LI')
    })
  })

  it.each(['before', 'with'] as const)('%s: each block reads its hours, then who and what’s known', (view) => {
    const section = renderDay(view)
    const courts = courtsOf(section)
    dayBoard.days[view].forEach((c, i) => {
      c.blocks.forEach((b, j) => {
        const hours = `${hourRange(b.start, b.start + b.hours)}:`
        const text = read(courts[i].blocks[j])
        expect(text.startsWith(hours), `${c.court}: "${text}" starts with "${hours}"`).toBe(true)
        expect(text.slice(hours.length), c.court).toContain(b.who)
        expect(text.slice(hours.length), c.court).toContain(b.note)
      })
    })
  })

  it('With Plotline, a block’s status is in its words, not in its colour alone', () => {
    const courts = courtsOf(renderDay('with'))
    dayBoard.days.with.forEach((c, i) => {
      c.blocks.forEach((b, j) => {
        const status = dayBoard.legend.find((l) => l.status === b.status)?.label
        expect(status, `${b.status} is in the legend`).toBeTruthy()
        expect(read(courts[i].blocks[j]), `${c.court}: ${b.who}`).toContain(status)
      })
    })
  })

  it('has the hours marked over the courts, for the eye', () => {
    const section = renderSection()
    for (const mark of ['6 AM', '12 PM', '6 PM']) expect(says(board(section), mark), mark).toBe(true)
  })

  it.each(['before', 'with'] as const)('%s: sits in a named region that takes focus, to scroll it with the keys', (view) => {
    const region = board(renderDay(view))
    expect(region).toHaveAttribute('tabindex', '0')
    expect(region.closest('[aria-hidden="true"]')).toBeNull()
  })
})

describe('DayBoard: the legend (T11.5)', () => {
  it('names the four kinds of block, in order, and they’re the ones on the board', () => {
    const section = renderSection()
    const legend = part(section, 'hp-legend')
    expect(legend).toHaveAccessibleName(dayBoard.legendLabel)
    const labels = ['Paid', 'Proof to review', 'Open play', 'Closed']
    for (const label of labels) expect(says(legend, label), label).toBe(true)
    expect(read(legend)).toMatch(/Paid.*Proof to review.*Open play.*Closed/)
    expect(dayBoard.legend.map((l) => l.label)).toEqual(labels)
    for (const { status } of dayBoard.legend) {
      expect(board(section).querySelectorAll(`.hp-block-${status}`).length, status).toBeGreaterThan(0)
    }
  })
})

describe('DayBoard: Needs attention (T11.5)', () => {
  const rowsOf = (section: HTMLElement) => within(part(section, 'hp-proofs')).getAllByRole('listitem')

  it('has a row for each "Proof to review" block on the board, and their number', () => {
    const section = renderSection()
    const proofs = proofsToReview(dayBoard.days.with, pricing.bookingFee)
    const marked = [...board(section).querySelectorAll('.hp-block-proof')]
    const rows = rowsOf(section)
    expect(marked.length).toBeGreaterThan(0)
    expect(rows).toHaveLength(marked.length)
    expect(shown(part(section, 'hp-proofs'))).toMatch(new RegExp(`${dayBoard.attention}\\s*${marked.length}(?!\\d)`))
    for (const p of proofs) expect(marked.filter((b) => shown(b).includes(p.who)), p.who).toHaveLength(1)
  })

  it('says on each row who, which court, when, how much and how it was paid, in the order of the day', () => {
    const rows = rowsOf(renderSection())
    proofsToReview(dayBoard.days.with, pricing.bookingFee).forEach((p, i) => {
      for (const words of [dayBoard.proof, p.who, p.court, p.time, p.method]) expect(read(rows[i])).toContain(words)
      expect(read(rows[i])).toMatch(amount(p.amount))
      expect(shown(rows[i])).toContain(dayBoard.review)
    })
  })

  it('says we email the owner when payments are waiting', () => {
    expect(read(part(renderSection(), 'hp-proofs'))).toContain(dayBoard.away)
  })
})

describe('DayBoard: the amounts come from the fee in config (T11.5)', () => {
  afterEach(() => {
    vi.doUnmock('../../config/pricing')
    vi.resetModules()
  })

  const amounts = (section: Element) => shown(section).match(/₱\d[\d,]*/g)

  it('₱10: ₱810, ₱810 and ₱710, for two hours at ₱400, ₱400 and ₱350', () => {
    expect(pricing.bookingFee).toBe(10)
    expect(amounts(renderSection())).toEqual(['₱810', '₱810', '₱710'])
  })

  it('a different fee changes every one of them', async () => {
    vi.resetModules()
    vi.doMock('../../config/pricing', async (importOriginal) => {
      const real = await importOriginal<typeof import('../../config/pricing')>()
      const pricing = { ...real.pricing, bookingFee: 15 }
      return { pricing, peso: (n: number) => `${pricing.currency}${n.toLocaleString('en-PH')}` }
    })
    const { DayBoard: Swapped } = await import('./DayBoard')
    const { VenueDraftProvider: SwappedDraft } = await import('./VenueDraftProvider')
    const { container } = render(
      <SwappedDraft>
        <Swapped />
      </SwappedDraft>,
    )
    expect(amounts(container.querySelector('section#features')!)).toEqual(['₱815', '₱815', '₱715'])
  })
})

describe('DayBoard: the open slots picture (T11.5)', () => {
  it('lists every court with its free hours, the ones the board leaves empty', () => {
    const picture = part(renderSection(), 'hp-open-slots')
    const day = dayBoard.days.with
    // the smallest element with every court in it
    const list = [picture, ...picture.querySelectorAll('*')].filter((el) => day.every((c) => shown(el).includes(c.court))).at(-1)
    if (!list) throw new Error('not every court is in the picture')
    const text = shown(list)
    const at = day.map((c) => text.indexOf(c.court))
    expect(at, 'in the board’s order').toEqual([...at].sort((a, b) => a - b))
    day.forEach((c, i) => {
      const line = text.slice(at[i] + c.court.length, at[i + 1]).replace(/^[:\s]+/, '')
      expect(line.match(/\d{1,2}(?: [AP]M)?–\d{1,2} [AP]M/g) ?? [], c.court).toEqual(openSlots(c.blocks))
    })
  })

  it('is headed "Open slots today", with what it’s for beside it', () => {
    const slots = part(renderSection(), 'hp-open-slots')
    expect(shown(slots)).toContain(dayBoard.openSlots.picture)
    expect(read(slots)).toContain(dayBoard.openSlots.title)
    expect(read(slots)).toContain(dayBoard.openSlots.body)
  })
})

describe('DayBoard: what goes with each day (T11.5)', () => {
  it('With Plotline: the legend, Needs attention and the open slots, and no messages', () => {
    const section = renderDay('with')
    for (const name of ['hp-legend', 'hp-proofs', 'hp-open-slots']) expect(part(section, name), name).toBeVisible()
    expect(section.querySelector('.hp-chat')).toBeNull()
    for (const m of dayBoard.chat.messages) expect(shown(section)).not.toContain(m.text)
  })

  it('Before: the messages, and no legend, no proofs and no open slots', () => {
    const section = renderDay('before')
    expect(part(section, 'hp-chat')).toBeVisible()
    for (const name of ['hp-legend', 'hp-proofs', 'hp-open-slots']) expect(section.querySelector(`.${name}`), name).toBeNull()
    for (const words of [dayBoard.attention, dayBoard.away, dayBoard.openSlots.picture]) expect(shown(section)).not.toContain(words)
    expect(shown(section)).not.toContain('₱')
  })

  it('Before: every message with who sent it and when, in a named list that takes focus, and how many wait for an answer', () => {
    const chat = part(renderDay('before'), 'hp-chat')
    const list = within(chat).getByRole('list', { name: (name) => name.includes(dayBoard.chat.title) })
    expect(list).toHaveAttribute('tabindex', '0')
    const { messages } = dayBoard.chat
    expect(messages.length).toBeGreaterThan(1)
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(messages.length)
    messages.forEach((m, i) => {
      for (const words of [m.text, m.who, m.time]) expect(read(items[i])).toContain(words)
    })
    for (const words of [dayBoard.chat.title, dayBoard.chat.unanswered, dayBoard.chat.note]) expect(read(chat)).toContain(words)
  })
})

describe('DayBoard: a sample, with nothing to press but the switch (T11.5)', () => {
  it('With Plotline: the two buttons and the board take focus, and nothing else (the drawn Review doesn’t)', () => {
    const section = renderDay('with')
    expect([...section.querySelectorAll(FOCUSABLE)]).toEqual([button(section, 'before'), button(section, 'with'), board(section)])
  })

  it('Before: the messages too, last', () => {
    const section = renderDay('before')
    const messages = part(section, 'hp-chat').querySelector('[tabindex="0"]')
    expect([...section.querySelectorAll(FOCUSABLE)]).toEqual([
      button(section, 'before'),
      button(section, 'with'),
      board(section),
      messages,
    ])
  })

  it('the Tab key goes from the switch to the board, to the messages, and out', async () => {
    const user = userEvent.setup()
    const section = renderDay('before')
    button(section, 'with').focus()
    await user.tab()
    expect(board(section)).toHaveFocus()
    await user.tab()
    expect(part(section, 'hp-chat')).toContainElement(document.activeElement as HTMLElement)
    await user.tab()
    expect(section).not.toContainElement(document.activeElement as HTMLElement)
  })

  it.each(['before', 'with'] as const)('%s: has no picture without a text or aria-hidden', (view) => {
    for (const el of renderDay(view).querySelectorAll('svg, img')) {
      const named = el.getAttribute('aria-label')?.trim() || el.getAttribute('alt')?.trim()
      expect(Boolean(el.closest('[aria-hidden="true"]')) || el.getAttribute('alt') === '' || Boolean(named)).toBe(true)
    }
  })
})
