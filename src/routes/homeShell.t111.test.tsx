// T11.1 The landing page's shell (TASKS.md Milestone 11), through the site's own routes: the header over the photo and
// the bar at the bottom of the screen on `/` only, and every in-page link landing on a section that is there.
// The pieces themselves: Hero.test.tsx, Nav.t111.test.tsx, HomeBar.test.tsx. A running Paddle Stack session still hides
// the site's header: siteChrome.t103a.test.tsx, unchanged.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { RouterProvider, createMemoryRouter, type RouteObject } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hero, navLinks, paddleStack } from '../config/site'
import { router } from './router'

// No network: the reviews read, the venue feed and the forms are mocked at their api modules.
vi.mock('../features/reviews/api', () => ({
  fetchApprovedReviews: () => Promise.resolve([]),
  sendReview: vi.fn(),
}))
vi.mock('../features/venues/api', () => ({ fetchPublicVenues: () => Promise.resolve([]), DEMO_SLUG: 'claudex-courts' }))
vi.mock('../features/contact/api', () => ({ sendContact: vi.fn() }))
vi.mock('../components/Turnstile', () => ({ Turnstile: () => null }))

function renderSite(path: string) {
  const memory = createMemoryRouter(router.routes as RouteObject[], { initialEntries: [path] })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={memory} />
    </QueryClientProvider>,
  )
  return memory
}

const header = () => screen.getByRole('banner')
const bars = () => document.querySelectorAll<HTMLElement>('.hp-bar')

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('the landing page’s shell (T11.1)', () => {
  it('has the header over the photo, one h1 and one bar', () => {
    renderSite('/')
    expect(header()).toHaveClass('hp-over')
    expect(document.querySelectorAll('.hp-hero')).toHaveLength(1)
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual([hero.title])
    expect(bars()).toHaveLength(1)
    expect(bars()[0]).toBeVisible()
  })

  it('every nav anchor points at a section on the page', () => {
    renderSite('/')
    const anchors = navLinks.filter((l) => l.href.startsWith('#'))
    expect(anchors.map((l) => l.href)).toEqual(['#start', '#players', '#venues', '#pricing'])
    for (const l of anchors) expect(document.querySelector(`section${l.href}`), l.label).not.toBeNull()
  })

  it('so does every other in-page link: the menu, the hero, the bar, the sections and the footer (T11.8)', () => {
    renderSite('/')
    const targets = [...document.querySelectorAll('a')]
      .map((a) => a.getAttribute('href') ?? '')
      .filter((href) => /^\/?#./.test(href))
      .map((href) => href.replace(/^\/?#/, ''))
    for (const id of ['contact', 'venues', 'start', 'players', 'pricing', 'faq']) expect(targets).toContain(id)
    for (const id of targets) expect(document.getElementById(id), `#${id}`).not.toBeNull()
  })

  it.each(['start', 'players', 'venues', 'pricing', 'faq', 'features'])(
    'keeps the section id "%s", so old links work',
    (id) => {
      renderSite('/')
      expect(document.querySelectorAll(`section[id="${id}"]`)).toHaveLength(1)
    },
  )

  it('keeps the id "contact" for the form, which is in the hero since T11.2', () => {
    renderSite('/')
    expect(document.querySelectorAll('[id="contact"]')).toHaveLength(1)
    expect(document.querySelector('.hp-hero')).toContainElement(document.getElementById('contact'))
  })

  it('the bar makes way while a field of the contact form has focus', async () => {
    renderSite('/')
    expect(bars()[0]).toBeVisible()
    const field = within(document.getElementById('contact')!).getAllByRole('textbox')[0]
    act(() => field.focus())
    await waitFor(() => {
      for (const el of bars()) expect(el).not.toBeVisible()
    })
    act(() => field.blur())
    await waitFor(() => {
      expect(bars()).toHaveLength(1)
      expect(bars()[0]).toBeVisible()
    })
  })
})

describe('the other pages (T11.1)', () => {
  it.each([
    ['/terms', 'Terms'],
    ['/privacy', 'Privacy'],
    ['/nowhere', ''],
    ['/paddle-stack', paddleStack.title],
  ])('%s has the site’s header off the photo, and no bar', async (path, title) => {
    renderSite(path)
    expect(await screen.findByRole('heading', { level: 1, name: new RegExp(title, 'i') })).toBeInTheDocument()
    expect(header()).not.toHaveClass('hp-over')
    expect(within(header()).getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(bars()).toHaveLength(0)
  })

  it('the bar and the photo header go when the visitor leaves the landing page, and come back with it', async () => {
    const memory = renderSite('/')
    expect(bars()).toHaveLength(1)
    await act(() => memory.navigate('/terms'))
    expect(bars()).toHaveLength(0)
    expect(header()).not.toHaveClass('hp-over')
    await act(() => memory.navigate('/'))
    expect(bars()).toHaveLength(1)
    expect(header()).toHaveClass('hp-over')
  })
})
