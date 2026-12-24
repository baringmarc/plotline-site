// T11.8 The footer of the redesigned site (TASKS.md Milestone 11): the logo, the slogan and one list of links: FAQ, Paddle
// Stack, Write a review, Terms, Privacy, Facebook, and Email us, the only email address on the page. No © line, as in the
// mock. Plan name: `footer` in src/config/site.ts (its words: src/config/content.test.ts).
// That every page has it: src/routes/siteFooter.t118.test.tsx. The Paddle Stack link's own: Footer.stack.test.tsx.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { footer, reviews, site, stackLink } from '../config/site'
import { Footer } from './Footer'

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>
}

function renderFooter(at = '/terms') {
  render(
    <MemoryRouter initialEntries={[at]}>
      <Footer />
      <Where />
    </MemoryRouter>,
  )
  return screen.getByRole('contentinfo')
}

const linksIn = (el: HTMLElement) => within(el).getAllByRole('link').map((a) => [a.textContent?.trim(), a.getAttribute('href')])

describe('Footer', () => {
  it('has the logo, with the name and the slogan (T11.8)', () => {
    const el = renderFooter()
    expect(within(el).getByText(site.slogan, { exact: false })).toBeVisible()
    expect(within(el).getByText(site.name, { exact: false })).toBeVisible()
    // the name says it: the drawing beside it is left out for screen readers
    const drawings = [...el.querySelectorAll('img, svg')]
    expect(drawings).toHaveLength(1)
    expect(drawings[0].matches('img[alt=""]') || drawings[0].closest('[aria-hidden="true"]') !== null).toBe(true)
  })

  it('has no copyright line (T11.8)', () => {
    const el = renderFooter()
    expect(el.textContent).not.toMatch(/©|copyright/i)
    expect(el.textContent).not.toContain(String(new Date().getFullYear()))
  })

  it('has one named list of links, in the mock’s order with Email us after them (T11.8)', () => {
    const el = renderFooter()
    expect(within(el).getAllByRole('navigation')).toHaveLength(1)
    const nav = within(el).getByRole('navigation', { name: footer.label })
    expect(linksIn(nav)).toEqual([
      [footer.faq, '/#faq'],
      [stackLink.label, '/paddle-stack'],
      [reviews.link.label, '/review'],
      [footer.terms, '/terms'],
      [footer.privacy, '/privacy'],
      [footer.facebook, site.facebookUrl],
      [footer.email, `mailto:${site.supportEmail}`],
    ])
  })

  it('shows the Facebook link to Plotline’s page (T1.11a), in a new tab, and Email us in the mail app', () => {
    renderFooter()
    const facebook = screen.getByRole('link', { name: 'Facebook' })
    expect(facebook).toHaveAttribute('href', 'https://www.facebook.com/profile.php?id=61595759948011')
    expect(facebook).toHaveAttribute('target', '_blank')
    expect(facebook).toHaveAttribute('rel', expect.stringContaining('noreferrer'))
    const email = screen.getByRole('link', { name: 'Email us' })
    expect(email).toHaveAttribute('href', 'mailto:plotline.admin1@gmail.com')
    expect(email).not.toHaveAttribute('target')
  })

  it.each([
    ['Write a review', '/review'],
    ['Terms', '/terms'],
    ['Privacy', '/privacy'],
  ])('"%s" goes to %s without loading the site again (T11.7)', async (name, path) => {
    renderFooter('/nowhere')
    const link = screen.getByRole('link', { name })
    expect(link).toHaveAttribute('href', path)
    await userEvent.setup().click(link)
    expect(screen.getByTestId('where').textContent).toBe(path)
  })
})

describe('Footer: Facebook not set', () => {
  afterEach(() => {
    vi.doUnmock('../config/site')
    vi.resetModules()
  })

  it('shows the Facebook link only once the page is set', async () => {
    vi.resetModules()
    vi.doMock('../config/site', async (importOriginal) => {
      const real = await importOriginal<typeof import('../config/site')>()
      return { ...real, site: { ...real.site, facebookUrl: '' } }
    })
    const { Footer: Swapped } = await import('./Footer')
    const { MemoryRouter: SwappedRouter } = await import('react-router-dom')
    render(
      <SwappedRouter>
        <Swapped />
      </SwappedRouter>,
    )
    expect(screen.queryByRole('link', { name: 'Facebook' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Email us' })).toBeVisible()
    expect(within(screen.getByRole('navigation', { name: footer.label })).getAllByRole('link')).toHaveLength(6)
  })
})
