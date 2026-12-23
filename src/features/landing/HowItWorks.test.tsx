/// <reference types="node" />
// T11.3 Four steps on a court (TASKS.md Milestone 11): #start, the four steps from "available pa po?" to booked online,
// filled in with the venue's name, city, courts and address as they're typed. Replaces `Steps`.
// Plan names: `HowItWorks` from ./HowItWorks (section id `start`, the court `.hp-court`, `hp-court-live` on it once
// there's a name), `venueSlug` and `courtCount` in ./draft (their tests: draft.test.tsx), `howItWorks` and `site.domain`
// in src/config/site.ts (their words: src/config/content.test.ts). What moves, and that nothing does under reduced
// motion: src/styles/home.t113.test.tsx. Layouts, themes and contrast need a browser: e2e/landing.spec.ts.
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { howItWorks, peso, site } from '../../config/site'
import { useVenueDraft } from './draft'
import { HowItWorks } from './HowItWorks'
import { VenueDraftProvider } from './VenueDraftProvider'

/** Stands in for the form: one box for each of the three answers the steps show. */
function Answers() {
  const { fields, set } = useVenueDraft()
  return (['venueName', 'location', 'courts'] as const).map((key) => (
    <input key={key} aria-label={key} value={fields[key]} onChange={(e) => set(key, e.target.value)} />
  ))
}

const fill = (key: 'venueName' | 'location' | 'courts', value: string) =>
  fireEvent.change(screen.getByLabelText(key), { target: { value } })

function renderSection() {
  const { container } = render(
    <VenueDraftProvider>
      <Answers />
      <HowItWorks />
    </VenueDraftProvider>,
  )
  const section = container.querySelector<HTMLElement>('section#start')
  if (!section) throw new Error('no section#start')
  const lists = section.querySelectorAll<HTMLElement>('ol')
  expect(lists, 'one ordered list').toHaveLength(1)
  const court = section.querySelector<HTMLElement>('.hp-court')
  if (!court) throw new Error('no .hp-court')
  return { section, list: lists[0], steps: [...lists[0].children] as HTMLElement[], court }
}

const oneSpace = (text: string) => text.replace(/\s+/g, ' ').trim()
/** Everything written in it, the drawings included. */
const shown = (el: Element) => oneSpace(el.textContent ?? '')
/** What a screen reader gets: without the aria-hidden drawings. */
function read(el: Element): string {
  const copy = el.cloneNode(true) as Element
  copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove())
  return shown(copy)
}
/** What's written in its aria-hidden drawings alone. */
const drawn = (el: Element) => oneSpace([...el.querySelectorAll('[aria-hidden="true"]')].map((d) => d.textContent).join(' '))

const { sample } = howItWorks

describe('HowItWorks: the four steps (T11.3)', () => {
  it('is headed "From “available pa po?” to booked online, in four steps", with its lead', () => {
    const { section } = renderSection()
    const headings = within(section).getAllByRole('heading', { level: 2 })
    expect(headings.map(shown)).toEqual(['From “available pa po?” to booked online, in four steps'])
    expect(read(section)).toContain(howItWorks.lead)
  })

  it('is one ordered list of the four steps, in order, each with an h3 and its text', () => {
    const { list, steps } = renderSection()
    expect(howItWorks.steps).toHaveLength(4)
    expect(steps.map((s) => s.tagName)).toEqual(['LI', 'LI', 'LI', 'LI'])
    expect(list).not.toHaveAttribute('reversed')
    howItWorks.steps.forEach((s, i) => {
      const headings = within(steps[i]).getAllByRole('heading')
      expect(headings.map((h) => h.tagName), s.title).toEqual(['H3'])
      expect(shown(headings[0])).toContain(s.title)
      expect(read(steps[i])).toContain(s.body)
    })
  })

  it('reads 1, 2, 3, 4 for a screen reader: each step starts with its number', () => {
    const { steps } = renderSection()
    expect(steps.map((s) => /^\d+/.exec(read(s))?.[0])).toEqual(['1', '2', '3', '4'])
  })

  it('lists what the owner checks in step 3', () => {
    const { steps } = renderSection()
    expect(howItWorks.checks).toHaveLength(3)
    expect(within(steps[2]).getAllByRole('listitem').map(read)).toEqual(howItWorks.checks)
  })
})

describe('HowItWorks: the words with nothing typed (T11.3)', () => {
  it('step 1: stand-ins for the name, the city and the number of courts', () => {
    const { steps } = renderSection()
    for (const words of [sample.nameLabel, sample.name, sample.city, sample.courts]) expect(read(steps[0])).toContain(words)
  })

  it('step 2: the drawn page, with the stand-in name and address, a sample price and a booked slot', () => {
    const { steps } = renderSection()
    for (const words of [sample.name, 'yourvenue.plotline.fit', peso(400), sample.booked]) {
      expect(drawn(steps[1])).toContain(words)
    }
  })

  it('step 4: the address yourvenue.plotline.fit, and that it needs no app', () => {
    const { steps } = renderSection()
    expect(read(steps[3])).toContain('yourvenue.plotline.fit')
    expect(read(steps[3])).toContain(howItWorks.linkNote)
  })

  it('takes a name of spaces for no name', () => {
    const { steps, court } = renderSection()
    fill('venueName', '   ')
    expect(read(steps[0])).toContain(sample.name)
    expect(drawn(steps[1])).toContain(sample.name)
    expect(read(steps[3])).toContain('yourvenue.plotline.fit')
    expect(court).not.toHaveClass('hp-court-live')
  })
})

describe('HowItWorks: filled in as the owner types (T11.3)', () => {
  it('the name: in steps 1 and 2, and as the address in steps 2 and 4', () => {
    const { steps } = renderSection()
    fill('venueName', 'Leonard’s Café Court')
    expect(read(steps[0])).toContain('Leonard’s Café Court')
    expect(drawn(steps[1])).toContain('Leonard’s Café Court')
    expect(drawn(steps[1])).toContain('leonards-cafe-court.plotline.fit')
    expect(read(steps[3])).toContain('leonards-cafe-court.plotline.fit')
    for (const step of steps) {
      expect(shown(step)).not.toContain(sample.name)
      expect(shown(step)).not.toContain('yourvenue')
    }
    // The city and the courts still wait for theirs.
    expect(read(steps[0])).toContain(sample.city)
    expect(read(steps[0])).toContain(sample.courts)
  })

  it('goes back to the stand-ins when the name is cleared', () => {
    const { steps } = renderSection()
    fill('venueName', 'Sample Pickle Park')
    fill('venueName', '')
    expect(read(steps[0])).toContain(sample.name)
    expect(read(steps[3])).toContain('yourvenue.plotline.fit')
    expect(shown(steps[0])).not.toContain('Sample Pickle Park')
  })

  it('the city, on its own', () => {
    const { steps } = renderSection()
    fill('location', 'Mandaue')
    expect(read(steps[0])).toContain('Mandaue')
    expect(read(steps[0])).not.toContain(sample.city)
    expect(read(steps[0])).toContain(sample.name)
    expect(read(steps[0])).toContain(sample.courts)
  })

  it.each([
    ['1', /(?<!\d)1 court(?!s)/],
    ['3', /(?<!\d)3 courts/],
    ['50', /(?<!\d)50 courts/],
    ['999', /(?<!\d)50 courts/],
  ])('the number of courts: "%s"', (typed, words) => {
    const { steps } = renderSection()
    fill('courts', typed)
    expect(read(steps[0])).toMatch(words)
    expect(read(steps[0])).not.toContain(sample.courts)
  })

  it.each(['0', 'abc'])('keeps the stand-in while "%s" isn’t a number of courts', (typed) => {
    const { steps } = renderSection()
    fill('courts', typed)
    expect(read(steps[0])).toContain(sample.courts)
    expect(read(steps[0])).not.toMatch(/\d courts?\b|NaN/)
  })

  it('writes an 80-character name with no spaces in full, and cuts its address at 40', () => {
    const { steps } = renderSection()
    fill('venueName', 'P'.repeat(80))
    expect(read(steps[0])).toContain('P'.repeat(80))
    expect(drawn(steps[1])).toContain('P'.repeat(80))
    expect(read(steps[3])).toContain(`${'p'.repeat(40)}.${site.domain}`)
    expect(shown(steps[3])).not.toContain('p'.repeat(41))
  })

  it('a name of symbols only shows as typed, with the stand-in address', () => {
    const { steps, court } = renderSection()
    fill('venueName', '★ ★ ★')
    expect(read(steps[0])).toContain('★ ★ ★')
    expect(read(steps[3])).toContain('yourvenue.plotline.fit')
    expect(court).toHaveClass('hp-court-live')
  })
})

describe('HowItWorks: the court (T11.3)', () => {
  it('starts the ball (hp-court-live) only once there’s a name, not with the city or the courts', () => {
    const { section, court } = renderSection()
    expect(section.querySelectorAll('.hp-court')).toHaveLength(1)
    expect(court).not.toHaveClass('hp-court-live')
    fill('location', 'Mandaue')
    fill('courts', '4')
    expect(court).not.toHaveClass('hp-court-live')
    fill('venueName', 'Sample Pickle Park')
    expect(court).toHaveClass('hp-court-live')
    fill('venueName', '')
    expect(court).not.toHaveClass('hp-court-live')
  })

  it('has the steps on it, and the words in its kitchen, hidden from screen readers with the net and the ball', () => {
    const { section, list, court } = renderSection()
    expect(court).toContainElement(list)
    expect(howItWorks.kitchen).toHaveLength(2)
    for (const words of howItWorks.kitchen) {
      expect(shown(court)).toContain(words)
      expect(read(section)).not.toContain(words)
    }
  })

  it('hides the drawn page of step 2 too: its name, address and prices aren’t read out', () => {
    const { steps } = renderSection()
    fill('venueName', 'Sample Pickle Park')
    for (const words of ['Sample Pickle Park', 'plotline.fit', '₱', sample.booked]) expect(read(steps[1])).not.toContain(words)
  })

  it('draws the page’s photos from files that are there, with no text of their own', () => {
    const { steps } = renderSection()
    const photos = [...steps[1].querySelectorAll('img')]
    expect(photos.length).toBeGreaterThan(0)
    expect(photos).toHaveLength(howItWorks.photos.length)
    for (const img of photos) {
      expect(img).toHaveAttribute('alt', '')
      const src = img.getAttribute('src') ?? ''
      expect(src).toMatch(/^\/./)
      expect(existsSync(resolve(process.cwd(), 'public', src.slice(1))), src).toBe(true)
    }
  })

  it('has nothing to press in a drawing, and no picture without a text or aria-hidden', () => {
    const { section } = renderSection()
    expect(section.querySelectorAll('[aria-hidden="true"] :is(a, button, input, [tabindex])')).toHaveLength(0)
    for (const svg of section.querySelectorAll('svg')) {
      expect(Boolean(svg.closest('[aria-hidden="true"]')) || Boolean(svg.getAttribute('aria-label')?.trim())).toBe(true)
    }
  })
})

describe('HowItWorks: the claims, the assisted setup of court-booking-system T41.5 (T11.3)', () => {
  const [details, build, check, launch] = howItWorks.steps

  it('step 1: the venue gives its details, the three the form asks for', () => {
    expect(details.title).toMatch(/you tell us/i)
    for (const answer of [/name/i, /city/i, /courts/i]) expect(details.body).toMatch(answer)
  })

  it('step 2: we build the page', () => {
    expect(build.title).toMatch(/we build/i)
  })

  it('step 3: the venue checks it, the link kept private, before anyone has it', () => {
    expect(check.title).toMatch(/you check/i)
    expect(`${build.body} ${check.body}`).toMatch(/link\b.*\bprivate|private\b.*\blink/i)
    expect(check.body).toMatch(/before anyone/i)
  })

  it('step 4: we launch together, and the staff are shown how', () => {
    expect(launch.title).toMatch(/we launch together/i)
    expect(launch.body).toMatch(/\b(train|show|teach|walk)\b.*\b(staff|team)\b/i)
  })

  it('step 4: the QR code to show at the counter, the one the admin downloads (SPEC §3.1 row 1b), and no printed poster', () => {
    const { section, steps } = renderSection()
    expect(read(steps[3])).toMatch(/\bQR code at the counter\b/i)
    expect(shown(section)).not.toMatch(/poster|\bprint/i)
  })
})
