// T11.1 One nav for the whole site (TASKS.md Milestone 11): the mock's links, "Try the demo" and "Get your venue online";
// over the photo on `/` (`hp-over` on the <header>), on the page's own background elsewhere; the menu button "Menu"
// opens `#menupanel`, which holds the links, both buttons and "Message us".
// What folds away at which width, and what is sticky: src/styles/home.t111.test.tsx. The router link: Nav.stack.test.tsx.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { messageLink, nav, navLinks, site } from '../config/site'
import { Nav } from './Nav'

function renderNav(path = '/') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Nav />
      <button type="button">Elsewhere</button>
    </MemoryRouter>,
  )
  return userEvent.setup()
}

const header = () => screen.getByRole('banner')
const menu = () => screen.getByRole('button', { name: 'Menu' })
function panel(): HTMLElement {
  const el = document.getElementById('menupanel')
  if (!el) throw new Error('no #menupanel')
  return el
}
const linksIn = (el: HTMLElement) => within(el).getAllByRole('link', { hidden: true })
/** The top bar's links, left to right, without the logo and the menu's own. */
const barLinks = () => linksIn(header()).filter((a) => !panel().contains(a) && a.getAttribute('href') !== '/')
const names = (links: HTMLElement[]) => links.map((a) => a.textContent?.trim())

const LINKS = [
  ['How it works', '/#start'],
  ['For players', '/#players'],
  ['Venues', '/#venues'],
  ['Pricing', '/#pricing'],
  ['PaddleLine', '/paddle-stack'], // T11.10
]
const hrefs = (links: HTMLElement[]) => links.map((a) => [a.textContent?.trim(), a.getAttribute('href')])

describe.each(['/', '/terms', '/paddle-stack'])('the top bar on %s (T11.1)', (path) => {
  it('has the five links, then "Try the demo" and "Get your venue online"', () => {
    renderNav(path)
    expect(hrefs(barLinks())).toEqual([
      ...LINKS,
      ['Try the demo', 'https://claudex-courts.plotline.fit'],
      ['Get your venue online', '/#contact'],
    ])
  })

  it('has the links in the "Main" navigation, from the config', () => {
    renderNav(path)
    const main = within(header()).getByRole('navigation', { name: 'Main' })
    expect(names(linksIn(main)).slice(0, navLinks.length)).toEqual(navLinks.map((l) => l.label))
  })

  it('opens the demo in a new tab, and the contact form in this one', () => {
    renderNav(path)
    const [demo, cta] = barLinks().slice(-2)
    expect(demo).toHaveAttribute('href', site.demoUrl)
    expect(demo).toHaveAttribute('target', '_blank')
    expect(demo).toHaveAttribute('rel', expect.stringContaining('noreferrer'))
    expect(cta).not.toHaveAttribute('target')
  })

  it('the menu has the same links, then "Try the demo", "Get your venue online" and "Message us"', () => {
    renderNav(path)
    expect(hrefs(linksIn(panel()))).toEqual([
      ...LINKS,
      [nav.demo, site.demoUrl],
      [nav.cta, '/#contact'],
      [nav.messenger, messageLink],
    ])
    const demo = within(panel()).getByRole('link', { name: nav.demo, hidden: true })
    expect(demo).toHaveAttribute('target', '_blank')
    expect(demo).toHaveAttribute('rel', expect.stringContaining('noreferrer'))
  })
})

describe('over the photo on the landing page only (T11.1)', () => {
  it.each(['/', '/?ref=fb', '/#contact'])('%s: the header has hp-over', (path) => {
    renderNav(path)
    expect(header()).toHaveClass('hp-over')
  })

  it.each(['/terms', '/privacy', '/paddle-stack', '/paddle-stack/live/ABC234', '/nowhere'])(
    '%s: the header doesn’t',
    (path) => {
      renderNav(path)
      expect(header()).not.toHaveClass('hp-over')
    },
  )

  it('going from the landing page to another one takes it off the photo', async () => {
    const user = renderNav('/')
    expect(header()).toHaveClass('hp-over')
    await user.click(barLinks()[4])
    expect(header()).not.toHaveClass('hp-over')
  })
})

describe.each(['/', '/terms'])('the menu on %s (T11.1)', (path) => {
  it('the button controls #menupanel, and opens and closes it', async () => {
    const user = renderNav(path)
    expect(menu()).toHaveAttribute('aria-controls', 'menupanel')
    expect(menu()).toHaveAttribute('aria-expanded', 'false')
    await user.click(menu())
    expect(menu()).toHaveAttribute('aria-expanded', 'true')
    expect(within(panel()).getByRole('link', { name: 'How it works' })).toBeVisible()
    await user.click(menu())
    expect(menu()).toHaveAttribute('aria-expanded', 'false')
  })

  it('Escape closes it, and focus returns to the menu button', async () => {
    const user = renderNav(path)
    await user.click(menu())
    const last = linksIn(panel()).at(-1)!
    last.focus()
    expect(last).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(menu()).toHaveAttribute('aria-expanded', 'false')
    expect(menu()).toHaveFocus()
  })

  it('Escape with the menu closed leaves focus where it is', async () => {
    const user = renderNav(path)
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' })
    elsewhere.focus()
    await user.keyboard('{Escape}')
    expect(elsewhere).toHaveFocus()
    // and the same after it was open once
    await user.click(menu())
    await user.keyboard('{Escape}')
    elsewhere.focus()
    await user.keyboard('{Escape}')
    expect(elsewhere).toHaveFocus()
  })

  it('choosing anything in it closes it', async () => {
    const user = renderNav(path)
    const count = linksIn(panel()).length
    expect(count).toBe(LINKS.length + 3)
    for (let i = 0; i < count; i++) {
      await user.click(menu())
      expect(menu()).toHaveAttribute('aria-expanded', 'true')
      const link = linksIn(panel())[i]
      await user.click(link)
      expect(menu(), link.textContent ?? '').toHaveAttribute('aria-expanded', 'false')
    }
  })
})
