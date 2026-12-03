import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ReviewsSection } from './ReviewsSection'

// Never resolves, so the section stays in its loading state.
vi.mock('./api', () => ({ fetchApprovedReviews: () => new Promise(() => {}), sendReview: vi.fn() }))

describe('ReviewsSection loading state (court-booking-system T41.5, axe)', () => {
  it('labels the skeleton as a status region, so its aria-label is allowed', () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const { getByRole } = render(
      <QueryClientProvider client={client}>
        <ReviewsSection />
      </QueryClientProvider>,
    )
    const skeleton = getByRole('status', { name: 'Loading reviews' })
    expect(skeleton.querySelectorAll('.card.skeleton')).toHaveLength(3)
  })
})
