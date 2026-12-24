/// <reference types="node" />
// T11.1 The redesigned hero (TASKS.md Milestone 11): the court photo, "Fill your hours." and its two links.
// T11.2 puts the two-step form in it, at #contact (what the form does: src/features/contact/VenueForm.test.tsx).
// T11.9 The hero names no venue and doesn't read the live feed (user, 2026-12-24; replaces T11.1's "On Plotline now: …").
// Its styles going too: "every class in home.css is on something" in src/unused.t119.test.ts.
// Plan names: `Hero` from ./Hero (section class `hp-hero`), `hero` in src/config/site.ts.
// Words: designs/homepage-final/mock.html. Widths and themes are checked in the browser (e2e).
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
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

/** The feed's state, read beside the hero as the venues section does on the page, so a test can wait for it. */
function FeedStatus() {
  return <output data-testid="feed">{usePublicVenues().status}</output>
}

function renderHero({ feed = true } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { container } = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <VenueDraftProvider>
          <Hero />
        </VenueDraftProvider>
      </MemoryRouter>
      {feed && <FeedStatus />}
    </QueryClientProvider>,
  )
  const section = container.querySelector<HTMLElement>('section.hp-hero')
  if (!section) throw new Error('no section.hp-hero')
  return section
}

/** The hero's text beside its form ("Step 1 of 2" isn't about venues), with every run of spaces (line breaks, no-break spaces) as one. */
function text(el: HTMLElement): string {
  const copy = el.cloneNode(true) as HTMLElement
  copy.querySelector('#contact')?.remove()
  return (copy.textContent ?? '').replace(/\s+/g, ' ')
}

/** The hero with no venue in it: beside the form only its title, its lead and its two links, and no message or count. */
function expectNoVenues(section: HTMLElement, feed: PublicVenue[] = []) {
  for (const v of feed) {
    expect(text(section)).not.toContain(v.name)
    expect(section.innerHTML).not.toContain(v.name)
    expect(section.innerHTML).not.toContain(v.url)
  }
  expect(text(section)).not.toMatch(/on plotline now/i)
  expect(text(section)).not.toMatch(/loading|error|failed|could not|couldn.t|try again|no venues|\d/i)
  const beside = (selector: string) => [...section.querySelectorAll(selector)].filter((el) => !el.closest('#contact')).map((el) => el.textContent)
  expect(beside('h1')).toEqual([hero.title])
  expect(beside('p')).toEqual([hero.lead])
  expect(beside('a')).toEqual([hero.primaryCta, hero.playerLink])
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

describe('Hero: no venue names, whatever the live feed says (T11.9)', () => {
  it('names no venue while the feed loads, and keeps no empty line for one', () => {
    fetchPublicVenues.mockReturnValue(new Promise(() => {}))
    const section = renderHero()
    expect(screen.getByTestId('feed')).toHaveTextContent('pending')
    expectNoVenues(section)
  })

  it.each<[string, PublicVenue[] | ApiError]>([
    ['failed', new ApiError('relation unavailable', '42P01')],
    ['empty', []],
    ['one venue', venues('Leonard’s Pickleball')],
    ['three venues', venues('Leonard’s Pickleball', 'PRJ Pickle Court', 'Three S Paddle Court')],
    ['24 venues, one with an 80-character name', venues('P'.repeat(80), ...Array.from({ length: 23 }, (_, i) => `Court ${String.fromCharCode(65 + i)}`))],
  ])('feed %s: names no venue, and the hero is the same as while it loaded', async (_, feed) => {
    if (feed instanceof ApiError) fetchPublicVenues.mockRejectedValue(feed)
    else fetchPublicVenues.mockResolvedValue(feed)
    const section = renderHero()
    expect(screen.getByTestId('feed')).toHaveTextContent('pending')
    const loading = section.innerHTML
    await waitFor(() => expect(screen.getByTestId('feed')).toHaveTextContent(feed instanceof ApiError ? 'error' : 'success'))
    expectNoVenues(section, feed instanceof ApiError ? [] : feed)
    expect(section.innerHTML).toBe(loading)
  })

  it('doesn’t read the feed: on its own, it asks for no venues', async () => {
    renderHero({ feed: false })
    await act(async () => {})
    expect(fetchPublicVenues).not.toHaveBeenCalled()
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
