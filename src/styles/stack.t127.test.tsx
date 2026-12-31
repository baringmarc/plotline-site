/// <reference types="node" />
// T12.7 The Full standings popup is wider on a wide screen (TASKS.md Milestone 12, the user's change of 2026-12-31).
// Acceptance: "From 640 px it's up to 720 px wide (it was 440 px), so its table is over 520 px and Win % has its own
// column, as on the board; under 640 px, on a phone, it stays the sheet from the bottom, with Win % under W–L. Every other
// popup keeps its width".
//
// Plan names: `.sb-sheet.st-full` in stack.css; the base `.sb-sheet` and the table's container query (520 px) don't change.
// The page's stylesheets are applied for real, with the media queries worked out for one width, as in
// header.t119.test.tsx (jsdom has no viewport and no layout). The table itself is measured in the browser specs.
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Sheet } from '../features/stack/Sheet'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8')
/** The stylesheets a PaddleLine page has, without their comments. */
const CSS = ['global.css', 'home.css', 'stack.css'].map((name) => read(`src/styles/${name}`)).join('\n').replace(/\/\*[\s\S]*?\*\//g, '')

// ---------- the stylesheets at one width ----------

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

/** An open sheet with this class on a screen `width` px wide. */
function sheetAt(width: number, className?: string) {
  const style = document.createElement('style')
  style.textContent = atWidth(CSS, width)
  document.head.append(style)
  // jsdom drops a whole sheet it can't read: say so instead of passing by accident.
  expect(style.sheet?.cssRules.length, 'the stylesheets parse').toBeGreaterThan(100)
  const { unmount } = render(
    <Sheet title="Popup" onClose={() => {}} className={className}>
      <p>Text</p>
    </Sheet>,
  )
  const el = screen.getByRole('dialog', { name: 'Popup' })
  const own = getComputedStyle(el)
  const around = getComputedStyle(el.parentElement!)
  const look = {
    width: own.width,
    maxWidth: own.maxWidth,
    maxHeight: own.maxHeight,
    borderRadius: own.borderRadius,
    boxSizing: own.boxSizing,
    padding: own.paddingLeft,
    stands: around.alignItems,
    margin: around.paddingLeft,
  }
  unmount()
  style.remove()
  return look
}
const px = (value: string) => {
  expect(value).toMatch(/^[\d.]+px$/)
  return Number.parseFloat(value)
}

/** The width the table needs before Win % has a column of its own. */
const columnFrom = () => {
  const queries = [...CSS.matchAll(/@container\s+st-table\s*\(\s*min-width\s*:\s*([\d.]+)px\s*\)/g)].map((m) => Number(m[1]))
  expect(queries).toHaveLength(1)
  return queries[0]
}

describe('how wide the Full standings popup is (T12.7)', () => {
  it.each([
    [640, 608],
    [820, 720],
    [1280, 720],
  ])('%i px: %i px wide, its table over the 520 px that give Win % its own column', (screenWidth, wide) => {
    const full = sheetAt(screenWidth, 'st-full')
    expect([full.maxWidth, full.width, full.boxSizing, full.stands]).toEqual(['720px', '100%', 'border-box', 'center'])
    const popup = Math.min(screenWidth - 2 * px(full.margin), px(full.maxWidth))
    expect(popup).toBe(wide)
    expect(columnFrom()).toBe(520)
    expect(popup - 2 * px(full.padding)).toBeGreaterThan(columnFrom())
    // The others stay as they were.
    expect(sheetAt(screenWidth)).toEqual({ ...full, maxWidth: '440px' })
  })

  it.each([360, 639])('%i px: the sheet from the bottom, like every other one', (screenWidth) => {
    const full = sheetAt(screenWidth, 'st-full')
    expect([full.maxWidth, full.stands]).toEqual(['560px', 'flex-end'])
    expect(full).toEqual(sheetAt(screenWidth))
  })
})

describe('no other popup has the class (T12.7)', () => {
  it('only the recap and the player’s page ask for it, once each', () => {
    const asks = readdirSync(resolve(process.cwd(), 'src'), { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file))
      .flatMap((file) => [...read(`src/${file}`).matchAll(/\bclassName=\{?[^>]*?["'`\s]st-full\b/g)].map(() => file))
    expect(asks.sort()).toEqual(['features/stack/Recap.tsx', 'features/stack/live/PlayerView.tsx'])
  })
})
