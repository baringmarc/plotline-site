/// <reference types="node" />
// T11.4 "This is your venue on Plotline" (TASKS.md Milestone 11): #players, a drawing of the booking page in a browser
// frame with the pay screen on a phone over it, in the venue's name and number of courts, then three facts and a link to
// the demo venue. Replaces `PlayerSide`, `Highlights` and the drawn player screens.
// Plan names: `BookingPreview` from ./BookingPreview (section id `players`), `previewGrid` from ./previewData (its
// tests: previewData.test.ts), `bookingPreview` in src/config/site.ts (its words: src/config/content.test.ts), and the
// classes `hp-window`, `hp-window-url`, `hp-days`, `hp-grid-court`, `hp-cell` (`-booked`, `-picked`), `hp-pick`,
// `hp-phone`, `hp-facts`. The words in quotes below are court-booking-system's own (its BookPage, SelectionBar,
// BookingSummary, PaymentAccountList and ProofForm). Layouts, themes and contrast need a browser: e2e/landing.spec.ts.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bookingPreview, peso, pricing, site } from '../../config/site'
import { BookingPreview } from './BookingPreview'
import { useVenueDraft } from './draft'
import { previewGrid } from './previewData'
import { rateExample } from './rateExample'
import { VenueDraftProvider } from './VenueDraftProvider'

type Answer = 'venueName' | 'location' | 'courts'

/** Stands in for the form: one box for each of the three answers the section shows. */
function Answers() {
  const { fields, set } = useVenueDraft()
  return (['venueName', 'location', 'courts'] as const).map((key) => (
    <input key={key} aria-label={key} value={fields[key]} onChange={(e) => set(key, e.target.value)} />
  ))
}

const fill = (key: Answer, value: string) => fireEvent.change(screen.getByLabelText(key), { target: { value } })

/** The one element with that class, in `el`. */
function part(el: Element, name: string): HTMLElement {
  const found = el.querySelectorAll<HTMLElement>(`.${name}`)
  expect(found, `.${name}`).toHaveLength(1)
  return found[0]
}

function renderSection() {
  const { container } = render(
    <VenueDraftProvider>
      <Answers />
      <BookingPreview />
    </VenueDraftProvider>,
  )
  const section = container.querySelector<HTMLElement>('section#players')
  if (!section) throw new Error('no section#players')
  return section
}

const oneSpace = (text: string) => text.replace(/\s+/g, ' ').trim()
/** Everything written in it, the drawing included. */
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
/** How often the words stand in it. */
const times = (el: Element, words: string) => shown(el).split(words).length - 1
/** An amount as written, and not as the start of a longer one. */
const amount = (pesos: number) => new RegExp(`${peso(pesos)}(?![\\d,])`)
const comesBefore = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

const heading = () => screen.getByRole('heading', { level: 2 })
/** The drawing's one text for screen readers. */
const alternative = (section: Element) => part(section, 'sr-only')

const { sample, page, pay } = bookingPreview
/** What the drawn booking comes to: the court for the picked hours, and the fee. */
const total = () => rateExample(sample.rate, sample.hours, pricing.bookingFee).playerPays
const slotsText = (n: number) => (n === 0 ? page.full : page.slots(n))

const FOCUSABLE =
  'a[href], button, input, select, textarea, summary, iframe, video, audio, [contenteditable], [tabindex]'

describe('BookingPreview: with nothing typed (T11.4)', () => {
  it('is headed "This is your venue on Plotline", with its lead', () => {
    const section = renderSection()
    expect(within(section).getAllByRole('heading', { level: 2 })).toHaveLength(1)
    expect(shown(heading())).toBe('This is your venue on Plotline')
    expect(read(section)).toContain(bookingPreview.lead)
  })

  it('draws the page and the phone with the stand-in name, city and address', () => {
    const section = renderSection()
    expect(shown(part(section, 'hp-window-url'))).toBe('yourvenue.plotline.fit')
    expect(shown(part(section, 'hp-window'))).toContain(sample.name)
    expect(shown(part(section, 'hp-window'))).toContain(sample.city)
    expect(shown(part(section, 'hp-phone'))).toContain(sample.name)
  })

  it('draws the sample venue’s three courts', () => {
    const section = renderSection()
    expect(section.querySelectorAll('.hp-grid-court')).toHaveLength(3)
    expect(shown(part(section, 'hp-window'))).toMatch(/(?<!\d)3 courts/)
  })

  it('takes a name and a city of spaces for none', () => {
    const section = renderSection()
    fill('venueName', '   ')
    fill('location', '   ')
    expect(shown(heading())).toBe('This is your venue on Plotline')
    expect(shown(part(section, 'hp-window'))).toContain(sample.name)
    expect(shown(part(section, 'hp-window'))).toContain(sample.city)
    expect(shown(part(section, 'hp-window-url'))).toBe('yourvenue.plotline.fit')
  })
})

describe('BookingPreview: in the venue’s own name (T11.4)', () => {
  it.each([
    ['a name with accents and an apostrophe', 'Leonard’s Café Court', 'leonards-cafe-court'],
    ['an 80-character name with no spaces', 'P'.repeat(80), 'p'.repeat(40)],
  ])('%s: in the title, the address, the page, the pay screen and the text for screen readers', (_, name, slug) => {
    const section = renderSection()
    fill('venueName', name)
    expect(shown(heading())).toBe(`This is ${name} on Plotline`)
    expect(shown(part(section, 'hp-window-url'))).toBe(`${slug}.${site.domain}`)
    // the page's header, and the name over its details
    expect(times(part(section, 'hp-window'), name)).toBeGreaterThanOrEqual(2)
    expect(shown(part(section, 'hp-phone'))).toContain(name)
    expect(read(alternative(section))).toContain(name)
    for (const el of [heading(), part(section, 'hp-window'), part(section, 'hp-phone'), alternative(section)]) {
      expect(shown(el)).not.toMatch(/your ?venue/i)
      expect(shown(el)).not.toContain(sample.name)
    }
  })

  it('without the spaces around it', () => {
    const section = renderSection()
    fill('venueName', '  Sample Pickle Park ')
    expect(heading().textContent).toBe('This is Sample Pickle Park on Plotline')
    expect(shown(part(section, 'hp-window-url'))).toBe('sample-pickle-park.plotline.fit')
  })

  it('goes back to the stand-ins when it’s cleared', () => {
    const section = renderSection()
    fill('venueName', 'Sample Pickle Park')
    fill('venueName', '')
    expect(shown(heading())).toBe('This is your venue on Plotline')
    expect(shown(section)).not.toContain('Sample Pickle Park')
    expect(shown(part(section, 'hp-window'))).toContain(sample.name)
  })

  it('the city, on its own', () => {
    const section = renderSection()
    fill('location', ' Mandaue ')
    expect(says(part(section, 'hp-window'), 'Mandaue')).toBe(true)
    expect(shown(section)).not.toContain(sample.city)
    expect(shown(part(section, 'hp-window'))).toContain(sample.name)
  })
})

describe('BookingPreview: the number of courts and the slot counts (T11.4)', () => {
  it.each([
    ['0', 3, '3 courts'],
    ['abc', 3, '3 courts'],
    ['1', 1, '1 court'],
    ['2', 2, '2 courts'],
    ['4', 4, '4 courts'],
    ['5', 4, '5 courts'],
    ['50', 4, '50 courts'],
    ['999', 4, '50 courts'],
  ])('"%s" typed: %i drawn, and "%s, from …" on the pickleball tile', (typed, drawn, words) => {
    const section = renderSection()
    fill('courts', typed)
    const names = [...section.querySelectorAll('.hp-grid-court')]
    expect(names).toHaveLength(drawn)
    names.forEach((el, i) => expect(says(el, page.court(i + 1)), page.court(i + 1)).toBe(true))
    expect(shown(part(section, 'hp-window'))).toMatch(new RegExp(`(?<!\\d)${words}, from ${peso(sample.rate)}(?!\\d)`))
    expect(shown(section)).not.toMatch(/NaN|undefined|(?<!\d)1 courts/)
  })

  it('draws every cell and count of previewGrid, for 1 to 50 courts', () => {
    const section = renderSection()
    for (let n = 1; n <= 50; n++) {
      fill('courts', String(n))
      const grid = previewGrid(n)
      const cells = grid.rows.flat()
      const of = (kind: string) => cells.filter((cell) => cell === kind).length
      expect(section.querySelectorAll('.hp-cell'), `${n} courts`).toHaveLength(cells.length)
      expect(section.querySelectorAll('.hp-cell-booked'), `${n} courts`).toHaveLength(of('booked'))
      expect(section.querySelectorAll('.hp-cell-picked'), `${n} courts`).toHaveLength(of('picked'))

      const courts = [...section.querySelectorAll('.hp-grid-court')]
      expect(courts, `${n} courts`).toHaveLength(grid.drawn)
      courts.forEach((el, i) => expect(says(el, slotsText(grid.free[i])), `${n} courts, court ${i + 1}`).toBe(true))

      const days = [...part(section, 'hp-days').children]
      expect(days, `${n} courts`).toHaveLength(8)
      days.forEach((el, i) => expect(says(el, slotsText(grid.days[i])), `${n} courts, day ${i + 1}`).toBe(true))
    }
  })

  it.each(['', '1', '2', '3', '4'])('today’s count is the open cells on screen, with every court drawn ("%s")', (typed) => {
    const section = renderSection()
    fill('courts', typed)
    const open = section.querySelectorAll('.hp-cell:not(.hp-cell-booked)').length
    expect(open).toBeGreaterThan(0)
    expect(says(part(section, 'hp-days').children[0], slotsText(open))).toBe(true)
  })

  it('writes the counts as the app does: "12 slots", "1 slot", "Full"', () => {
    expect([page.slots(12), page.slots(1), page.full]).toEqual(['12 slots', '1 slot', 'Full'])
  })

  it('writes the price in each free cell and "Booked" in the others', () => {
    const section = renderSection()
    const booked = [...section.querySelectorAll('.hp-cell-booked')]
    const free = [...section.querySelectorAll('.hp-cell:not(.hp-cell-booked):not(.hp-cell-picked)')]
    expect(booked.length).toBeGreaterThan(0)
    expect(free.length).toBeGreaterThan(0)
    for (const el of booked) expect(shown(el)).toBe('Booked')
    for (const el of free) expect(shown(el)).toBe(peso(sample.rate))
  })

  it.each(['', '1', '2', '50'])('says the first hour with a free court is the next free one ("%s")', (typed) => {
    const section = renderSection()
    fill('courts', typed)
    const first = previewGrid(Number(typed)).rows.findIndex((row) => row.some((cell) => cell !== 'booked'))
    expect(shown(part(section, 'hp-window'))).toContain(`Next free today: ${4 + first} PM`)
  })
})

describe('BookingPreview: the booking page, as court-booking-system draws it (T11.4)', () => {
  it('has the header, the open line, the amenities, "Book a court" and the hours from 4 to 8 PM', () => {
    const drawn = shown(part(renderSection(), 'hp-window'))
    for (const words of ['Book', 'Log in', 'Open now', 'Parking', 'Book a court', 'Pickleball']) expect(drawn).toContain(words)
    for (const hour of ['4 PM', '5 PM', '6 PM', '7 PM', '8 PM']) expect(drawn).toContain(hour)
  })

  it.each([
    ['', 3],
    ['1', 1],
    ['2', 2],
    ['50', 50],
  ])('the selection bar: the picked court and hours, the total and Continue ("%s" courts)', (typed, count) => {
    const section = renderSection()
    fill('courts', typed)
    const bar = shown(part(section, 'hp-pick'))
    const grid = previewGrid(count)
    const picked = grid.rows.flatMap((row, hour) => (row[grid.picked] === 'picked' ? [hour] : []))
    expect(bar).toContain(page.pickedDay)
    expect(bar).toContain(`${picked.length} hours`)
    expect(bar).toContain(page.court(grid.picked + 1))
    // "6–8 PM" in the mock, "6 PM–8 PM" in the app
    expect(bar).toMatch(new RegExp(`(?<!\\d)${4 + picked[0]}(?: PM)?–${5 + picked.at(-1)!} PM`))
    expect(bar).toMatch(amount(total()))
    expect(bar).toContain('Continue')
  })

  it('one court: the picked hours are on court 1', () => {
    const section = renderSection()
    fill('courts', '1')
    expect(shown(part(section, 'hp-pick'))).toContain(page.court(1))
    expect(shown(section)).not.toContain(page.court(2))
  })
})

describe('BookingPreview: the pay screen, as court-booking-system draws it (T11.4)', () => {
  it('has the app’s own words: "Pay within", "Choose how you’ll pay", "Submit proof of payment"', () => {
    const phone = part(renderSection(), 'hp-phone')
    for (const words of [
      'Your booking',
      'Your courts are held',
      'Pay within',
      'Amount due',
      'Choose how you’ll pay',
      'GCash',
      'Maya',
      'Bank transfer',
      'Press and hold the QR to save it to Photos',
      'Submit proof of payment',
    ]) {
      expect(shown(phone)).toContain(words)
    }
    expect(shown(phone)).toContain(pay.timer)
  })

  it('shows where the booking is: Reserved, then Payment sent, then Confirmed', () => {
    expect(shown(part(renderSection(), 'hp-phone'))).toMatch(/Reserved.*Payment sent.*Confirmed/)
  })

  it('asks for the same total as the selection bar', () => {
    const section = renderSection()
    expect(shown(part(section, 'hp-phone'))).toMatch(amount(total()))
    expect(shown(part(section, 'hp-pick'))).toMatch(amount(total()))
  })
})

describe('BookingPreview: the price and the total come from the fee in config (T11.4)', () => {
  afterEach(() => {
    vi.doUnmock('../../config/pricing')
    vi.resetModules()
  })

  it('₱10: two hours at ₱400 come to ₱810, "includes ₱10 booking fee"', () => {
    const section = renderSection()
    expect([sample.rate, sample.hours, pricing.bookingFee]).toEqual([400, 2, 10])
    expect(shown(part(section, 'hp-pick'))).toMatch(/₱810(?![\d,])/)
    expect(shown(part(section, 'hp-pick'))).toContain('includes ₱10 booking fee')
    expect(shown(part(section, 'hp-phone'))).toMatch(/₱810(?![\d,])/)
    expect(read(alternative(section))).toMatch(/₱810(?![\d,])/)
  })

  it('a different fee changes the total and the note, wherever they stand', async () => {
    vi.resetModules()
    vi.doMock('../../config/pricing', async (importOriginal) => {
      const real = await importOriginal<typeof import('../../config/pricing')>()
      const pricing = { ...real.pricing, bookingFee: 15 }
      return { pricing, peso: (n: number) => `${pricing.currency}${n.toLocaleString('en-PH')}` }
    })
    const { BookingPreview: Swapped } = await import('./BookingPreview')
    const { VenueDraftProvider: SwappedDraft } = await import('./VenueDraftProvider')
    const { container } = render(
      <SwappedDraft>
        <Swapped />
      </SwappedDraft>,
    )
    const section = container.querySelector('section#players')!
    expect(shown(part(section, 'hp-pick'))).toMatch(/₱815(?![\d,])/)
    expect(shown(part(section, 'hp-pick'))).toContain('includes ₱15 booking fee')
    expect(shown(part(section, 'hp-phone'))).toMatch(/₱815(?![\d,])/)
    expect(read(alternative(section))).toMatch(/₱815(?![\d,])/)
    expect(shown(section)).not.toMatch(/₱(?:10|810)(?![\d,])/)
  })
})

describe('BookingPreview: a drawing, with one text alternative (T11.4)', () => {
  it.each([
    ['', '3 courts'],
    ['1', '1 court'],
    ['50', '50 courts'],
  ])('the text says whose page it is, how many courts, what is picked and what it comes to ("%s" courts)', (typed, courts) => {
    const section = renderSection()
    fill('venueName', 'Sample Pickle Park')
    fill('courts', typed)
    const text = read(alternative(section))
    const picked = previewGrid(Number(typed)).picked + 1
    expect(text).toContain('Sample Pickle Park')
    expect(text).toMatch(new RegExp(`(?<!\\d)${courts}(?![a-z])`))
    expect(text).toMatch(new RegExp(`(?:court|pickleball) ${picked}(?!\\d)`, 'i'))
    expect(text).toMatch(amount(total()))
    expect(text).toMatch(/\bbook/i)
    expect(text).toMatch(/\bpay/i)
  })

  it('nothing else in the drawing is read out: not the page, not the grid, not the pay screen', () => {
    const section = renderSection()
    const text = read(alternative(section))
    expect(text).not.toBe('')
    for (const name of ['hp-window', 'hp-phone']) expect(read(part(section, name)).replace(text, '').trim(), name).toBe('')
    for (const words of [page.logIn, page.bookCourt, page.booked, page.continue, pay.within, pay.submit]) {
      expect(read(section).replace(text, ''), words).not.toContain(words)
    }
  })

  it('has one thing that takes focus, the sideways-scrolling grid, a region named for what it holds', () => {
    const section = renderSection()
    const grid = within(section).getByRole('region', { name: bookingPreview.gridLabel })
    expect(bookingPreview.gridLabel.trim()).not.toBe('')
    expect(grid).toHaveAttribute('tabindex', '0')
    expect(grid.closest('[aria-hidden="true"]')).toBeNull()
    expect(grid.querySelectorAll('.hp-cell')).toHaveLength(section.querySelectorAll('.hp-cell').length)
    const demo = within(section).getByRole('link', { name: bookingPreview.demo })
    expect([...section.querySelectorAll(FOCUSABLE)]).toEqual([grid, demo])
  })

  it('the Tab key goes from the grid to the demo link, and out', async () => {
    const user = userEvent.setup()
    const section = renderSection()
    screen.getByLabelText('courts').focus()
    await user.tab()
    expect(within(section).getByRole('region', { name: bookingPreview.gridLabel })).toHaveFocus()
    await user.tab()
    expect(within(section).getByRole('link', { name: bookingPreview.demo })).toHaveFocus()
    await user.tab()
    expect(section).not.toContainElement(document.activeElement as HTMLElement)
  })

  it('has no picture without a text or aria-hidden', () => {
    const section = renderSection()
    for (const svg of section.querySelectorAll('svg')) {
      expect(Boolean(svg.closest('[aria-hidden="true"]')) || Boolean(svg.getAttribute('aria-label')?.trim())).toBe(true)
    }
  })
})

/** Width and height from a WebP's first chunk (lossy, lossless or extended). */
function webpSize(buf: Buffer): [number, number] {
  const chunk = buf.toString('latin1', 12, 16)
  if (chunk === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff]
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21)
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1]
  }
  if (chunk === 'VP8X') return [buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1]
  throw new Error(`not a WebP: ${chunk}`)
}

describe('BookingPreview: the pictures (T11.4)', () => {
  const isFile = (src: string) => existsSync(resolve(process.cwd(), 'public', src.slice(1)))

  it.each(bookingPreview.photos.map((photo) => [photo.src, photo] as const))('%s has the file’s own size in the config (T11.8)', (src, photo) => {
    expect([photo.width, photo.height]).toEqual(webpSize(readFileSync(resolve(process.cwd(), 'public', src.slice(1)))))
  })

  it('shows each photo from config, a .webp file that is there', () => {
    const section = renderSection()
    expect(bookingPreview.photos.length).toBeGreaterThan(1)
    for (const photo of bookingPreview.photos) {
      expect(photo.src).toMatch(/^\/.+\.webp$/)
      expect(isFile(photo.src), photo.src).toBe(true)
      const img = section.querySelector(`.hp-window img[src="${photo.src}"]`)
      expect(img, photo.src).not.toBeNull()
      expect(img).toHaveAttribute('width', String(photo.width))
      expect(img).toHaveAttribute('height', String(photo.height))
    }
  })

  it('loads every picture lazily, with a size and an empty text, from a file that is there', () => {
    const pictures = [...renderSection().querySelectorAll('img')]
    expect(pictures.length).toBeGreaterThanOrEqual(bookingPreview.photos.length)
    for (const img of pictures) {
      const src = img.getAttribute('src') ?? ''
      // the QR code is a drawing already; everything else is a photo
      expect(src).toMatch(/^\/.+\.webp$|^\/demo\/qr\.svg$/)
      expect(isFile(src), src).toBe(true)
      expect(img, src).toHaveAttribute('alt', '')
      expect(img, src).toHaveAttribute('loading', 'lazy')
      expect(Number(img.getAttribute('width')), src).toBeGreaterThan(0)
      expect(Number(img.getAttribute('height')), src).toBeGreaterThan(0)
    }
  })
})

describe('BookingPreview: the facts and the demo (T11.4)', () => {
  it('has the three facts after the drawing, in order, for everyone to read', () => {
    const section = renderSection()
    const facts = part(section, 'hp-facts')
    expect(bookingPreview.facts).toHaveLength(3)
    let from = 0
    for (const fact of bookingPreview.facts) {
      expect(says(facts, fact.title), fact.title).toBe(true)
      expect(says(facts, fact.body), fact.body).toBe(true)
      const at = read(facts).indexOf(fact.title, from)
      expect(at, fact.title).toBeGreaterThanOrEqual(from)
      from = at + fact.title.length
    }
    for (const name of ['hp-window', 'hp-phone']) expect(comesBefore(part(section, name), facts), name).toBe(true)
  })

  it('has one link, "Book at our demo venue", to the demo in a new tab', () => {
    const section = renderSection()
    const links = within(section).getAllByRole('link', { hidden: true })
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAccessibleName('Book at our demo venue')
    expect(links[0]).toHaveAttribute('href', site.demoUrl)
    expect(links[0]).toHaveAttribute('target', '_blank')
    expect(links[0]).toHaveAttribute('rel', expect.stringContaining('noreferrer'))
    expect(comesBefore(part(section, 'hp-window'), links[0])).toBe(true)
  })
})

describe('BookingPreview: what it replaces is gone (T11.4)', () => {
  const at = (path: string) => resolve(process.cwd(), path)

  it('PlayerScreens.tsx and Illustrations.tsx', () => {
    for (const file of ['PlayerScreens.tsx', 'Illustrations.tsx']) {
      expect(existsSync(at(`src/features/landing/${file}`)), file).toBe(false)
    }
  })

  it('their styles in global.css and, since T11.9, stack.css (.browser-bar went with T11.6, AdminTour.test.tsx, and .chips with T11.8, Pricing.test.tsx)', () => {
    const css = ['global.css', 'stack.css']
      .map((name) => readFileSync(at(`src/styles/${name}`), 'utf8'))
      .join('\n')
      .replace(/\/\*[\s\S]*?\*\//g, '')
    const left = [...css.matchAll(/\.([a-z][\w-]*)/gi)].map((m) => m[1])
    const old = /^(walk|frame|scr|scr-.+|openplay-strip|venue-split|venue-list|also|pin|browser|browser-(url|banner|body|photos|pay|meta))$/
    expect([...new Set(left.filter((name) => old.test(name)))]).toEqual([])
  })

  it('their pictures: the JPGs with a small .webp copy, and any file in public/demo that nothing uses', () => {
    for (const file of ['court-2.jpg', 'court-3.jpg']) expect(existsSync(at(`public/demo/${file}`)), file).toBe(false)
    const code = ['src', 'e2e']
      .flatMap((dir) => readdirSync(at(dir), { recursive: true, encoding: 'utf8' }).map((file) => `${dir}/${file}`))
      .filter((file) => /\.(tsx?|css)$/.test(file) && !/\.test\./.test(file))
      .map((file) => readFileSync(at(file), 'utf8'))
      .join('\n')
    const files = readdirSync(at('public/demo')).filter((file) => !file.startsWith('.'))
    expect(files.filter((file) => !code.includes(`demo/${file}`))).toEqual([])
  })
})
