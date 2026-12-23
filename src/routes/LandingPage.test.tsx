import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { closing, contact } from '../config/site'
import { LandingPage } from './LandingPage'

// No network: the reviews read, the venue feed and the forms are mocked at their api modules.
vi.mock('../features/reviews/api', () => ({
  fetchApprovedReviews: () => Promise.resolve([]),
  sendReview: vi.fn(),
}))
vi.mock('../features/venues/api', () => ({ fetchPublicVenues: () => Promise.resolve([]), DEMO_SLUG: 'claudex-courts' }))
vi.mock('../features/contact/api', () => ({ sendContact: vi.fn() }))
vi.mock('../components/Turnstile', () => ({ Turnstile: () => null }))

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

describe('LandingPage section order (T2.2)', () => {
  it('renders "At a glance" right after Pricing, before Venues', () => {
    const ids = sectionIds()
    const pricing = ids.indexOf('pricing')
    expect(pricing).toBeGreaterThanOrEqual(0)
    expect(ids[pricing + 1]).toBe('at-a-glance')
    expect(ids[pricing + 2]).toBe('venues')
  })

  it('renders "At a glance" once, and no separate money section', () => {
    const ids = sectionIds()
    expect(ids.filter((id) => id === 'at-a-glance')).toHaveLength(1)
    expect(ids.filter((id) => id === 'pricing')).toHaveLength(1)
    expect(ids).not.toContain('money')
  })

  it('keeps every other section in its place, ending with the closing band (id="final")', () => {
    expect(sectionIds()).toEqual([
      'short-version',
      'players',
      'features',
      'venue',
      'pricing',
      'at-a-glance',
      'venues',
      'reviews',
      'start',
      'faq',
      'final',
    ])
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
