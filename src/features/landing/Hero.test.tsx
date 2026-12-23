/// <reference types="node" />
// T11.1 The redesigned hero (TASKS.md Milestone 11): the court photo, "Fill your hours.", its two links, and "On
// Plotline now: …", the names of up to three venues from the live feed (no line while it loads, fails or is empty).
// T11.2 puts the two-step form in it, at #contact (what the form does: src/features/contact/VenueForm.test.tsx).
// Plan names: `Hero` from ./Hero (section class `hp-hero`), `usePublicVenues`, `hero` in src/config/site.ts.
// Words: designs/homepage-final/mock.html. Widths and themes are checked in the browser (e2e).
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { contact, contactAnchor, hero } from '../../config/site'
import { ApiError } from '../../lib/queryClient'
import type { PublicVenue } from '../venues/api'
import { usePublicVenues } from '../venues/hooks'
import { Hero } from './Hero'
import { VenueDraftProvider } from './VenueDraftProvider'

// No network: the read and the form's send are mocked at their api modules.
const fetchPublicVenues = vi.fn<() => Promise<PublicVenue[]>>()
vi.mock('../venues/api', () => ({ fetchPublicVenues: () => fetchPublicVenues(), DEMO_SLUG: 'claudex-courts' }))
vi.mock('../contact/api', () => ({ sendContact: vi.fn() }))
vi.mock('../../components/Turnstile', () => ({ Turnstile: () => null }))

const venue = (name: string, i = 0): PublicVenue => ({
  slug: `venue-${i}`,
  name,
  city: 'Cebu City',
  logoUrl: null,
  url: `https://venue-${i}.plotline.fit`,
})
const venues = (...names: string[]) => names.map(venue)

/** The feed's state, drawn beside the hero from the same query, so a test can wait for it. */
function FeedStatus() {
  return <output data-testid="feed">{usePublicVenues().status}</output>
}

function renderHero() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { container } = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <VenueDraftProvider>
          <Hero />
        </VenueDraftProvider>
      </MemoryRouter>
      <FeedStatus />
    </QueryClientProvider>,
  )
  const section = container.querySelector<HTMLElement>('section.hp-hero')
  if (!section) throw new Error('no section.hp-hero')
  return section
}

async function renderSettled(status: 'success' | 'error') {
  const section = renderHero()
  await waitFor(() => expect(screen.getByTestId('feed')).toHaveTextContent(status))
  return section
}

/** The hero's text beside its form ("Step 1 of 2" isn't about venues), with every run of spaces (line breaks, no-break spaces) as one. */
function text(el: HTMLElement): string {
  const copy = el.cloneNode(true) as HTMLElement
  copy.querySelector('#contact')?.remove()
  return (copy.textContent ?? '').replace(/\s+/g, ' ')
}

/** The hero with nothing about venues in it: no line, no message, no count. The rest is all there. */
function expectNoVenueLine(section: HTMLElement) {
  expect(text(section)).not.toMatch(/on plotline now/i)
  expect(text(section)).not.toMatch(/loading|error|failed|could not|couldn.t|try again|no venues|\d/i)
  expect(within(section).getByRole('heading', { level: 1, name: hero.title })).toBeInTheDocument()
  expect(within(section).getByRole('link', { name: hero.primaryCta })).toBeInTheDocument()
}

beforeEach(() => {
  fetchPublicVenues.mockReset()
  fetchPublicVenues.mockResolvedValue([])
})

describe('Hero: words and links (T11.1)', () => {
  it('has one h1, "Fill your hours.", and the lead', () => {
    const section = renderHero()
    const headings = within(section).getAllByRole('heading', { level: 1 })
    expect(headings).toHaveLength(1)
    expect(headings[0]).toHaveTextContent(/^Fill your hours\.$/)
    expect(within(section).getByText(hero.lead)).toBeInTheDocument()
  })

  it('"Get your venue online" goes to the contact form (#contact)', () => {
    const section = renderHero()
    expect(contactAnchor).toBe('#contact')
    expect(within(section).getByRole('link', { name: 'Get your venue online' })).toHaveAttribute('href', '#contact')
  })

  it('"Here to play? Find a court" goes to the venues (#venues)', () => {
    const section = renderHero()
    expect(within(section).getByRole('link', { name: 'Here to play? Find a court' })).toHaveAttribute('href', '#venues')
  })

  it('leaves out the old hero: no eyebrow, promises, phone mockup or live demo button', () => {
    const section = renderHero()
    expect(section.querySelector('.eyebrow, .promises, .phone')).toBeNull()
    expect(within(section).queryByRole('list')).toBeNull()
    expect(within(section).queryByRole('link', { name: /live demo/i })).toBeNull()
  })
})

describe('Hero: the form (T11.2)', () => {
  it('holds the two-step form at #contact, on step 1, where "Get your venue online" goes', () => {
    const section = renderHero()
    const card = section.querySelector<HTMLElement>(contactAnchor)
    expect(card).not.toBeNull()
    expect(within(card!).getByText(contact.stepOneTitle)).toBeVisible()
    expect(within(card!).getByText(contact.stepNote(1))).toBeVisible()
    expect(within(card!).getByLabelText(contact.fields.venueName)).toBeVisible()
    expect(within(card!).getByRole('button', { name: contact.continue })).toBeEnabled()
    expect(within(section).getAllByRole('button', { name: contact.continue })).toHaveLength(1)
  })
})

describe('Hero: "On Plotline now", from the live feed (T11.1)', () => {
  it('no line while the feed loads', () => {
    fetchPublicVenues.mockReturnValue(new Promise(() => {}))
    const section = renderHero()
    expect(screen.getByTestId('feed')).toHaveTextContent('pending')
    expectNoVenueLine(section)
  })

  it('no line, and no error, when the feed fails', async () => {
    fetchPublicVenues.mockRejectedValue(new ApiError('relation unavailable', '42P01'))
    expectNoVenueLine(await renderSettled('error'))
  })

  it('no line when the feed is empty', async () => {
    fetchPublicVenues.mockResolvedValue([])
    expectNoVenueLine(await renderSettled('success'))
  })

  it('one venue: its name alone', async () => {
    fetchPublicVenues.mockResolvedValue(venues('Leonard’s Pickleball'))
    expect(text(await renderSettled('success'))).toContain('On Plotline now: Leonard’s Pickleball.')
  })

  it('two venues: "A and B"', async () => {
    fetchPublicVenues.mockResolvedValue(venues('Leonard’s Pickleball', 'PRJ Pickle Court'))
    expect(text(await renderSettled('success'))).toContain('On Plotline now: Leonard’s Pickleball and PRJ Pickle Court.')
  })

  it('three venues: "A, B and C", in the feed’s order', async () => {
    fetchPublicVenues.mockResolvedValue(venues('Leonard’s Pickleball', 'PRJ Pickle Court', 'Three S Paddle Court'))
    expect(text(await renderSettled('success'))).toContain(
      'On Plotline now: Leonard’s Pickleball, PRJ Pickle Court and Three S Paddle Court.',
    )
  })

  it('24 venues: only the first three, with no count of the rest', async () => {
    const many = Array.from({ length: 24 }, (_, i) => `Court ${String.fromCharCode(65 + i)}`)
    fetchPublicVenues.mockResolvedValue(venues(...many))
    const section = await renderSettled('success')
    expect(text(section)).toContain('On Plotline now: Court A, Court B and Court C.')
    for (const name of many.slice(3)) expect(text(section), name).not.toContain(name)
    expect(text(section)).not.toMatch(/\d|\bmore\b|\bothers\b/i)
  })

  it('writes an 80-character name with no spaces in full', async () => {
    const long = 'P'.repeat(80)
    fetchPublicVenues.mockResolvedValue(venues(long, 'PRJ Pickle Court'))
    expect(text(await renderSettled('success'))).toContain(`On Plotline now: ${long} and PRJ Pickle Court.`)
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

describe('Hero: the court photo (T11.1)', () => {
  function photo() {
    const pictures = renderHero().querySelectorAll('picture')
    expect(pictures).toHaveLength(1)
    const img = pictures[0].querySelector('img')
    if (!img) throw new Error('no img in the picture')
    return { picture: pictures[0], img }
  }

  it('is /home/hero.webp, and /home/hero-phone.webp up to 820 px', () => {
    const { picture, img } = photo()
    expect(img).toHaveAttribute('src', '/home/hero.webp')
    const sources = [...picture.querySelectorAll('source')]
    expect(sources).toHaveLength(1)
    expect(sources[0].getAttribute('media')).toMatch(/^\(\s*max-width:\s*820px\s*\)$/)
    expect(sources[0].getAttribute('srcset')).toMatch(/^\/home\/hero-phone\.webp(\s|$)/)
  })

  it('loads right away, before the rest: eager and high priority', () => {
    const { img } = photo()
    expect(img).toHaveAttribute('loading', 'eager')
    expect(img).toHaveAttribute('fetchpriority', 'high')
  })

  it('has a width and a height in the photo’s own proportions, so it doesn’t shift the layout', () => {
    const { img } = photo()
    const width = Number(img.getAttribute('width'))
    const height = Number(img.getAttribute('height'))
    expect(width).toBeGreaterThan(0)
    expect(height).toBeGreaterThan(0)
    const [w, h] = webpSize(readFileSync(resolve(process.cwd(), 'public/home/hero.webp')))
    expect(width / height).toBeCloseTo(w / h, 2)
  })

  it('says what it shows, a court, in its alt text', () => {
    expect(photo().img.getAttribute('alt')).toMatch(/\bcourt\b/i)
  })
})
