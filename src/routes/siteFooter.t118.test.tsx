// T11.8 The footer's links on every page (TASKS.md Milestone 11), through the site's own routes. The footer's own tests:
// src/components/Footer.test.tsx. A running Paddle Stack session still hides it: siteChrome.t103a.test.tsx, unchanged.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { RouterProvider, createMemoryRouter, type RouteObject } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { footer, site } from '../config/site'
import { router } from './router'

// No network: the reads and the forms are mocked at their api modules.
vi.mock('../features/reviews/api', () => ({ fetchApprovedReviews: () => Promise.resolve([]), sendReview: vi.fn() }))
vi.mock('../features/venues/api', () => ({ fetchPublicVenues: () => Promise.resolve([]), DEMO_SLUG: 'claudex-courts' }))
vi.mock('../features/contact/api', () => ({ sendContact: vi.fn() }))
vi.mock('../components/Turnstile', () => ({ Turnstile: () => null }))

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
})

/** The site at that path, once its page is there. */
async function renderSite(path: string) {
  const memory = createMemoryRouter(router.routes as RouteObject[], { initialEntries: [path] })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={memory} />
    </QueryClientProvider>,
  )
  expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
}

describe('the footer on every page (T11.8)', () => {
  it.each(['/', '/terms', '/privacy', '/paddle-stack', '/review', '/nowhere'])('%s has it, with all of its links', async (path) => {
    await renderSite(path)
    const el = screen.getByRole('contentinfo')
    const nav = within(el).getByRole('navigation', { name: footer.label })
    const links = within(nav).getAllByRole('link').map((a) => [a.textContent?.trim(), a.getAttribute('href')])
    expect(links).toEqual([
      ['FAQ', '/#faq'],
      ['PaddleLine', '/paddle-stack'], // T11.10
      ['Write a review', '/review'],
      ['Terms', '/terms'],
      ['Privacy', '/privacy'],
      ['Facebook', site.facebookUrl],
      ['Email us', `mailto:${site.supportEmail}`],
    ])
    expect(within(el).getByText(site.slogan, { exact: false })).toBeInTheDocument()
  })

  it('its FAQ link leads to the questions, on the homepage', async () => {
    await renderSite('/')
    const link = within(screen.getByRole('contentinfo')).getByRole('link', { name: footer.faq })
    const id = link.getAttribute('href')!.replace(/^\/#/, '')
    expect(document.querySelectorAll(`section[id="${id}"]`)).toHaveLength(1)
    expect(within(document.getElementById(id)!).getByRole('tablist')).toBeInTheDocument()
  })
})
