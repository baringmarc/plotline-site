/// <reference types="node" />
// T11.7 "Players already book here" (TASKS.md Milestone 11): #venues, the live feed as cards. One is large, with its
// photo; the others have their logo or first letter; then the demo venue's card, "<name>, next" to the form, the
// approved reviews, and a line to Paddle Stack. Replaces the centred row and the slider of T3.1, whose rules still hold:
// an empty or failed feed shows the demo, never an error or a zero, and the demo venue is never one of the venues.
// Plan names: `VenuesSection` (section id `venues`), `venues` and `stackLink` in src/config/site.ts (its words:
// src/config/content.test.ts), `venuePhotos` in src/config/venuePhotos.ts (its own test beside it), `useVenueDraft`,
// `Reviews` (its tests: src/features/reviews/Reviews.test.tsx), and the classes `hp-venue`, `hp-venue-large`,
// `hp-venue-logo`, `hp-venue-own`, `hp-venue-demo`, `hp-venue-next`, `hp-venue-wait`, `hp-venue-stack`.
// The feed's own rules (at most 24, by name, the demo left out): api.test.ts and hooks.test.tsx, unchanged.
// Layouts, themes and axe need a browser: e2e/landing.spec.ts.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { contactAnchor, reviews, site, stackLink, venues } from '../../config/site'
import { ApiError } from '../../lib/queryClient'
import { useVenueDraft } from '../landing/draft'
import { VenueDraftProvider } from '../landing/VenueDraftProvider'
import type { PublicReview } from '../reviews/api'
import type { PublicVenue } from './api'
import { VenuesSection } from './VenuesSection'

// No network: both reads are mocked at their api modules.
const fetchPublicVenues = vi.fn<() => Promise<PublicVenue[]>>()
vi.mock('./api', () => ({ fetchPublicVenues: () => fetchPublicVenues(), DEMO_SLUG: 'claudex-courts' }))
const fetchApprovedReviews = vi.fn<() => Promise<PublicReview[]>>()
vi.mock('../reviews/api', () => ({ fetchApprovedReviews: () => fetchApprovedReviews(), sendReview: vi.fn() }))

/** The real photos and logos, and a second venue with a photo. */
const SECOND_PHOTO = { src: '/home/second.webp', width: 900, height: 600, alt: 'Two courts under the lights' }
vi.mock('../../config/venuePhotos', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../config/venuePhotos')>()
  return {
    ...real,
    venuePhotos: {
      ...real.venuePhotos,
      'second-photo': { photo: { src: '/home/second.webp', width: 900, height: 600, alt: 'Two courts under the lights' } },
    },
  }
})

// ---------- the section, with a stand-in for the form ----------

/** What a visitor does in the form, one button for each. */
function Form() {
  const { fields, set, next, send } = useVenueDraft()
  const stepOne = () => {
    set('location', 'Pasig')
    set('courts', '3')
  }
  const stepTwo = () => {
    set('firstName', 'Ana')
    set('lastName', 'Reyes')
    set('phone', '09171234567')
    set('email', 'ana@example.com')
    set('consent', true)
  }
  return (
    <>
      <input aria-label="venue name" value={fields.venueName} onChange={(e) => set('venueName', e.target.value)} />
      <button type="button" onClick={stepOne}>
        fill step 1
      </button>
      <button type="button" onClick={next}>
        continue
      </button>
      <button type="button" onClick={stepTwo}>
        fill step 2
      </button>
      <button type="button" onClick={() => send('', () => Promise.resolve())}>
        send
      </button>
    </>
  )
}

const typeName = (value: string) => fireEvent.change(screen.getByLabelText('venue name'), { target: { value } })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

function renderSection(): HTMLElement {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { container } = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <VenueDraftProvider>
          <Form />
          <VenuesSection />
        </VenueDraftProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  const section = container.querySelector<HTMLElement>('section#venues')
  if (!section) throw new Error('no section#venues')
  return section
}

/** The section once the feed has answered: nothing in it is loading. */
async function renderSettled(): Promise<HTMLElement> {
  const section = renderSection()
  await waitFor(() => {
    expect(fetchPublicVenues).toHaveBeenCalled()
    expect(within(section).queryByRole('status')).toBeNull()
  })
  return section
}

// ---------- the feed ----------

function venue(slug: string, name: string, over: Partial<PublicVenue> = {}): PublicVenue {
  return { slug, name, city: 'Cebu City', logoUrl: null, url: `https://${slug}.plotline.fit`, ...over }
}

/** The one venue with a photo in the config. */
const LEONARDS = venue('leonards', 'Leonard’s Pickleball', { city: 'Cebu' })

/** `count` venues, "A Courts", "B Courts" and on; at `photoAt`, the one with a photo. */
function feedOf(count: number, photoAt?: number): PublicVenue[] {
  return Array.from({ length: count }, (_, i) =>
    i === photoAt ? LEONARDS : venue(`court-${i + 1}`, `${String.fromCharCode(65 + i)} Courts`),
  )
}

// ---------- reading the cards ----------

/** The one element with that class. */
function part(section: HTMLElement, name: string): HTMLElement {
  const found = section.querySelectorAll<HTMLElement>(`.${name}`)
  expect(found, `.${name}`).toHaveLength(1)
  return found[0]
}

/** The cards of real venues a visitor sees, in the page's order. */
const venueCards = (section: HTMLElement) =>
  [...section.querySelectorAll<HTMLElement>('.hp-venue, .hp-venue-large')].filter(
    (el) => !el.matches('.hp-venue-demo, .hp-venue-next, .hp-venue-wait') && !el.closest('[hidden]'),
  )

/** The one link a card has: the card itself, or in it. */
function linkOf(card: HTMLElement): HTMLAnchorElement {
  const links = [card, ...card.querySelectorAll('*')].filter((el): el is HTMLAnchorElement => el.matches('a[href]'))
  expect(links, 'one link in the card').toHaveLength(1)
  return links[0]
}

/** Where each card leads, in order: it tells which venue it is. */
const urls = (section: HTMLElement) => venueCards(section).map((card) => linkOf(card).getAttribute('href'))

function expectNewTab(link: HTMLElement) {
  expect(link).toHaveAttribute('target', '_blank')
  expect(link).toHaveAttribute('rel', expect.stringContaining('noreferrer'))
}

const logoOf = (card: HTMLElement) => card.querySelector<HTMLImageElement>('img.hp-venue-logo, .hp-venue-logo img')
const comesBefore = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
const showAll = (section: HTMLElement, total: number) => within(section).queryByRole('button', { name: venues.showAll(total) })

/** Visitors never see an error or a zero in this section. */
function expectNoErrorOrZero(section: HTMLElement) {
  const text = section.textContent ?? ''
  expect(text).not.toMatch(/error|could not|couldn.t|failed|went wrong|try again|unavailable/i)
  expect(text).not.toMatch(/(^|[^\d])0([^\d]|$)/)
  expect(text).not.toMatch(/no venues/i)
  expect(text).not.toMatch(/null|undefined/)
}

/** Our own words in the section's `<p>` elements (T2.1, 90 at most); a visitor's review isn't ours. */
const bodyWords = (section: HTMLElement) =>
  [...section.querySelectorAll('p')]
    .filter((p) => !p.closest('#reviews, [hidden], [aria-hidden="true"], .sr-only'))
    .reduce((n, p) => n + (p.textContent ?? '').trim().split(/\s+/).filter(Boolean).length, 0)

function expectDemoCard(section: HTMLElement) {
  const card = part(section, 'hp-venue-demo')
  expect(card).toHaveTextContent(venues.demo.title)
  expect(card).toHaveTextContent(venues.demo.body)
  const link = linkOf(card)
  expect(link).toHaveAccessibleName(expect.stringContaining(venues.demo.open))
  expect(link).toHaveAttribute('href', site.demoUrl)
  expectNewTab(link)
  // and nowhere else in the section
  expect(section.querySelectorAll(`a[href^="${site.demoUrl}"]`)).toHaveLength(1)
}

beforeEach(() => {
  fetchPublicVenues.mockReset()
  fetchPublicVenues.mockResolvedValue([])
  fetchApprovedReviews.mockReset()
  fetchApprovedReviews.mockResolvedValue([])
})

// ---------- the feed's states ----------

describe('VenuesSection while the feed loads (T11.7)', () => {
  beforeEach(() => {
    fetchPublicVenues.mockReturnValue(new Promise(() => {}))
  })

  it('shows skeleton cards in one status that says what is loading, and no venue', () => {
    const section = renderSection()
    const status = within(section).getByRole('status', { name: venues.loading })
    expect(within(section).getAllByRole('status')).toHaveLength(1)
    expect(status.matches('.hp-venue-wait') || status.querySelector('.hp-venue-wait') !== null).toBe(true)
    expect(venueCards(section)).toHaveLength(0)
    expect(within(section).getAllByRole('heading', { level: 2 })).toHaveLength(1)
    expectNoErrorOrZero(section)
  })

  it('still leads to the demo venue (T3.1)', () => {
    expect(renderSection().querySelectorAll(`a[href="${site.demoUrl}"]`)).toHaveLength(1)
  })
})

describe.each([
  ['an empty feed', () => fetchPublicVenues.mockResolvedValue([])],
  ['a feed that fails', () => fetchPublicVenues.mockRejectedValue(new ApiError('relation unavailable', '42P01'))],
])('VenuesSection with %s (T11.7)', (_, answer) => {
  beforeEach(() => {
    answer()
  })

  it('is headed by the demo’s title and lead, and doesn’t say players already book here', async () => {
    const section = await renderSettled()
    expect(within(section).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([venues.titleDemo])
    expect(within(section).getByText(venues.leadDemo)).toBeVisible()
    expect(within(section).queryByText(venues.title)).toBeNull()
    expect(within(section).queryByText(venues.lead)).toBeNull()
  })

  it('shows the demo venue’s card and the "next" card, and no other', async () => {
    const section = await renderSettled()
    expectDemoCard(section)
    const next = part(section, 'hp-venue-next')
    expect(comesBefore(part(section, 'hp-venue-demo'), next)).toBe(true)
    expect(next).toHaveTextContent(venues.next.title(venues.next.sample))
    expect(venueCards(section)).toHaveLength(0)
    expect(section.querySelector('.hp-venue-wait')).toBeNull()
    expect(within(section).queryByRole('button')).toBeNull()
  })

  it('names no venue from the photo config: the feed alone decides who is shown', async () => {
    const section = await renderSettled()
    expect(section.textContent).not.toMatch(/Leonard|Three S/)
    expect(section.innerHTML).not.toMatch(/\/home\/(leonards|three-s|second)\.webp/)
  })

  it('shows no error and no zero, and keeps to 90 words of body copy (T2.1)', async () => {
    const section = await renderSettled()
    expect(within(section).getByRole('heading', { level: 2, name: venues.titleDemo })).toBeVisible()
    expectNoErrorOrZero(section)
    expect(section.textContent).not.toContain('relation')
    expect(bodyWords(section)).toBeLessThanOrEqual(90)
  })
})

// ---------- with venues ----------

/** How many venues show before the button is pressed. */
const AT_FIRST = 6

/** 1, 3, 6, 7 and 24 venues, with no photo in the feed and with one at the start, in the middle and at the end. */
const FEEDS = [1, 3, 6, 7, 24].flatMap((count) =>
  [...new Set([undefined, 0, Math.floor(count / 2), count - 1])].map((photoAt) => ({
    count,
    photoAt,
    where: photoAt === undefined ? 'none with a photo' : `number ${photoAt + 1} with a photo`,
  })),
)

describe.each(FEEDS)('VenuesSection with $count in the feed, $where (T11.7)', ({ count, photoAt }) => {
  const feed = feedOf(count, photoAt)
  /** The one with the photo first, then the feed's order. */
  const inOrder = [...feed.filter((v) => v === LEONARDS), ...feed.filter((v) => v !== LEONARDS)].map((v) => v.url)

  it('puts the venue with a photo first and large, the others in the feed’s order, six at most, then the demo and "next"', async () => {
    fetchPublicVenues.mockResolvedValue(feed)
    const section = await renderSettled()
    expect(within(section).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([venues.title])
    expect(within(section).getByText(venues.lead)).toBeVisible()
    expect(within(section).queryByText(venues.titleDemo)).toBeNull()
    expect(within(section).queryByText(venues.leadDemo)).toBeNull()

    expect(urls(section)).toEqual(inOrder.slice(0, AT_FIRST))
    const large = [...section.querySelectorAll<HTMLElement>('.hp-venue-large')]
    expect(large.map((card) => linkOf(card).getAttribute('href'))).toEqual(photoAt === undefined ? [] : [LEONARDS.url])

    expectDemoCard(section)
    const demo = part(section, 'hp-venue-demo')
    expect(comesBefore(venueCards(section).at(-1)!, demo)).toBe(true)
    expect(comesBefore(demo, part(section, 'hp-venue-next'))).toBe(true)
    expectNoErrorOrZero(section)
  })

  it(count > AT_FIRST ? 'shows them all with one button, which then goes away' : 'needs no button to show them all', async () => {
    fetchPublicVenues.mockResolvedValue(feed)
    const section = await renderSettled()
    if (count > AT_FIRST) {
      expect(urls(section)).toHaveLength(AT_FIRST)
      fireEvent.click(showAll(section, count)!)
    }
    expect(urls(section)).toEqual(inOrder)
    expect(within(section).queryByRole('button')).toBeNull()
    expect(comesBefore(venueCards(section).at(-1)!, part(section, 'hp-venue-demo'))).toBe(true)
    expectNoErrorOrZero(section)
    expect(bodyWords(section)).toBeLessThanOrEqual(90)
  })
})

describe('VenuesSection, a venue’s card (T11.7)', () => {
  it('is one link to the venue’s own page, in a new tab, with its name, its city and "Book a court"', async () => {
    const feed = [LEONARDS, venue('acme-courts', 'Acme Courts', { city: 'Davao City' })]
    fetchPublicVenues.mockResolvedValue(feed)
    const section = await renderSettled()
    const cards = venueCards(section)
    expect(cards).toHaveLength(2)
    cards.forEach((card, i) => {
      for (const words of [feed[i].name, feed[i].city!, venues.book]) expect(card).toHaveTextContent(words)
      const link = linkOf(card)
      expect(link).toHaveAttribute('href', `https://${feed[i].slug}.plotline.fit`)
      expect(link).toHaveAccessibleName(expect.stringContaining(feed[i].name))
      expectNewTab(link)
    })
  })

  it('large: has the photo from the config, at its own size, with words for it', async () => {
    fetchPublicVenues.mockResolvedValue([LEONARDS])
    const photo = part(await renderSettled(), 'hp-venue-large').querySelector('img[src="/home/leonards.webp"]')
    expect(photo).not.toBeNull()
    expect(photo).toHaveAttribute('width', '1100')
    expect(photo).toHaveAttribute('height', '827')
    expect(photo?.getAttribute('alt')?.trim()).toBeTruthy()
  })

  it('large: is the first in the feed of two with a photo; the other keeps its place, at the size of the rest', async () => {
    const second = venue('second-photo', 'Bravo Courts')
    fetchPublicVenues.mockResolvedValue([venue('alpha', 'Alpha Courts'), second, venue('charlie', 'Charlie Courts'), LEONARDS])
    const section = await renderSettled()
    expect(urls(section)).toEqual(['second-photo', 'alpha', 'charlie', 'leonards'].map((slug) => `https://${slug}.plotline.fit`))
    const photo = part(section, 'hp-venue-large').querySelector(`img[src="${SECOND_PHOTO.src}"]`)
    expect(photo).toHaveAttribute('alt', SECOND_PHOTO.alt)
    const last = venueCards(section)[3]
    expect(last).toHaveClass('hp-venue')
    expect(last.querySelector('img')).toBeNull()
    expect(last.querySelector('.hp-venue-logo')).toHaveTextContent(/^L$/)
  })

  // The feed's picture is the venue's banner, else its first court photo (PLATFORM.md §4): it fills its square, where a
  // logo of ours (`hp-venue-own`) fits inside it. How each is cut needs a browser.
  it('has the feed’s picture, which says nothing the name doesn’t', async () => {
    const logoUrl = 'http://localhost:55321/storage/v1/object/public/venue-media/acme/logo.png'
    fetchPublicVenues.mockResolvedValue([venue('acme-courts', 'Acme Courts', { logoUrl })])
    const logo = logoOf(venueCards(await renderSettled())[0])
    expect(logo).toHaveAttribute('src', logoUrl)
    expect(logo).toHaveAttribute('alt', '')
    expect(logo).not.toHaveClass('hp-venue-own')
  })

  const BANNER = 'http://localhost:55321/storage/v1/object/public/venue-media/three-s/banner.png'
  it.each([
    ['ours while its feed has none', null, '/home/three-s.webp'],
    ['the feed’s once there is one', BANNER, BANNER],
  ])('of a venue we hold a logo for has %s', async (_, logoUrl, src) => {
    fetchPublicVenues.mockResolvedValue([venue('three-s-paddle-court', 'Three S Paddle Court', { logoUrl })])
    const section = await renderSettled()
    expect(section.querySelector('.hp-venue-large')).toBeNull()
    const card = venueCards(section)[0]
    expect([...card.querySelectorAll('img')].map((img) => img.getAttribute('src'))).toEqual([src])
    const logo = logoOf(card)!
    expect(logo).toHaveAttribute('alt', '')
    expect(logo.classList.contains('hp-venue-own')).toBe(logoUrl === null)
  })

  it('has the first letter, uppercased, with no logo anywhere, and leaves out a missing city', async () => {
    fetchPublicVenues.mockResolvedValue([venue('banana-courts', 'banana Courts', { city: null })])
    const card = venueCards(await renderSettled())[0]
    expect(card.querySelector('img')).toBeNull()
    expect(card.querySelector('.hp-venue-logo')).toHaveTextContent(/^B$/)
    expect(card).toHaveTextContent('banana Courts')
    expect(card.textContent).not.toMatch(/null|undefined/)
  })

  it('writes an 80-character name with no spaces in full, on the large card and on the others', async () => {
    const long = 'W'.repeat(80)
    fetchPublicVenues.mockResolvedValue([
      { ...LEONARDS, name: long, city: null },
      venue('long-courts', long, { city: null }),
    ])
    const section = await renderSettled()
    const cards = venueCards(section)
    expect(cards).toHaveLength(2)
    for (const card of cards) expect(within(section).getAllByText(long).some((el) => card.contains(el))).toBe(true)
    expect(cards[1].querySelector('.hp-venue-logo')).toHaveTextContent(/^W$/)
  })
})

// ---------- "<name>, next" ----------

describe('VenuesSection, the "next" card (T11.7)', () => {
  /** The step the card says the form is at: exactly one of the three. */
  function step(section: HTMLElement) {
    const said = [...venues.next.steps, venues.next.sent].filter((words) => part(section, 'hp-venue-next').textContent?.includes(words))
    expect(said).toHaveLength(1)
    return said[0]
  }

  it.each([
    ['an empty feed', []],
    ['venues in the feed', feedOf(3, 0)],
  ])('with %s: "Your courts, next", then the name typed, and a link to the form', async (_, feed) => {
    fetchPublicVenues.mockResolvedValue(feed)
    const section = await renderSettled()
    const next = () => part(section, 'hp-venue-next')
    expect(next()).toHaveTextContent(venues.next.title(venues.next.sample))
    expect(linkOf(next())).toHaveAttribute('href', contactAnchor)
    expect(step(section)).toBe(venues.next.steps[0])

    typeName('Sample Pickle Park')
    expect(next()).toHaveTextContent('Sample Pickle Park, next')
    expect(next()).not.toHaveTextContent(venues.next.sample)
    typeName('')
    expect(next()).toHaveTextContent(venues.next.title(venues.next.sample))
  })

  it('takes a name of spaces for none, drops the spaces around one, and writes 80 characters in full', async () => {
    const section = await renderSettled()
    /** The words of each of the card's elements, exactly as written. */
    const says = () => [...part(section, 'hp-venue-next').querySelectorAll('*')].map((el) => el.textContent)
    typeName('   ')
    expect(says()).toContain(venues.next.title(venues.next.sample))
    typeName('  Sample Pickle Park ')
    expect(says()).toContain('Sample Pickle Park, next')
    typeName('P'.repeat(80))
    expect(says()).toContain(`${'P'.repeat(80)}, next`)
  })

  it('follows the form: step 1, step 2, then sent, still in the venue’s name', async () => {
    const section = await renderSettled()
    typeName('Sample Pickle Park')
    press('fill step 1')
    expect(step(section)).toBe(venues.next.steps[0])
    press('continue')
    expect(step(section)).toBe(venues.next.steps[1])
    press('fill step 2')
    press('send')
    await waitFor(() => expect(step(section)).toBe(venues.next.sent))
    expect(part(section, 'hp-venue-next')).toHaveTextContent('Sample Pickle Park, next')
    expect(linkOf(part(section, 'hp-venue-next'))).toHaveAttribute('href', contactAnchor)
  })

  it('stays on step 1 when Continue finds something missing', async () => {
    const section = await renderSettled()
    typeName('Sample Pickle Park')
    press('continue')
    expect(step(section)).toBe(venues.next.steps[0])
  })
})

// ---------- under the cards ----------

describe('VenuesSection, under the cards (T11.7)', () => {
  const REVIEW: PublicReview = {
    id: 'r1',
    name: 'Ana R.',
    venue: 'Acme Courts',
    quote: 'Booked our Tuesday game in a minute.',
    role: 'player',
    rating: 5,
  }

  it.each([
    ['an empty feed', () => fetchPublicVenues.mockResolvedValue([])],
    ['a feed that fails', () => fetchPublicVenues.mockRejectedValue(new ApiError('down', '500'))],
    ['venues in the feed', () => fetchPublicVenues.mockResolvedValue(feedOf(3, 1))],
  ])('with %s: the approved reviews, then a line to Paddle Stack', async (_, answer) => {
    answer()
    fetchApprovedReviews.mockResolvedValue([REVIEW])
    const section = await renderSettled()
    expect(await within(section).findByText(new RegExp(REVIEW.quote))).toBeVisible()
    const block = section.querySelector('#reviews')!
    const stack = part(section, 'hp-venue-stack')
    expect(comesBefore(part(section, 'hp-venue-next'), block)).toBe(true)
    expect(comesBefore(block, stack)).toBe(true)

    for (const words of [venues.stack.lead, venues.stack.link, venues.stack.note]) expect(stack).toHaveTextContent(words)
    expect(within(stack).getByRole('link', { name: venues.stack.link })).toHaveAttribute('href', stackLink.href)
  })

  it.each([
    ['none is approved', () => fetchApprovedReviews.mockResolvedValue([])],
    ['they can’t be read', () => fetchApprovedReviews.mockRejectedValue(new ApiError('down', '500'))],
    ['they are still loading', () => fetchApprovedReviews.mockReturnValue(new Promise(() => {}))],
  ])('says nothing about reviews when %s', async (_, answer) => {
    answer()
    fetchPublicVenues.mockResolvedValue(feedOf(3, 1))
    const section = await renderSettled()
    await waitFor(() => expect(fetchApprovedReviews).toHaveBeenCalled())
    expect(section.querySelector('#reviews')).toBeNull()
    expect(within(section).queryByText(reviews.title)).toBeNull()
    expect(section.textContent).not.toMatch(/review/i)
    expect(part(section, 'hp-venue-stack')).toBeVisible()
    expectNoErrorOrZero(section)
  })

  it('offers no trial, sign-up or monthly plan, not even in the line on Paddle Stack (SPEC §3.1)', async () => {
    fetchPublicVenues.mockResolvedValue(feedOf(3, 1))
    const section = await renderSettled()
    expect(part(section, 'hp-venue-stack')).toHaveTextContent(/no account needed/i)
    expect(section.textContent).not.toMatch(/trial|sign[ -]?up|\/month|per month|plan\b/i)
  })
})

describe('the old section’s styles (T11.7)', () => {
  it.each(['vcard', 'venue-demo', 'skeleton', 'rows2'])('.%s is gone from global.css, and not in stack.css (T11.9)', (name) => {
    for (const sheet of ['global.css', 'stack.css']) {
      const css = readFileSync(resolve(process.cwd(), 'src/styles', sheet), 'utf8')
      expect(css, sheet).not.toMatch(new RegExp(`\\.${name}(?![\\w-])`))
    }
  })
})
