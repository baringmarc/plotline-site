// T11.7 /review (TASKS.md Milestone 11; the user's call, 2026-12-24): the review form on its own page, linked from the
// footer of every page. Lazy, so the landing page's first load doesn't carry it.
// Plan names: `ReviewPage` from ./ReviewPage (path `review` in router.tsx), `reviews.page` and `reviews.link` in
// src/config/site.ts, `reviewMeta` and `siteTitle` in src/config/pageMeta.ts. What the form asks, checks and sends:
// src/features/reviews/ReviewForm.test.tsx. The head on a direct visit: src/worker.meta.test.ts.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, RouterProvider, createMemoryRouter, type RouteObject } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reviewMeta, siteTitle } from '../config/pageMeta'
import { hero, reviews } from '../config/site'
import { ReviewPage } from './ReviewPage'
import { router } from './router'
import routerSource from './router.tsx?raw'

// No network: the reads and the forms are mocked at their api modules.
vi.mock('../features/reviews/api', () => ({ fetchApprovedReviews: () => Promise.resolve([]), sendReview: vi.fn() }))
vi.mock('../features/venues/api', () => ({ fetchPublicVenues: () => Promise.resolve([]), DEMO_SLUG: 'claudex-courts' }))
vi.mock('../features/contact/api', () => ({ sendContact: vi.fn() }))
vi.mock('../components/Turnstile', () => ({ Turnstile: () => null }))

const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } })

const renderPage = () =>
  render(
    <QueryClientProvider client={newClient()}>
      <MemoryRouter initialEntries={['/review']}>
        <ReviewPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )

/** The site at that path, through its own routes. */
function renderSite(path: string) {
  const memory = createMemoryRouter(router.routes as RouteObject[], { initialEntries: [path] })
  render(
    <QueryClientProvider client={newClient()}>
      <RouterProvider router={memory} />
    </QueryClientProvider>,
  )
  return memory
}

const title = () => screen.findByRole('heading', { level: 1, name: reviews.page.title })

beforeEach(() => {
  document.title = 'Plotline: online court booking for your venue'
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  // jsdom has no scrolling.
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('ReviewPage (T11.7)', () => {
  it('has its title, a line under it, and the form', async () => {
    renderPage()
    expect(await title()).toBeVisible()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByText(reviews.page.lead)).toBeVisible()
    expect(screen.getByRole('button', { name: reviews.form.send })).toBeEnabled()
  })

  it('opens at the top: the form doesn’t scroll its own title away, as it did when a button opened it', async () => {
    renderPage()
    await title()
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
  })

  it('is called "Write a review | Plotline" in the browser, until the visitor leaves', async () => {
    const { unmount } = renderPage()
    await title()
    expect(document.title).toBe('Write a review | Plotline')
    expect(document.title).toBe(reviewMeta.title)
    unmount()
    expect(document.title).toBe('Plotline: online court booking for your venue')
  })
})

describe('the route /review (T11.7)', () => {
  const route = () => (router.routes[0] as RouteObject).children!.find((r) => r.path === 'review')

  it('is lazy, with our own lines while it loads and when its file can’t be fetched', () => {
    expect(route(), 'review route').toBeDefined()
    expect(route()!.lazy).toBeDefined()
    expect(route()!.element).toBeUndefined()
    expect(route()!.Component).toBeUndefined()
    expect(route()!.hydrateFallbackElement).toBeDefined()
    expect(route()!.errorElement).toBeDefined()
  })

  it('is only ever imported on demand', () => {
    expect(routerSource).not.toMatch(/^\s*import\s[^\n]*from\s+['"][^'"]*(ReviewPage|features\/reviews)/m)
    expect(routerSource).toMatch(/import\(\s*['"]\.\/ReviewPage['"]\s*\)/)
  })

  it('stands under the site’s own header and footer, off the photo and without the phone’s bar', async () => {
    renderSite('/review')
    expect(await title()).toBeVisible()
    expect(screen.getByRole('banner')).not.toHaveClass('hp-over')
    expect(within(screen.getByRole('banner')).getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()
    expect(document.querySelectorAll('.hp-bar')).toHaveLength(0)
  })

  it('takes its title along: set on the way in, put back on the way out', async () => {
    const memory = renderSite('/')
    await act(() => memory.navigate('/review'))
    await title()
    expect(document.title).toBe(reviewMeta.title)
    await act(() => memory.navigate('/terms'))
    await waitFor(() => expect(document.title).toBe('Plotline: online court booking for your venue'))
  })

  it('gives the homepage the site’s own title after a direct visit, where the Worker wrote this page’s', async () => {
    document.title = reviewMeta.title
    const memory = renderSite('/review')
    await title()
    expect(document.title).toBe(reviewMeta.title)
    await act(() => memory.navigate('/'))
    expect(await screen.findByRole('heading', { level: 1, name: hero.title })).toBeInTheDocument()
    expect(siteTitle).toBe('Plotline: online court booking for your venue')
    expect(document.title).toBe(siteTitle)
  })
})

describe('the way to /review (T11.7)', () => {
  it.each(['/', '/terms', '/privacy', '/paddle-stack', '/review', '/nowhere'])('is in the footer of %s', async (path) => {
    renderSite(path)
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    const link = within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Write a review' })
    expect(link).toHaveAttribute('href', '/review')
  })
})
