// T10.3a The site's menu and footer make way for a running session (TASKS.md Milestone 10; SPEC §6 rows of 2026-12-23).
// Do: "while a session runs, the site's menu, footer, guide, FAQ and venue pitch are hidden (user, 2026-12-23) …. They
// return on the setup screen and once the session ends."
// Plan names: `useHideSiteChrome(hide: boolean)` from `src/routes/siteChrome.ts`; `Layout` leaves out the site's nav and
// footer while a mounted page asks for it; `StackPage` asks while a session runs (the `?tv=1` window too). With no
// `Layout` around it, it does nothing.
// The guide, FAQ and venue pitch are also in StackPage.guide.test.tsx and StackPage.test.tsx.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../config/site'
import { createSession, fillCourts } from '../features/stack/engine'
import { StackPage } from '../features/stack/StackPage'
import { saveStack } from '../features/stack/storage'
import { Layout } from './Layout'
import { useHideSiteChrome } from './siteChrome'

vi.mock('../features/stack/voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/stack/voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { session: menu, end, ended, start, tv, guide, faq, venueCta } = paddleStack

class MemoryStorage {
  #items = new Map<string, string>()
  getItem(k: string) {
    return this.#items.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.#items.set(k, String(v))
  }
  removeItem(k: string) {
    this.#items.delete(k)
  }
}

beforeEach(() => {
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------- helpers ----------

const siteNav = () => screen.queryByRole('navigation', { name: 'Main' })
/** The site's footer, told by its Terms link: the TV board has a footer of its own (`tv.footer`), which stays. */
const siteFooter = () => screen.queryAllByRole('contentinfo').find((el) => within(el).queryByRole('link', { name: 'Terms' })) ?? null
function expectChrome(shown: boolean) {
  if (shown) {
    expect(siteNav()).toBeInTheDocument()
    expect(siteFooter()).toBeInTheDocument()
  } else {
    expect(siteNav()).toBeNull()
    expect(siteFooter()).toBeNull()
  }
}

/** A page that asks for the space, or doesn't, by a button. */
function Asks({ first }: { first: boolean }) {
  const [hide, setHide] = useState(first)
  useHideSiteChrome(hide)
  return (
    <button type="button" onClick={() => setHide((h) => !h)}>
      Switch
    </button>
  )
}

/** The real layout around a page, with a plain page to leave to. */
function renderIn(page: React.ReactElement, path = '/paddle-stack') {
  const router = createMemoryRouter(
    [{ element: <Layout />, children: [{ path: '/paddle-stack', element: page }, { path: '/plain', element: <p>Plain page</p> }] }],
    { initialEntries: [path] },
  )
  render(<RouterProvider router={router} />)
  return router
}
const saveRunning = (isEnded = false) =>
  saveStack({ session: fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli'] })), ended: isEnded })
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
function menuItem(name: string) {
  click(menu.menu)
  fireEvent.click(within(screen.getByRole('dialog', { name: menu.menu })).getByRole('button', { name }))
}

// ---------- the hook ----------

describe('useHideSiteChrome (T10.3a)', () => {
  it('a page that asks has no site menu or footer around it; one that doesn’t has both', () => {
    renderIn(<Asks first />)
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('button', { name: 'Switch' }))
    expectChrome(false)
    click('Switch')
    expectChrome(true)
    click('Switch')
    expectChrome(false)
  })

  it('leaving the page brings them back', async () => {
    const router = renderIn(<Asks first />)
    expectChrome(false)
    await act(() => router.navigate('/plain'))
    expect(screen.getByText('Plain page')).toBeInTheDocument()
    expectChrome(true)
  })

  it('does nothing with no Layout around the page', () => {
    render(<Asks first />)
    click('Switch')
    expect(screen.getByRole('button', { name: 'Switch' })).toBeInTheDocument()
  })
})

// ---------- the Stack page ----------

describe('the Stack page hides the site’s chrome while a session runs (T10.3a)', () => {
  const pitch = () => [guide.title, faq.title, venueCta.title].filter((name) => screen.queryByRole('heading', { name }))

  it('the setup screen has it, with the guide, FAQ and venue pitch', () => {
    renderIn(<StackPage />)
    expect(screen.getByRole('button', { name: start.submit })).toBeInTheDocument()
    expectChrome(true)
    expect(screen.getByText(paddleStack.lead)).toBeInTheDocument()
    expect(pitch()).toEqual([guide.title, faq.title, venueCta.title])
  })

  it('a running session doesn’t, and ending it brings everything back', () => {
    saveRunning()
    renderIn(<StackPage />)
    expectChrome(false)
    expect(screen.queryByText(paddleStack.lead)).toBeNull()
    expect(pitch()).toEqual([])
    menuItem(end.button)
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: end.yes }))
    expect(screen.getByRole('heading', { name: ended.title })).toBeInTheDocument()
    expectChrome(true)
    expect(pitch()).toEqual([guide.title, faq.title, venueCta.title])
  })

  it('starting a session hides it, and Start over brings it back', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderIn(<StackPage />)
    expectChrome(true)
    fireEvent.change(screen.getByRole('textbox', { name: start.namesLabel }), { target: { value: 'Ana\nBen\nCy\nDee\nEli' } })
    click(start.submitWith(5, 2))
    expectChrome(false)
    menuItem(paddleStack.restart)
    expect(screen.getByRole('button', { name: start.submit })).toBeInTheDocument()
    expectChrome(true)
  })

  it('stays hidden in TV mode', () => {
    saveRunning()
    renderIn(<StackPage />)
    menuItem(tv.open)
    expect(screen.getByText(tv.footer)).toBeInTheDocument()
    expectChrome(false)
  })

  it('the ?tv=1 window has only the TV board', () => {
    saveRunning()
    renderIn(<StackPage />, '/paddle-stack?tv=1')
    expect(screen.getByText(tv.footer)).toBeInTheDocument()
    expectChrome(false)
  })

  it('a session that ended earlier opens with the site’s chrome', () => {
    saveRunning(true)
    renderIn(<StackPage />)
    expect(screen.getByRole('heading', { name: ended.title })).toBeInTheDocument()
    expectChrome(true)
  })

  it('leaving for another page while a session runs brings it back', async () => {
    saveRunning()
    const router = renderIn(<StackPage />)
    expectChrome(false)
    await act(() => router.navigate('/plain'))
    expectChrome(true)
  })
})
