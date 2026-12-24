/// <reference types="node" />
// T11.6 "The admin tour, on the dark band" (TASKS.md Milestone 11): #tour, the seven admin pages as tabs beside their
// screenshot, a phone shot over two of them, one title and one line each, and a button that puts the demo video in the
// screenshots' place. Replaces T4.1's tour and T4.2's "Watch the demo" block under it (AdminDemo.test.tsx is gone).
// Plan names: `AdminTour` from ./AdminTour (section id `tour`, ids `admin-tab-<id>` and `admin-panel-<id>`), `adminTour`,
// `adminTourHead` and `adminDemo` in src/config/site.ts (their words and files: src/config/adminTour.test.ts and
// adminDemo.test.ts), and the classes `hp-tour-stage`, `hp-shot-phone` and `hp-tour-words`. The keys' own: tabKeys.test.ts.
// That the video plays, that nothing of it loads before the click, the tabs' row on a phone, contrast and axe need a
// browser: e2e/landing.spec.ts.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { adminDemo, adminTour, adminTourHead } from '../../config/site'
import { AdminTour } from './AdminTour'

const LABELS = ['Dashboard', 'Bookings', 'Schedule', 'Open Play', 'Courts', 'Reports', 'Settings']
const IDS = ['dashboard', 'bookings', 'schedule', 'open-play', 'courts', 'reports', 'settings']
const LAST = IDS.length - 1

function renderTour() {
  const { container, unmount } = render(<AdminTour />)
  expect(container.querySelectorAll('section'), 'one section').toHaveLength(1)
  const section = container.querySelector<HTMLElement>('section#tour')
  if (!section) throw new Error('no section#tour')
  return { section, unmount, user: userEvent.setup() }
}

const shown = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()
const tabsOf = (section: HTMLElement) => within(section).getAllByRole('tab')
const panelOf = (section: HTMLElement, i: number) => section.querySelector<HTMLElement>(`[id="admin-panel-${IDS[i]}"]`)!
/** Every image in it, the ones in hidden panels too. */
const images = (el: HTMLElement) => [...el.querySelectorAll('img')]
const srcs = (imgs: HTMLElement[]) => imgs.map((img) => img.getAttribute('src'))
/** The screenshots of a page, as the config has them. */
const shotsOf = (i: number) => [adminTour[i].shot, adminTour[i].phone].flatMap((s) => (s ? [s] : []))

/** The section's one button (the tabs aside), which is on the page shown. */
function theButton(section: HTMLElement): HTMLElement {
  const found = within(section).getAllByRole('button')
  expect(found, 'one button').toHaveLength(1)
  expect(within(section).getByRole('tabpanel')).toContainElement(found[0])
  return found[0]
}

/** The tab at `index` is the one chosen, and its panel the only one shown; the other six are there, hidden. */
function expectSelected(section: HTMLElement, index: number) {
  const tabs = tabsOf(section)
  expect(tabs).toHaveLength(7)
  tabs.forEach((tab, i) => {
    expect(tab, IDS[i]).toHaveAttribute('aria-selected', String(i === index))
    expect(tab, IDS[i]).toHaveAttribute('tabindex', i === index ? '0' : '-1')
    expect(panelOf(section, i).hasAttribute('hidden'), `${IDS[i]} panel hidden`).toBe(i !== index)
  })
  expect(within(section).getAllByRole('tabpanel')).toEqual([panelOf(section, index)])
}

/** The page at `index` with its screenshots, and nothing of the video. */
function expectScreenshots(section: HTMLElement, index: number) {
  expectSelected(section, index)
  expect(srcs(within(section).getAllByRole('img'))).toEqual(shotsOf(index).map((s) => s.src))
  expect(section.querySelectorAll('video, track, iframe')).toHaveLength(0)
  expect(section.innerHTML).not.toContain('admin-demo')
  expect(theButton(section)).toHaveAccessibleName(adminDemo.watch)
}

/** The page at `index` with the video in the place of its screenshots. */
function expectVideo(section: HTMLElement, index: number): HTMLVideoElement {
  expectSelected(section, index)
  const videos = section.querySelectorAll('video')
  expect(videos, 'one video').toHaveLength(1)
  expect(panelOf(section, index)).toContainElement(videos[0])
  expect(videos[0]).toBeVisible()
  expect(srcs(within(section).queryAllByRole('img')), 'no screenshot beside it').toEqual([])
  expect(theButton(section)).toHaveAccessibleName(adminDemo.back)
  return videos[0]
}

describe('AdminTour: the head and the tabs (T4.1, T11.6)', () => {
  it('is headed "Your admin, at the counter or on your phone", with nothing left of the old tour', () => {
    const { section } = renderTour()
    expect(within(section).getAllByRole('heading', { level: 2 }).map(shown)).toEqual([
      'Your admin, at the counter or on your phone',
    ])
    for (const old of ['Your side', 'Watch the demo']) expect(within(section).queryByText(old), old).toBeNull()
    expect(section.querySelectorAll('ul, ol, li'), 'no callouts').toHaveLength(0)
    const classes = [section, ...section.querySelectorAll('[class]')].flatMap((el) => [...el.classList])
    expect(classes.filter((name) => /^(admin-.*|browser-bar|white|shead)$/.test(name))).toEqual([])
  })

  it('has a named tablist with the seven pages in the app’s order, each by its full name', () => {
    const { section } = renderTour()
    const tablist = within(section).getByRole('tablist', { name: adminTourHead.tabsLabel })
    const tabs = within(tablist).getAllByRole('tab')
    expect(tabs.map(shown)).toEqual(LABELS)
    for (const [i, tab] of tabs.entries()) {
      expect(tab.tagName).toBe('BUTTON')
      expect(tab).toHaveAccessibleName(LABELS[i])
    }
  })

  it('uses the ids admin-tab-<id> and admin-panel-<id>, each tab controlling its panel, labelled by that tab', () => {
    const { section } = renderTour()
    tabsOf(section).forEach((tab, i) => {
      expect(tab.id).toBe(`admin-tab-${IDS[i]}`)
      expect(tab).toHaveAttribute('aria-controls', `admin-panel-${IDS[i]}`)
      expect(panelOf(section, i)).toHaveAttribute('role', 'tabpanel')
      expect(panelOf(section, i)).toHaveAttribute('aria-labelledby', `admin-tab-${IDS[i]}`)
    })
  })

  it('opens on Dashboard, with the other six panels in the page, hidden', () => {
    const { section } = renderTour()
    expect(within(section).getAllByRole('tabpanel', { hidden: true })).toHaveLength(7)
    expectScreenshots(section, 0)
  })

  it('a click on any tab shows its page, and only that one', async () => {
    const { section, user } = renderTour()
    for (const i of [4, 6, 1, 2, 5, 3, 0]) {
      await user.click(within(section).getByRole('tab', { name: LABELS[i] }))
      expectScreenshots(section, i)
    }
  })
})

describe('AdminTour: the keys (T4.1; Up and Down since T11.6)', () => {
  it.each([
    ['ArrowRight', 0, 1],
    ['ArrowRight', LAST, 0],
    ['ArrowDown', 0, 1],
    ['ArrowDown', LAST, 0],
    ['ArrowLeft', LAST, LAST - 1],
    ['ArrowLeft', 0, LAST],
    ['ArrowUp', LAST, LAST - 1],
    ['ArrowUp', 0, LAST],
    ['Home', LAST, 0],
    ['Home', 3, 0],
    ['End', 0, LAST],
    ['End', 3, LAST],
  ])('%s on tab %i shows tab %i, with the focus on it', async (key, from, to) => {
    const { section, user } = renderTour()
    const tabs = tabsOf(section)
    await user.click(tabs[from])
    await user.keyboard(`{${key}}`)
    expectScreenshots(section, to)
    expect(tabs[to]).toHaveFocus()
  })

  it.each(['ArrowRight', 'ArrowDown'])('%s seven times goes through every page and back to the first', async (key) => {
    const { section, user } = renderTour()
    tabsOf(section)[0].focus()
    for (const i of [1, 2, 3, 4, 5, 6, 0]) {
      await user.keyboard(`{${key}}`)
      expectScreenshots(section, i)
      expect(tabsOf(section)[i]).toHaveFocus()
    }
  })

  it('doesn’t scroll the page with its own keys, and leaves the others to the browser', () => {
    const { section } = renderTour()
    // fireEvent says false for an event whose default was prevented
    for (const key of ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'End', 'Home']) {
      const tab = within(section).getByRole('tab', { selected: true })
      expect(fireEvent.keyDown(tab, { key }), key).toBe(false)
    }
    expectSelected(section, 0)
    for (const key of ['Tab', 'PageDown', 'Escape', 'a']) {
      expect(fireEvent.keyDown(tabsOf(section)[0], { key }), key).toBe(true)
      expectSelected(section, 0)
    }
  })

  it('Tab goes from the chosen tab to the button, past the other six', async () => {
    const { section, user } = renderTour()
    await user.click(tabsOf(section)[2])
    await user.tab()
    // a tab panel may take focus itself
    if (document.activeElement === panelOf(section, 2)) await user.tab()
    expect(theButton(section)).toHaveFocus()
  })
})

describe('AdminTour: each page’s words and pictures (T11.6)', () => {
  it('has the title in bold, then its line, in every panel', () => {
    const { section } = renderTour()
    adminTour.forEach((t, i) => {
      const words = panelOf(section, i).querySelectorAll<HTMLElement>('.hp-tour-words')
      expect(words, t.id).toHaveLength(1)
      const bold = [...words[0].querySelectorAll('b')]
      expect(bold.map(shown), t.id).toEqual([t.title])
      expect(shown(bold[0].parentElement!), t.id).toBe(`${t.title} ${t.body}`)
    })
  })

  it('has its screenshot, then its phone shot if there is one, each with its alt text and its size', () => {
    const { section } = renderTour()
    adminTour.forEach((_, i) => {
      const found = images(panelOf(section, i))
      const shots = shotsOf(i)
      expect(srcs(found), IDS[i]).toEqual(shots.map((s) => s.src))
      shots.forEach((s, j) => {
        expect(found[j], s.src).toHaveAttribute('alt', s.alt)
        expect(found[j], s.src).toHaveAttribute('width', String(s.width))
        expect(found[j], s.src).toHaveAttribute('height', String(s.height))
        expect(found[j].closest('.hp-tour-stage'), s.src).not.toBeNull()
      })
    })
    expect(images(section)).toHaveLength(9)
  })

  it('has a phone shot over Dashboard and Bookings, and over no other page', () => {
    const { section } = renderTour()
    const phones = [...section.querySelectorAll<HTMLElement>('.hp-shot-phone')]
    // the class may be on the picture itself or on what's around it
    const pictures = phones.map((el) => (el.matches('img') ? el : el.querySelector<HTMLElement>('img')!))
    expect(srcs(pictures)).toEqual(['/admin-tour/dashboard-phone.png', '/admin-tour/bookings-phone.png'])
    expect(phones.map((el) => el.closest('[role="tabpanel"]'))).toEqual([panelOf(section, 0), panelOf(section, 1)])
  })

  it('loads the first screenshot eagerly and every other image lazily, so the hidden panels fetch nothing; all decode async', () => {
    const { section } = renderTour()
    const [first, ...rest] = images(section)
    expect(first).toHaveAttribute('src', '/admin-tour/dashboard-desktop.png')
    expect(first).toHaveAttribute('loading', 'eager')
    expect(rest).toHaveLength(8)
    for (const img of rest) expect(img, img.src).toHaveAttribute('loading', 'lazy')
    for (const img of [first, ...rest]) expect(img, img.src).toHaveAttribute('decoding', 'async')
  })

  it('keeps the others lazy as the pages are looked at, the video too', async () => {
    const { section, user } = renderTour()
    for (const tab of tabsOf(section)) {
      await user.click(tab)
      await user.click(theButton(section))
      await user.click(theButton(section))
      const eager = images(section).filter((img) => img.getAttribute('loading') !== 'lazy')
      expect(srcs(eager), shown(tab)).toEqual(['/admin-tour/dashboard-desktop.png'])
    }
  })
})

describe('AdminTour: the demo video, only when it’s asked for (T4.2, T11.6)', () => {
  it('has nothing of it in the page before, whichever page is looked at', async () => {
    const { section, user } = renderTour()
    expectScreenshots(section, 0)
    for (const [i, tab] of tabsOf(section).entries()) {
      await user.click(tab)
      expectScreenshots(section, i)
    }
    expect(document.head.innerHTML).not.toContain('admin-demo')
  })

  it.each(IDS.map((id, i) => [id, i] as const))('%s: the button puts it in the screenshots’ place, and puts them back', async (_, i) => {
    const { section, user } = renderTour()
    await user.click(tabsOf(section)[i])
    expect(theButton(section)).toHaveAccessibleName('Watch the admin in 70 seconds')
    await user.click(theButton(section))
    const video = expectVideo(section, i)
    expect(video.closest('.hp-tour-stage'), 'where the screenshots were').not.toBeNull()
    await user.click(theButton(section))
    expectScreenshots(section, i)
    expect(video.isConnected, 'gone, so it stops').toBe(false)
  })

  it('plays at once, without sound, with controls, in the page on a phone, and doesn’t loop', async () => {
    const { section, user } = renderTour()
    await user.click(theButton(section))
    const video = expectVideo(section, 0)
    expect(video).toHaveAttribute('controls')
    expect(video).toHaveAttribute('autoplay')
    expect(video.muted).toBe(true)
    expect(video).toHaveAttribute('playsinline')
    expect(video).not.toHaveAttribute('loop')
  })

  it('has its poster, and its size (1280 x 720), so the room is right before it loads', async () => {
    const { section, user } = renderTour()
    await user.click(theButton(section))
    const video = expectVideo(section, 0)
    expect(video).toHaveAttribute('poster', '/admin-tour/admin-demo-poster.jpg')
    expect(video).toHaveAttribute('width', '1280')
    expect(video).toHaveAttribute('height', '720')
  })

  it('has a name for screen readers, from the config', async () => {
    const { section, user } = renderTour()
    await user.click(theButton(section))
    const video = expectVideo(section, 0)
    expect(video).toHaveAccessibleName()
    expect(Object.values(adminDemo)).toContain(video.getAttribute('aria-label'))
  })

  it('has both sources, WebM first and then MP4, each with its type', async () => {
    const { section, user } = renderTour()
    await user.click(theButton(section))
    const video = expectVideo(section, 0)
    expect(video).not.toHaveAttribute('src')
    const sources = [...video.querySelectorAll('source')].map((s) => [s.getAttribute('src'), s.getAttribute('type')])
    expect(sources).toEqual([
      ['/admin-tour/admin-demo.webm', 'video/webm'],
      ['/admin-tour/admin-demo.mp4', 'video/mp4'],
    ])
  })

  it('has the captions track, not on by default (the captions are in the picture)', async () => {
    const { section, user } = renderTour()
    await user.click(theButton(section))
    const tracks = expectVideo(section, 0).querySelectorAll('track')
    expect(tracks).toHaveLength(1)
    expect(tracks[0]).toHaveAttribute('kind', 'captions')
    expect(tracks[0]).toHaveAttribute('src', '/admin-tour/admin-demo.vtt')
    expect(tracks[0]).toHaveAttribute('srclang', 'en')
    expect(tracks[0]).toHaveAttribute('label', adminDemo.captions.label)
    expect(tracks[0]).not.toHaveAttribute('default')
  })

  it('says beside it how long it is and that it has no sound', async () => {
    const { section, user } = renderTour()
    await user.click(theButton(section))
    expect(expectVideo(section, 0).closest('[role="tabpanel"]')).toHaveTextContent(adminDemo.caption)
  })

  it.each([
    ['Enter', '{Enter}'],
    ['Space', ' '],
  ])('works with %s, and stays the same button, with the focus on it', async (_, key) => {
    const { section, user } = renderTour()
    const button = theButton(section)
    button.focus()
    await user.keyboard(key)
    expectVideo(section, 0)
    expect(theButton(section)).toBe(button)
    expect(button).toHaveFocus()
    await user.keyboard(key)
    expectScreenshots(section, 0)
    expect(theButton(section)).toBe(button)
    expect(button).toHaveFocus()
  })
})

describe('AdminTour: choosing a tab puts the screenshots back (T11.6)', () => {
  it('from the video on the last tab to another, and back to the last: screenshots on both', async () => {
    const { section, user } = renderTour()
    const tabs = tabsOf(section)
    await user.click(tabs[LAST])
    await user.click(theButton(section))
    const video = expectVideo(section, LAST)
    await user.click(tabs[0])
    expectScreenshots(section, 0)
    expect(video.isConnected).toBe(false)
    await user.click(tabs[LAST])
    expectScreenshots(section, LAST)
    // and the button still does what it says
    await user.click(theButton(section))
    expectVideo(section, LAST)
  })

  it.each([
    ['ArrowRight', LAST, 0],
    ['ArrowDown', LAST, 0],
    ['ArrowLeft', 0, LAST],
    ['ArrowUp', 0, LAST],
    ['Home', LAST, 0],
    ['End', 0, LAST],
  ])('with the keys too, at both ends: %s from tab %i to tab %i, and back', async (key, from, to) => {
    const { section, user } = renderTour()
    const tabs = tabsOf(section)
    await user.click(tabs[from])
    await user.click(theButton(section))
    expectVideo(section, from)
    tabs[from].focus()
    await user.keyboard(`{${key}}`)
    expectScreenshots(section, to)
    expect(tabs[to]).toHaveFocus()
    await user.keyboard(from === 0 ? '{Home}' : '{End}')
    expectScreenshots(section, from)
  })

  it('the tab of the page the video is open on, too', async () => {
    const { section, user } = renderTour()
    await user.click(tabsOf(section)[LAST])
    await user.click(theButton(section))
    expectVideo(section, LAST)
    await user.click(tabsOf(section)[LAST])
    expectScreenshots(section, LAST)
  })
})

describe('AdminTour: its styles (T11.6)', () => {
  const read = (path: string) => readFileSync(resolve(process.cwd(), 'src/styles', path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

  /** The stylesheet with every `@media` block opened up: jsdom skips them. */
  function openMedia(css: string): string {
    let out = ''
    let i = 0
    for (;;) {
      const at = css.indexOf('@media', i)
      if (at < 0) return out + css.slice(i)
      const open = css.indexOf('{', at)
      let depth = 1
      let end = open + 1
      while (depth > 0 && end < css.length) {
        if (css[end] === '{') depth++
        else if (css[end] === '}') depth--
        end++
      }
      out += css.slice(i, at) + css.slice(open + 1, end - 1)
      i = end
    }
  }

  afterEach(() => {
    document.head.querySelectorAll('style').forEach((s) => s.remove())
  })

  it('takes the old tour’s out of global.css, and they didn’t move to stack.css (T11.9)', () => {
    const left = [...`${read('global.css')}\n${read('stack.css')}`.matchAll(/\.([a-z][\w-]*)/gi)].map((m) => m[1])
    expect([...new Set(left.filter((name) => /^(admin-.+|browser-bar)$/.test(name)))]).toEqual([])
  })

  it('gives nothing hidden a display of its own, at any width: one panel at a time, and the video or the screenshots (L5)', async () => {
    // In a browser a class that sets `display` beats the `hidden` attribute; jsdom hides the element all the same. So
    // the attribute is swapped for a stand-in, here and in the styles: "block" is then an element no style of ours touches.
    const style = document.createElement('style')
    style.textContent = openMedia(`${read('global.css')}\n${read('home.css')}`).replaceAll('[hidden]', '[data-away]')
    document.head.append(style)
    expect(style.sheet?.cssRules.length, 'the stylesheets parse').toBeGreaterThan(100)
    for (const withVideo of [false, true]) {
      for (const i of [0, LAST]) {
        const { section, user, unmount } = renderTour()
        await user.click(tabsOf(section)[i])
        if (withVideo) await user.click(theButton(section))
        const away = [...section.querySelectorAll<HTMLElement>('[hidden]')]
        expect(away.length).toBeGreaterThanOrEqual(6)
        for (const el of away) {
          el.removeAttribute('hidden')
          el.setAttribute('data-away', '')
          expect(['none', 'block'], `${el.id || el.className} is hidden`).toContain(getComputedStyle(el).display)
        }
        unmount()
      }
    }
    expect(screen.queryByRole('tablist')).toBeNull()
  })
})
