/// <reference types="node" />
// T11.9 The header's column is the footer's, on every page (TASKS.md Milestone 11): 1280 px wide at most, with the same
// side padding at every width, so the two logos stand under each other. Before, it was 1140 px wide with 20 px at the
// sides on every page but the homepage: 42 px further in than the footer's at 1280 px.
// The site's stylesheets are applied for real, with the media queries worked out for one width, as in home.t111.test.tsx
// (jsdom has no viewport and no layout). What folds into the menu at each width is tested there.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { Footer } from '../components/Footer'
import { Nav } from '../components/Nav'

// ---------- the stylesheets at one width ----------

/** The stylesheets a page has: the site's two, then Paddle Stack's own on its pages. */
const cssOf = (path: string) =>
  ['global.css', 'home.css', ...(path.startsWith('/paddle-stack') ? ['stack.css'] : [])]
    .map((name) => readFileSync(resolve(process.cwd(), 'src/styles', name), 'utf8'))
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')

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

afterEach(() => {
  document.head.querySelectorAll('style').forEach((s) => s.remove())
})

// ---------- the two columns ----------

function renderAt(path: string, width: number) {
  const style = document.createElement('style')
  style.textContent = atWidth(cssOf(path), width)
  document.head.append(style)
  // jsdom drops a whole sheet it can't read: say so instead of passing by accident.
  expect(style.sheet?.cssRules.length, 'the stylesheets parse').toBeGreaterThan(100)
  render(
    <MemoryRouter initialEntries={[path]}>
      <Nav />
      <Footer />
    </MemoryRouter>,
  )
}

const px = (value: string) => {
  expect(value).toMatch(/^[\d.]+(px)?$/)
  return Number.parseFloat(value)
}

/** Where the content of the column around `logo` starts and ends on a screen `width` px wide. */
function column(logo: Element, width: number) {
  const el = logo.closest<HTMLElement>('.in, .hp-foot-in')!
  const s = getComputedStyle(el)
  expect([s.marginLeft, s.marginRight], 'centred').toEqual(['auto', 'auto'])
  const [left, right] = [px(s.paddingLeft), px(s.paddingRight)]
  const inner = s.boxSizing === 'border-box' ? 0 : left + right
  const wide = Math.min(width, px(s.maxWidth) + inner)
  const from = (width - wide) / 2
  return { wide, start: from + left, end: width - from - right }
}

const headerLogo = () => screen.getByRole('banner').querySelector('a[href="/"] img')!
const footerLogo = () => screen.getByRole('contentinfo').querySelector('img')!

describe('the header’s column is the footer’s (T11.9)', () => {
  const WIDTHS = [360, 390, 820, 821, 1120, 1121, 1280, 1366, 1920]

  // the homepage, whose header is over the photo; every other page; and one with Paddle Stack's styles loaded too
  it.each(['/', '/terms', '/paddle-stack'].flatMap((path) => WIDTHS.map((width) => [path, width] as const)))(
    '%s at %i px: the logos start at the same place, and both columns end at the same place',
    (path, width) => {
      renderAt(path, width)
      const header = column(headerLogo(), width)
      expect(header).toEqual(column(footerLogo(), width))
      expect(header.wide).toBe(Math.min(width, 1280))
    },
  )
})
