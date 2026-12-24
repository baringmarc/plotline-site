import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { adminDemo, adminTourHead, closing, contact, costs, dayBoard, howItWorks, peso, venues } from '../config/site'
import type { PublicReview } from '../features/reviews/api'
import { LandingPage } from './LandingPage'

// No network: the reviews read, the venue feed and the forms are mocked at their api modules.
const fetchApprovedReviews = vi.fn<() => Promise<PublicReview[]>>()
vi.mock('../features/reviews/api', () => ({
  fetchApprovedReviews: () => fetchApprovedReviews(),
  sendReview: vi.fn(),
}))
vi.mock('../features/venues/api', () => ({ fetchPublicVenues: () => Promise.resolve([]), DEMO_SLUG: 'claudex-courts' }))
vi.mock('../features/contact/api', () => ({ sendContact: vi.fn() }))
vi.mock('../components/Turnstile', () => ({ Turnstile: () => null }))

beforeEach(() => {
  fetchApprovedReviews.mockReset()
  fetchApprovedReviews.mockResolvedValue([])
})

function renderPage(): HTMLElement {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { container } = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return container
}

/** The ids of the page's sections, in order, without the form's own (`contact`, in the hero since T11.2). */
const sectionIds = () => [...renderPage().querySelectorAll('section[id]')].map((s) => s.id).filter((id) => id !== 'contact')

describe('LandingPage section order (T11.8)', () => {
  it('is the mock’s: the four steps to the closing band, with the venues before the pricing and the FAQ', () => {
    expect(sectionIds()).toEqual(['start', 'players', 'features', 'tour', 'venues', 'pricing', 'faq', 'final'])
  })

  it('has none of the sections the redesign takes away', () => {
    const page = renderPage()
    for (const id of ['short-version', 'at-a-glance', 'money', 'venue']) expect(page.querySelector(`[id="${id}"]`), id).toBeNull()
    for (const old of ['The short version', 'Where the money goes', 'A flat fee vs a percentage', 'At a glance']) {
      expect(within(page).queryByText(old), old).toBeNull()
    }
  })
})

describe('LandingPage, what it says about money (T11.8)', () => {
  /** Everything on the page: its words, the hidden tabs' too, and the texts for screen readers. */
  const everything = (page: HTMLElement) =>
    [page.textContent, ...[...page.querySelectorAll('[aria-label], [alt], [title]')].flatMap((el) => ['aria-label', 'alt', 'title'].map((a) => el.getAttribute(a)))].join(' ')

  it('never mentions a trial, a sign-up or a monthly plan', () => {
    expect(everything(renderPage())).not.toMatch(/trial|sign[ -]?up|\/month|per month|plan\b/i)
  })

  describe('with a different fee in config', () => {
    afterEach(() => {
      vi.doUnmock('../config/pricing')
      vi.resetModules()
    })

    it('every amount on the page follows it, the rate example’s at every rate and length', async () => {
      vi.resetModules()
      vi.doMock('../config/pricing', async (importOriginal) => {
        const real = await importOriginal<typeof import('../config/pricing')>()
        const pricing = { ...real.pricing, bookingFee: 15 }
        return { pricing, peso: (n: number) => `${pricing.currency}${n.toLocaleString('en-PH')}` }
      })
      // The page and what it needs around it, from the same fresh module registry as the swapped pricing.
      const { LandingPage: Swapped } = await import('./LandingPage')
      const { MemoryRouter: SwappedRouter } = await import('react-router-dom')
      const rq = await import('@tanstack/react-query')
      const client = new rq.QueryClient({ defaultOptions: { queries: { retry: false } } })
      client.setQueryData(['venues', 'public'], [])
      const { container: page } = render(
        <rq.QueryClientProvider client={client}>
          <SwappedRouter>
            <Swapped />
          </SwappedRouter>
        </rq.QueryClientProvider>,
      )
      // ₱10 itself, and what the page adds it to today: two hours at ₱400 and at ₱350
      const old = /₱(?:10|810|710)(?!,?\d)/
      expect(everything(page)).not.toMatch(old)
      expect(everything(page)).toMatch(/₱15\s*per confirmed online booking/)
      expect(page.querySelector('section#players')).toHaveTextContent(/₱815(?!,?\d)/)
      expect(page.querySelector('section#features')).toHaveTextContent(/₱815(?!,?\d)/)

      const user = userEvent.setup()
      const pricing = page.querySelector<HTMLElement>('section#pricing')!
      const pays = () => pricing.querySelector('[aria-live] dd')?.textContent
      for (const rate of costs.tryIt.rates) {
        await user.click(within(pricing).getByRole('button', { name: peso(rate) }))
        for (const hours of costs.tryIt.lengths) {
          await user.click(within(pricing).getByRole('button', { name: costs.tryIt.lengthLabel(hours) }))
          expect(pays(), `₱${rate}, ${hours} h`).toBe(peso(rate * hours + 15))
        }
      }
      expect(everything(pricing)).not.toMatch(/₱10(?!,?\d)/)
    })
  })
})

describe('LandingPage, the venues and the reviews under them (T11.7)', () => {
  /** The page and the venues' section. */
  function venuesOn() {
    const page = renderPage()
    const section = page.querySelector<HTMLElement>('section#venues')
    if (!section) throw new Error('no section#venues')
    return { page, section }
  }

  it('says nothing about reviews while none is approved, and has no review form', async () => {
    const { page, section } = venuesOn()
    // the demo's title, once the empty feed is in; the reviews are read on the same visit
    expect(await within(section).findByRole('heading', { level: 2, name: venues.titleDemo })).toBeVisible()
    await waitFor(() => expect(fetchApprovedReviews).toHaveBeenCalled())
    expect(page.querySelectorAll('[id="reviews"]')).toHaveLength(0)
    for (const old of [/no reviews yet/i, /reviews could not load/i, 'What players and owners say']) {
      expect(within(page).queryByText(old), String(old)).toBeNull()
    }
    expect(within(page).queryByRole('button', { name: /write a review/i })).toBeNull()
  })

  it('shows an approved review inside #venues, once, in no section of its own', async () => {
    fetchApprovedReviews.mockResolvedValue([
      { id: 'r1', name: 'Ana R.', venue: null, quote: 'Booked our Tuesday game in a minute.', role: 'player', rating: 5 },
    ])
    const { page, section } = venuesOn()
    expect(await within(section).findByText(/Booked our Tuesday game in a minute\./)).toBeVisible()
    expect(page.querySelectorAll('[id="reviews"]')).toHaveLength(1)
    expect(section).toContainElement(page.querySelector<HTMLElement>('#reviews'))
    expect(page.querySelector('section#reviews')).toBeNull()
  })

  it.each([
    ['the hero', '.hp-hero'],
    ['the closing band', '#final'],
  ])('"<name>, next" carries the name typed in %s’s form, and its step', async (_, place) => {
    const user = userEvent.setup({ delay: null })
    const { page, section } = venuesOn()
    await within(section).findByRole('heading', { level: 2, name: venues.titleDemo })
    const next = () => section.querySelector('.hp-venue-next')
    expect(next()).toHaveTextContent(venues.next.title(venues.next.sample))
    expect(next()).toHaveTextContent(venues.next.steps[0])

    const form = within(page.querySelector<HTMLElement>(place)!)
    const fill = (label: string, value: string) => fireEvent.input(form.getByLabelText(label), { target: { value } })
    fill(contact.fields.venueName, 'Sample Pickle Park')
    expect(next()).toHaveTextContent('Sample Pickle Park, next')
    fill(contact.fields.location, 'Pasig')
    fill(contact.fields.courts, '3')
    await user.click(form.getByRole('button', { name: contact.continue }))
    expect(next()).toHaveTextContent(venues.next.steps[1])
    expect(next()).not.toHaveTextContent(venues.next.steps[0])
  })
})

describe('LandingPage, the four steps on a court (T11.3)', () => {
  /** The page, the steps' section, and each step's text. */
  function steps() {
    const page = renderPage()
    const section = page.querySelector<HTMLElement>('section#start')
    if (!section) throw new Error('no section#start')
    const text = () => [...section.querySelectorAll('ol > li')].map((li) => li.textContent ?? '')
    return { page, section, text }
  }

  it('come straight after the hero, once, in place of "Live in four steps"', () => {
    const { page, section } = steps()
    expect(page.querySelector('.hp-hero')?.nextElementSibling).toBe(section)
    expect(within(section).getByRole('heading', { level: 2, name: howItWorks.title })).toBeVisible()
    expect(page.querySelectorAll('[id="start"]')).toHaveLength(1)
    expect(within(page).queryByText('Live in four steps')).toBeNull()
  })

  it.each([
    ['the hero', '.hp-hero'],
    ['the closing band', '#final'],
  ])('fill in with what’s typed in %s’s form', (_, place) => {
    const { page, section, text } = steps()
    expect(section.querySelector('.hp-court')).not.toHaveClass('hp-court-live')
    const form = within(page.querySelector<HTMLElement>(place)!)
    const fill = (label: string, value: string) => fireEvent.input(form.getByLabelText(label), { target: { value } })
    fill(contact.fields.venueName, 'Sample Pickle Park')
    fill(contact.fields.location, 'Pasig')
    fill(contact.fields.courts, '3')
    expect(text()[0]).toContain('Sample Pickle Park')
    expect(text()[0]).toContain('Pasig')
    expect(text()[0]).toContain('3 courts')
    expect(text()[1]).toContain('Sample Pickle Park')
    expect(text()[3]).toContain('sample-pickle-park.plotline.fit')
    expect(section.querySelector('.hp-court')).toHaveClass('hp-court-live')
  })
})

describe('LandingPage, the venue’s page drawn (T11.4)', () => {
  /** The page and the drawn booking page's section. */
  function preview() {
    const page = renderPage()
    const section = page.querySelector<HTMLElement>('section#players')
    if (!section) throw new Error('no section#players')
    return { page, section }
  }

  it('comes straight after the four steps, once, in place of the player’s side and "Your venue, your way"', () => {
    const { page, section } = preview()
    expect(page.querySelector('section#start')?.nextElementSibling).toBe(section)
    expect(within(section).getByRole('heading', { level: 2, name: 'This is your venue on Plotline' })).toBeVisible()
    expect(page.querySelectorAll('[id="players"]')).toHaveLength(1)
    expect(page.querySelector('[id="venue"]')).toBeNull()
    for (const old of ['Send a booking in a minute, with no app to install', 'A booking page that looks like yours']) {
      expect(within(page).queryByText(old), old).toBeNull()
    }
  })

  it.each([
    ['the hero', '.hp-hero'],
    ['the closing band', '#final'],
  ])('fills in with what’s typed in %s’s form', (_, place) => {
    const { page, section } = preview()
    const form = within(page.querySelector<HTMLElement>(place)!)
    const fill = (label: string, value: string) => fireEvent.input(form.getByLabelText(label), { target: { value } })
    fill(contact.fields.venueName, 'Sample Pickle Park')
    fill(contact.fields.location, 'Pasig')
    fill(contact.fields.courts, '2')
    expect(within(section).getByRole('heading', { level: 2, name: 'This is Sample Pickle Park on Plotline' })).toBeVisible()
    expect(section.querySelector('.hp-window')).toHaveTextContent('sample-pickle-park.plotline.fit')
    expect(section.querySelector('.hp-window')).toHaveTextContent('Pasig')
    expect(section.querySelector('.hp-phone')).toHaveTextContent('Sample Pickle Park')
    expect(section.querySelectorAll('.hp-grid-court')).toHaveLength(2)
  })
})

describe('LandingPage, the same Tuesday run two ways (T11.5)', () => {
  /** The page and the day board's section. */
  function board() {
    const page = renderPage()
    const section = page.querySelector<HTMLElement>('section#features')
    if (!section) throw new Error('no section#features')
    return { page, section }
  }

  it('is #features, once, right before the admin tour, #tour', () => {
    const { page, section } = board()
    expect(within(section).getByRole('heading', { level: 2, name: 'The same Tuesday, run two ways' })).toBeVisible()
    const tour = section.nextElementSibling as HTMLElement
    expect(tour).toHaveAttribute('id', 'tour')
    expect(within(tour).getByRole('heading', { level: 2, name: adminTourHead.title })).toBeVisible()
    for (const id of ['features', 'tour']) expect(page.querySelectorAll(`[id="${id}"]`), id).toHaveLength(1)
  })

  it.each([
    ['the hero', '.hp-hero'],
    ['the closing band', '#final'],
  ])('carries the name typed in %s’s form', (_, place) => {
    const { page, section } = board()
    expect(within(section).getByRole('heading', { name: dayBoard.heading(dayBoard.sampleName) })).toBeVisible()
    const form = within(page.querySelector<HTMLElement>(place)!)
    fireEvent.input(form.getByLabelText(contact.fields.venueName), { target: { value: 'Sample Pickle Park' } })
    expect(within(section).getByRole('heading', { name: 'Sample Pickle Park, Tuesday' })).toBeVisible()
  })
})

describe('LandingPage, the admin tour (T11.6)', () => {
  it('is #tour, in the old one’s place, with none of its words left', () => {
    const page = renderPage()
    const tour = page.querySelector<HTMLElement>('section#tour')!
    expect(page.querySelector('section#features')?.nextElementSibling).toBe(tour)
    expect(tour.nextElementSibling).toBe(page.querySelector('section#venues'))
    const title = 'Your admin, at the counter or on your phone'
    expect(within(tour).getByRole('heading', { level: 2, name: title })).toBeVisible()
    for (const old of ['Your side', 'Run your courts from your phone', 'Watch the demo']) {
      expect(within(page).queryByText(old), old).toBeNull()
    }
  })

  it('leaves no video on the page, nor anything that points at one, until it’s asked for', () => {
    const page = renderPage()
    expect(within(page).getByRole('button', { name: adminDemo.watch })).toBeVisible()
    expect(page.querySelectorAll('video, track, iframe')).toHaveLength(0)
    expect(page.innerHTML).not.toContain('admin-demo')
    expect(document.head.innerHTML).not.toContain('admin-demo')
  })
})

describe('LandingPage, the form in the hero and in the closing band (T11.2)', () => {
  /** The form's two places on the page. */
  function places() {
    const page = renderPage()
    const hero = page.querySelector<HTMLElement>('.hp-hero #contact')
    const close = page.querySelector<HTMLElement>('section#final')
    if (!hero || !close) throw new Error('no form in the hero, or no closing band')
    return { page, hero: within(hero), close: within(close) }
  }

  it('is there twice and nowhere else, and #contact is the hero’s', () => {
    const { page, hero, close } = places()
    expect(page.querySelectorAll('[id="contact"]')).toHaveLength(1)
    expect(within(page).getAllByRole('button', { name: contact.continue })).toHaveLength(2)
    for (const form of [hero, close]) expect(form.getByRole('button', { name: contact.continue })).toBeVisible()
  })

  it('is one form: typed in the hero, it names the closing band, and can be finished there', async () => {
    const user = userEvent.setup({ delay: null })
    const { hero, close } = places()
    expect(close.getByRole('heading', { name: closing.title })).toBeVisible()
    fireEvent.input(hero.getByLabelText(contact.fields.venueName), { target: { value: 'Sample Pickle Park' } })
    expect(close.getByRole('heading', { name: 'Put Sample Pickle Park online' })).toBeVisible()
    expect(close.getByLabelText(contact.fields.venueName)).toHaveValue('Sample Pickle Park')

    fireEvent.input(close.getByLabelText(contact.fields.location), { target: { value: 'Pasig' } })
    fireEvent.input(close.getByLabelText(contact.fields.courts), { target: { value: '3' } })
    await user.click(close.getByRole('button', { name: contact.continue }))
    for (const form of [hero, close]) expect(form.getByText(contact.stepNote(2))).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
