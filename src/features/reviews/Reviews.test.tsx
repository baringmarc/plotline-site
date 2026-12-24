// T11.7 The approved reviews, under the venues (TASKS.md Milestone 11; the user's call, 2026-12-24): shown only once
// there is one, and nothing at all while they load, when they can't be read and when none is approved. The form is on
// its own page, /review. Replaces `ReviewsSection`, with its skeletons, its error line and "No reviews yet".
// Plan names: `Reviews` from ./Reviews (`<div id="reviews">`), `reviews` in src/config/site.ts, `Slider`.
// Where it stands in #venues: src/features/venues/VenuesSection.test.tsx. The slider: src/components/Slider.test.tsx.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reviews } from '../../config/site'
import { ApiError } from '../../lib/queryClient'
import type { PublicReview } from './api'
import { useApprovedReviews } from './hooks'
import { Reviews } from './Reviews'

const fetchApprovedReviews = vi.fn<() => Promise<PublicReview[]>>()
vi.mock('./api', () => ({ fetchApprovedReviews: () => fetchApprovedReviews(), sendReview: vi.fn() }))

/** The read's state, from the same query, so a test can wait for it. */
function ReadStatus() {
  return <output data-testid="read">{useApprovedReviews().status}</output>
}

/** What `Reviews` draws, once the read is in that state. */
async function renderReviews(status: 'pending' | 'error' | 'success') {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <div data-testid="reviews">
          <Reviews />
        </div>
        <ReadStatus />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await waitFor(() => expect(screen.getByTestId('read')).toHaveTextContent(status))
  expect(fetchApprovedReviews).toHaveBeenCalled()
  return screen.getByTestId('reviews')
}

const review = (id: string, over: Partial<PublicReview> = {}): PublicReview => ({
  id,
  name: 'Ana R.',
  venue: 'Acme Courts',
  quote: 'Booked our Tuesday game in a minute.',
  role: 'player',
  rating: 5,
  ...over,
})

const cards = () => screen.getAllByRole('figure')

beforeEach(() => {
  fetchApprovedReviews.mockReset()
})

describe('Reviews with nothing to show (T11.7)', () => {
  it('draws nothing while they load', async () => {
    fetchApprovedReviews.mockReturnValue(new Promise(() => {}))
    expect(await renderReviews('pending')).toBeEmptyDOMElement()
  })

  it('draws nothing when they can’t be read', async () => {
    fetchApprovedReviews.mockRejectedValue(new ApiError('relation unavailable', '42P01'))
    expect(await renderReviews('error')).toBeEmptyDOMElement()
  })

  it('draws nothing when none is approved', async () => {
    fetchApprovedReviews.mockResolvedValue([])
    expect(await renderReviews('success')).toBeEmptyDOMElement()
  })
})

describe('Reviews with some approved (T11.7)', () => {
  it('one is enough: #reviews, its title, the review and a link to write one', async () => {
    fetchApprovedReviews.mockResolvedValue([review('r1')])
    const here = await renderReviews('success')
    const block = here.querySelector<HTMLElement>('div#reviews')
    expect(block).not.toBeNull()
    expect(within(block!).getByRole('heading', { name: reviews.title })).toBeVisible()
    expect(cards()).toHaveLength(1)
    expect(within(block!).getByRole('link', { name: 'Write a review' })).toHaveAttribute('href', '/review')
  })

  it('has no form: that is on /review', async () => {
    fetchApprovedReviews.mockResolvedValue([review('r1')])
    const here = await renderReviews('success')
    expect(cards()).toHaveLength(1)
    expect(here.querySelector('form, input, textarea')).toBeNull()
    expect(within(here).queryByRole('button', { name: /write a review/i })).toBeNull()
  })

  it('puts them in the slider, in the order they came', async () => {
    const quotes = ['The first one here.', 'The second one here.', 'The third one here.']
    fetchApprovedReviews.mockResolvedValue(quotes.map((quote, i) => review(`r${i}`, { quote })))
    await renderReviews('success')
    const row = screen.getByRole('group', { name: reviews.sliderLabel })
    const inRow = within(row).getAllByRole('figure')
    expect(inRow).toHaveLength(3)
    inRow.forEach((card, i) => expect(card.querySelector('blockquote')).toHaveTextContent(quotes[i]))
  })

  it('each says who wrote it: the name, player or owner, and the venue', async () => {
    fetchApprovedReviews.mockResolvedValue([
      review('r1', { name: 'Ana R.', role: 'player', venue: 'Acme Courts' }),
      review('r2', { name: 'Ben T.', role: 'owner', venue: 'Bravo Courts' }),
    ])
    await renderReviews('success')
    const [player, owner] = cards()
    for (const words of ['Ana R.', reviews.roles.player, 'Acme Courts']) expect(player).toHaveTextContent(words)
    for (const words of ['Ben T.', reviews.roles.owner, 'Bravo Courts']) expect(owner).toHaveTextContent(words)
    expect(player).not.toHaveTextContent(reviews.roles.owner)
  })

  it('says each one’s stars in words, from 1 to 5', async () => {
    fetchApprovedReviews.mockResolvedValue([1, 2, 3, 4, 5].map((rating) => review(`r${rating}`, { rating })))
    await renderReviews('success')
    expect(cards()).toHaveLength(5)
    cards().forEach((card, i) => {
      expect(within(card).getAllByRole('img').map((el) => el.getAttribute('aria-label'))).toEqual([reviews.stars(i + 1)])
    })
  })

  it('holds the longest review (400 characters) in full, from the longest name, with no venue', async () => {
    const quote = `${'Courts '.repeat(56)}for us.`.padEnd(400, '!')
    expect(quote).toHaveLength(400)
    const name = 'N'.repeat(60)
    fetchApprovedReviews.mockResolvedValue([review('r1', { quote, name, venue: null })])
    await renderReviews('success')
    const [card] = cards()
    expect(card.querySelector('blockquote')?.textContent).toContain(quote)
    expect(card).toHaveTextContent(name)
    expect(card).toHaveTextContent(reviews.roles.player)
    expect(card.textContent).not.toMatch(/null|undefined/)
    // nothing left hanging where the venue would be
    expect(card.textContent?.trim()).not.toMatch(/[,·]$/)
  })
})
