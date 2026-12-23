/// <reference types="node" />
// T11.3 The ball over the net (TASKS.md Milestone 11): `hp-court-live` on the court starts it, and nothing on the court
// moves under `prefers-reduced-motion`. When the class is there: src/features/landing/HowItWorks.test.tsx.
// The site's two stylesheets are applied for real, with the media queries worked out for one screen (jsdom has none, so
// it skips them), as in home.t111.test.tsx. The court's layouts, its themes and contrast need a browser.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { HowItWorks } from '../features/landing/HowItWorks'
import { VenueDraftProvider } from '../features/landing/VenueDraftProvider'

// ---------- the stylesheets on one screen ----------

type Screen = { width: number; reduced: boolean }

const siteCss = () =>
  ['global.css', 'home.css']
    .map((name) => readFileSync(resolve(process.cwd(), 'src/styles', name), 'utf8'))
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')

/** Whether one media query (no commas) matches a light-theme screen. */
function matches(query: string, { width, reduced }: Screen): boolean {
  return query
    .trim()
    .split(/\s+and\s+/)
    .every((part) => {
      const p = part.trim().replace(/^\(\s*|\s*\)$/g, '')
      if (/^(only\s+)?(screen|all)$/.test(p)) return true
      const motion = /^prefers-reduced-motion(?:\s*:\s*(reduce|no-preference))?$/.exec(p)
      if (motion) return reduced === (motion[1] !== 'no-preference')
      const size = /^(min|max)-width\s*:\s*([\d.]+)px$/.exec(p)
      if (size) return size[1] === 'min' ? width >= Number(size[2]) : width <= Number(size[2])
      const range = /^width\s*(<=|>=|<|>)\s*([\d.]+)px$/.exec(p)
      if (!range) return false
      const n = Number(range[2])
      return range[1] === '<=' ? width <= n : range[1] === '>=' ? width >= n : range[1] === '<' ? width < n : width > n
    })
}

/** The stylesheet with each `@media` block that matches the screen opened up, and the others gone. */
function on(css: string, screen: Screen): string {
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
    if (queries.some((q) => matches(q, screen))) out += on(css.slice(open + 1, end - 1), screen)
    i = end
  }
}

afterEach(() => {
  document.head.querySelectorAll('style').forEach((s) => s.remove())
})

// ---------- the court ----------

/** The court on that screen, with the ball started (`live`) or not. */
function renderCourt(screen: Screen, live: boolean) {
  const style = document.createElement('style')
  style.textContent = on(siteCss(), screen)
  document.head.append(style)
  // jsdom drops a whole sheet it can't read: say so instead of passing by accident.
  expect(style.sheet?.cssRules.length, 'the stylesheets parse').toBeGreaterThan(100)
  const { container } = render(
    <VenueDraftProvider>
      <HowItWorks />
    </VenueDraftProvider>,
  )
  const court = container.querySelector<HTMLElement>('.hp-court')
  if (!court) throw new Error('no .hp-court')
  // By hand, so the class is all that differs between the two.
  court.classList.toggle('hp-court-live', live)
  return court
}

const parts = (court: HTMLElement) => [court, ...court.querySelectorAll('*')]

/** The styles of every part of the court. */
const looks = (court: HTMLElement) =>
  parts(court).map((el) => {
    const s = getComputedStyle(el)
    return [...s].map((p) => `${p}: ${s.getPropertyValue(p)}`).join('; ')
  })

/** The parts that move: a transition or an animation is set on them. jsdom keeps a shorthand as written and leaves its longhands alone. */
const moving = (court: HTMLElement) =>
  parts(court).filter((el) => {
    const s = getComputedStyle(el)
    const set = (shorthand: string, longhand: string, still: string[]) => {
      const value = s.getPropertyValue(shorthand)
      return value ? !/^none\b/.test(value) : !still.includes(s.getPropertyValue(longhand))
    }
    return set('transition', 'transition-duration', ['', '0s']) || set('animation', 'animation-name', ['', 'none'])
  })

describe('the reading of the stylesheets itself', () => {
  it('opens the blocks for reduced motion only when it’s asked for', () => {
    const css =
      '.a{}@media (prefers-reduced-motion: reduce), print{.b{}}@media (prefers-reduced-motion: no-preference) and (min-width: 821px){.c{}}@media (max-width: 820px){.d{}}'
    const kept = (width: number, reduced: boolean) =>
      [...on(css, { width, reduced }).matchAll(/\.([a-d])/g)].map((m) => m[1]).join('')
    expect([kept(1366, false), kept(1366, true), kept(360, false), kept(360, true)]).toEqual(['ac', 'ab', 'ad', 'abd'])
  })
})

describe('the ball over the net (T11.3)', () => {
  it.each([821, 1366])('%i px: the class hp-court-live changes the drawing, and something on the court moves', (width) => {
    const screen = { width, reduced: false }
    const waiting = renderCourt(screen, false)
    const before = looks(waiting)
    waiting.classList.add('hp-court-live')
    expect(looks(waiting)).not.toEqual(before)
    expect(moving(waiting).length).toBeGreaterThan(0)
  })

  it.each([360, 821, 1366])('%i px: nothing on the court moves under prefers-reduced-motion', (width) => {
    for (const live of [false, true]) {
      const court = renderCourt({ width, reduced: true }, live)
      expect(moving(court).map((el) => el.className)).toEqual([])
    }
  })
})
