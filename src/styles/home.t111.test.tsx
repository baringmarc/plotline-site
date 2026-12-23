/// <reference types="node" />
// T11.1 What shows at which width (TASKS.md Milestone 11, "Layouts": up to 820 px, 821–1120 px, and wider):
//   - up to 1120 px the nav's links fold into the menu, and up to 820 px its two buttons too;
//   - the header is sticky on every page but the landing page, where it stays with the photo;
//   - the bar is at the bottom of the screen up to 820 px, and out of the way while a form field has focus.
// The site's two stylesheets are applied for real, with the media queries worked out for one width (jsdom has no
// viewport, so it skips them). Overflow, overlaps, contrast and the themes need a browser: e2e/landing.spec.ts.
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { HomeBar } from '../components/HomeBar'
import { Nav } from '../components/Nav'

// ---------- the stylesheets at one width ----------

const file = (path: string) => resolve(process.cwd(), 'src', path)
const read = (path: string) => readFileSync(file(path), 'utf8')

/** Both stylesheets, in the order the browser gets them: main.tsx's imports load one after the other. */
function siteCss(): string {
  if (!existsSync(file('styles/home.css'))) throw new Error('no src/styles/home.css')
  const main = read('main.tsx')
  const global = main.indexOf('styles/global.css')
  // Imported by main.tsx itself, or by a component the router brings in.
  const direct = main.indexOf('styles/home.css')
  const home = direct >= 0 ? direct : main.indexOf('routes/router')
  const css = [read('styles/global.css'), read('styles/home.css')]
  return (home < global ? css.reverse() : css).join('\n').replace(/\/\*[\s\S]*?\*\//g, '')
}

/** Whether one media query (no commas) matches a light-theme screen `width` px wide. */
function matches(query: string, width: number): boolean {
  return query
    .trim()
    .split(/\s+and\s+/)
    .every((part) => {
      const p = part.trim().replace(/^\(\s*|\s*\)$/g, '')
      if (/^(only\s+)?(screen|all)$/.test(p)) return true
      let m = /^(min|max)-width\s*:\s*([\d.]+)px$/.exec(p)
      if (m) return m[1] === 'min' ? width >= Number(m[2]) : width <= Number(m[2])
      m = /^width\s*(<=|>=|<|>)\s*([\d.]+)px$/.exec(p)
      if (!m) return false
      const n = Number(m[2])
      return m[1] === '<=' ? width <= n : m[1] === '>=' ? width >= n : m[1] === '<' ? width < n : width > n
    })
}

/** The stylesheet with each `@media` block that matches `width` opened up, and the others gone. */
function atWidth(css: string, width: number): string {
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
    out += css.slice(i, at)
    const queries = css.slice(at + '@media'.length, open).split(',')
    if (queries.some((q) => matches(q, width))) out += atWidth(css.slice(open + 1, end - 1), width)
    i = end
  }
}

/** Puts the site's styles on the page, for a screen `width` px wide. */
function setWidth(width: number) {
  document.head.querySelectorAll('style').forEach((s) => s.remove())
  const style = document.createElement('style')
  style.textContent = atWidth(siteCss(), width)
  document.head.append(style)
  // jsdom drops a whole sheet it can't read: say so instead of passing by accident.
  expect(style.sheet?.cssRules.length, 'the stylesheets parse').toBeGreaterThan(100)
}

afterEach(() => {
  document.head.querySelectorAll('style').forEach((s) => s.remove())
})

// ---------- the pieces ----------

function renderAt(path: string, width: number) {
  setWidth(width)
  render(
    <MemoryRouter initialEntries={[path]}>
      <Nav />
      <label>
        Venue name <input />
      </label>
      <HomeBar />
    </MemoryRouter>,
  )
  return userEvent.setup()
}

const header = () => screen.getByRole('banner')
const panel = () => document.getElementById('menupanel')!
const menu = () => header().querySelector<HTMLElement>('button[aria-controls="menupanel"]')!
const bar = () => document.querySelector<HTMLElement>('.hp-bar')
/** The top bar's links and buttons, without the logo and the menu's own. */
const barLinks = () =>
  [...header().querySelectorAll('a')].filter((a) => !panel().contains(a) && a.getAttribute('href') !== '/')

describe('the reading of the stylesheets itself', () => {
  it('opens the media blocks that match and drops the others', () => {
    const css = '.a{color:red}@media (max-width: 820px){.b{color:red}}@media (min-width:821px) and (max-width: 1120px){.c{color:red}}.d{color:red}'
    const kept = (width: number) => [...atWidth(css, width).matchAll(/\.([a-d])/g)].map((m) => m[1]).join('')
    expect([360, 820, 821, 1120, 1121].map(kept)).toEqual(['abd', 'abd', 'acd', 'acd', 'ad'])
  })
})

describe.each(['/', '/terms'])('the nav on %s: what folds into the menu (T11.1)', (path) => {
  it.each([1121, 1180, 1366])('%i px: the links and both buttons in the bar, no menu button', (width) => {
    renderAt(path, width)
    expect(barLinks()).toHaveLength(7)
    for (const a of barLinks()) expect(a, a.textContent ?? '').toBeVisible()
    expect(menu()).not.toBeVisible()
    expect(panel()).not.toBeVisible()
  })

  it.each([
    [360, 'only the logo and the menu button', []],
    [820, 'only the logo and the menu button', []],
    [821, 'the links are in the menu, both buttons stay in the bar', ['Try the demo', 'Get your venue online']],
    [1120, 'the links are in the menu, both buttons stay in the bar', ['Try the demo', 'Get your venue online']],
  ])('%i px: %s; the menu opens and closes', async (width, _, stay) => {
    const user = renderAt(path, width)
    expect(barLinks()).toHaveLength(7)
    for (const a of barLinks()) {
      const name = a.textContent?.trim() ?? ''
      if (stay.includes(name)) expect(a, name).toBeVisible()
      else expect(a, name).not.toBeVisible()
    }
    expect(header().querySelector('a[href="/"]')).toBeVisible()
    expect(menu()).toBeVisible()
    expect(panel()).not.toBeVisible()
    await user.click(menu())
    expect(panel()).toBeVisible()
    for (const a of panel().querySelectorAll('a')) expect(a, a.textContent ?? '').toBeVisible()
    await user.keyboard('{Escape}')
    expect(panel()).not.toBeVisible()
  })

  it('a menu left open is gone once the screen is wider than 1120 px', async () => {
    const user = renderAt(path, 1120)
    await user.click(menu())
    expect(panel()).toBeVisible()
    setWidth(1121)
    expect(panel()).not.toBeVisible()
  })
})

describe('the header and the scroll (T11.1)', () => {
  it.each([360, 820, 1120, 1366])('%i px: not sticky over the landing page’s photo', (width) => {
    renderAt('/', width)
    expect(['static', 'relative', 'absolute']).toContain(getComputedStyle(header()).position)
  })

  it.each([360, 820, 1120, 1366])('%i px: sticky on another page', (width) => {
    renderAt('/terms', width)
    expect(getComputedStyle(header()).position).toBe('sticky')
  })
})

describe('the bar at the bottom of the screen (T11.1)', () => {
  it.each([360, 820])('%i px: shown, fixed to the screen', (width) => {
    renderAt('/', width)
    expect(bar()).toBeVisible()
    expect(['fixed', 'sticky']).toContain(getComputedStyle(bar()!).position)
  })

  it.each([821, 1120, 1366])('%i px: not shown', (width) => {
    renderAt('/', width)
    expect(bar()).not.toBeNull()
    expect(bar()).not.toBeVisible()
  })

  it('360 px: gone while a form field has focus, with the styles applied (L5)', async () => {
    renderAt('/', 360)
    expect(bar()).toBeVisible()
    act(() => screen.getByLabelText('Venue name').focus())
    await waitFor(() => {
      if (bar()) expect(bar()).not.toBeVisible()
    })
    // In a browser a class that sets `display` beats the `hidden` attribute; jsdom hides the element all the same.
    // So the attribute is swapped for a stand-in, here and in the styles: only our own rule can hide the bar then.
    const el = bar()
    if (el?.hidden) {
      const style = document.head.querySelector('style')!
      style.textContent = style.textContent!.replaceAll('[hidden]', '[data-away]')
      el.removeAttribute('hidden')
      el.setAttribute('data-away', '')
      expect(getComputedStyle(el).display, '.hp-bar[hidden] needs display: none').toBe('none')
    }
  })
})
