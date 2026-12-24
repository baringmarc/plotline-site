// What the landing page may and may not say, in every section (SPEC §3.1 "Pricing claims" and "Feature claims", §6), and
// how many words it takes. Moved here from sections.test.tsx in T11.8, whose sections.tsx is gone; each section's own
// tests are next to it. A different fee in config, across the whole page: src/routes/LandingPage.test.tsx.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { adminDemo, adminTour, contactAnchor, hero, messageLink, navLinks } from '../../config/site'
import { VenuesSection } from '../venues/VenuesSection'
import { AdminTour } from './AdminTour'
import { BookingPreview } from './BookingPreview'
import { ClosingBand } from './ClosingBand'
import { DayBoard } from './DayBoard'
import { Faq } from './Faq'
import { Hero } from './Hero'
import { HowItWorks } from './HowItWorks'
import { Pricing } from './Pricing'
import { VenueDraftProvider } from './VenueDraftProvider'

// No network: the venue feed (T3.1), the reviews under it (T11.7) and the form's send (T11.2) are mocked at their api modules.
vi.mock('../venues/api', () => ({ fetchPublicVenues: () => Promise.resolve([]), DEMO_SLUG: 'claudex-courts' }))
vi.mock('../reviews/api', () => ({ fetchApprovedReviews: () => Promise.resolve([]), sendReview: vi.fn() }))
vi.mock('../contact/api', () => ({ sendContact: vi.fn() }))

/** What the sections need around them: an empty venue feed, seeded in the cache, the router and the form's draft with nothing typed. */
function Page({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    const c = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    c.setQueryData(['venues', 'public'], [])
    return c
  })
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <VenueDraftProvider>{children}</VenueDraftProvider>
      </MemoryRouter>
    </QueryClientProvider>
  )
}

/** Every section of the page, in its order. The venues are in their demo state (an empty feed; the others: VenuesSection.test.tsx). */
const SECTIONS = [
  ['Hero', Hero],
  ['HowItWorks', HowItWorks],
  ['BookingPreview', BookingPreview],
  ['DayBoard', DayBoard],
  ['AdminTour', AdminTour],
  ['Venues', VenuesSection],
  ['Pricing', Pricing],
  ['Faq', Faq],
  ['ClosingBand', ClosingBand],
] as const

const renderOne = (Section: () => ReactNode) =>
  render(
    <Page>
      <Section />
    </Page>,
  )

const renderAll = () =>
  render(
    <Page>
      {SECTIONS.map(([name, Section]) => (
        <Section key={name} />
      ))}
    </Page>,
  )

/** Features court-booking-system doesn't ship yet (SAAS-PLAN Phase 5 "Copy"; SPEC §3.1). */
const UNSHIPPED =
  /staff accounts?|booking alerts?|waitlist|skill level|reminder|logo|pay at the venue|pay when they arrive|walk-in|open play (sessions? )?(with )?slots|join open play|sign(s)? up for (open play|a session)/i

describe.each(SECTIONS)('%s', (_, Section) => {
  it('never mentions a trial, a sign-up or a monthly plan', () => {
    const { container } = renderOne(Section)
    expect(container.textContent).not.toMatch(/trial|sign[ -]?up|\/month|per month|plan\b/i)
  })

  it('claims no feature that has not shipped', () => {
    const { container } = renderOne(Section)
    expect(container.textContent).not.toMatch(UNSHIPPED)
  })

  it('names no processor, weekly bill or credit card', () => {
    const { container } = renderOne(Section)
    expect(container.textContent).not.toMatch(/PayMongo|weekly|credit card/i)
  })

  it('has no drawing without a text or aria-hidden (T2.3)', () => {
    const { container } = renderOne(Section)
    for (const svg of container.querySelectorAll('svg')) {
      const img = svg.closest('[role="img"]')
      const labelled = Boolean(img?.getAttribute('aria-label')?.trim() || img?.getAttribute('aria-labelledby')?.trim())
      expect(labelled || svg.closest('[aria-hidden="true"]') !== null, svg.outerHTML.slice(0, 80)).toBe(true)
    }
  })
})

describe('"paid by the player" (T2.1)', () => {
  it('appears in at most two sections of the page', () => {
    const withPhrase = SECTIONS.filter(([, Section]) => {
      const { container, unmount } = renderOne(Section)
      const found = /paid by the player/i.test(container.textContent ?? '')
      unmount()
      return found
    }).map(([name]) => name)
    expect(withPhrase.length).toBeLessThanOrEqual(2)
  })
})

/**
 * Every shipped feature the page names (SPEC §3.1 "Feature claims"). A task may move one, and only drop it with the
 * section SPEC takes away: "Your venue, your way" went with T11.4 (§6, 2026-12-24), and with it the banner, the social
 * links and the booking emails, which the approved mock doesn't name. "Up to 10 payment accounts" is back in the admin
 * tour's Settings (T11.6, from the mock), and "booked hours" went with the tour's Earnings shot and callouts. With the
 * short version and "At a glance" (T11.8), "peak and off-peak" is the tour's "peak rates", and "no limit" on courts is
 * the FAQ's answer and Pricing's "any number of courts".
 */
const FEATURE_CLAIMS: [string, RegExp][] = [
  ['peak rates', /peak rates/i],
  ['blocking off a court', /blackout|\bblock (off )?(a|one|any) court/i],
  ['earnings', /earnings/i],
  ['up to 10 payment accounts', /up to 10 payment accounts/i],
  ['CSV export', /CSV/],
  ['payment proofs', /payment proofs?/i],
  ['move a booking', /move a (confirmed )?booking/i],
  ['the today view', /today/i],
  ['court photos', /photos/i],
  ['amenities, drawn on the booking page', /Parking/],
  ['a Google Maps pin', /maps/i],
  ['house rules', /house rules/i],
  ['every sport in one venue', /any mix of sports/i],
  ['the venue’s own address', /plotline\.fit|own (web )?address/i],
  ['payment accounts with QR codes', /QR/],
  ['guest booking', /guest/i],
  ['My bookings', /My bookings/],
  ['no limit on courts', /any number of courts|no limit/i],
  ['open play', /open play/i],
]

describe('feature claims on the page (T2.1)', () => {
  it.each(FEATURE_CLAIMS)('still mentions %s somewhere on the page', (_, claim) => {
    const { container } = renderAll()
    expect(container.textContent).toMatch(claim)
  })
})

describe('calls to action', () => {
  it('in the hero and the closing band, all point at the contact form, or at a message to us', () => {
    const { getAllByRole } = render(
      <Page>
        <Hero />
        <ClosingBand />
      </Page>,
    )
    // every link is a call to action, except the hero's one for players (the demo's link is in the nav since T11.1)
    const links = getAllByRole('link')
    const ctas = links.filter((a) => !a.textContent?.includes(hero.playerLink))
    expect(links).toHaveLength(ctas.length + 1)
    const to = (href: string) => ctas.filter((a) => a.getAttribute('href') === href)
    // The hero's goes to the form; the closing band has the form itself since T11.2.
    expect(to(contactAnchor)).toHaveLength(1)
    // "Message us on Messenger", and "message us" in each of the two forms.
    expect(to(messageLink)).toHaveLength(3)
    expect(ctas).toHaveLength(4)
  })

  it('in Pricing, nothing leads anywhere but the Terms and the contact form (T11.8)', () => {
    const { getAllByRole } = renderOne(Pricing)
    const hrefs = getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(hrefs).toContain('/terms')
    for (const href of hrefs) expect(['/terms', contactAnchor]).toContain(href)
  })

  it('nav anchor links each point at a section on the page', () => {
    const { container } = renderAll()
    // `/…` entries are pages (Paddle Stack, T5.6), not sections; the rest must be `#…` anchors that exist.
    const anchors = navLinks.filter((l) => !l.href.startsWith('/'))
    expect(anchors.length).toBeGreaterThanOrEqual(4)
    for (const l of anchors) {
      expect(l.href.startsWith('#')).toBe(true)
      expect(container.querySelector(l.href)).not.toBeNull()
    }
  })
})

/**
 * The section's body copy: the words of all its `<p>` elements (T2.1 acceptance, 2026-11-02), a drawing's own words and
 * its text for screen readers aside (T11.4), and the panels of the tabs not chosen (T11.6).
 */
function bodyWords(container: HTMLElement): number {
  return [...container.querySelectorAll('p')]
    .filter((p) => !p.closest('[aria-hidden="true"], .sr-only, [hidden]'))
    .reduce((n, p) => n + (p.textContent ?? '').trim().split(/\s+/).filter(Boolean).length, 0)
}

const MAX_BODY_WORDS = 90

describe('body copy word cap (T2.1)', () => {
  // The FAQ has a cap of its own, 120 words of answers in each group: Faq.test.tsx.
  it.each(SECTIONS.filter(([name]) => name !== 'Faq'))(
    '%s has at most 90 words of body copy across its <p> elements',
    (_, Section) => {
      const { container } = renderOne(Section)
      expect(bodyWords(container)).toBeLessThanOrEqual(MAX_BODY_WORDS)
    },
  )

  it('the admin tour has at most 90 on every page of it, with the screenshots and with the video (T11.6)', async () => {
    const user = userEvent.setup()
    const { container, getByRole } = renderOne(AdminTour)
    for (const t of adminTour) {
      await user.click(getByRole('tab', { name: t.label }))
      expect(bodyWords(container), t.id).toBeLessThanOrEqual(MAX_BODY_WORDS)
      await user.click(getByRole('button', { name: adminDemo.watch }))
      expect(bodyWords(container), `${t.id}, the video`).toBeLessThanOrEqual(MAX_BODY_WORDS)
    }
  })
})
