/// <reference types="node" />
// T11.8 "What owners ask us" (TASKS.md Milestone 11): #faq, the same questions, tabs, ids and keys as before (T2.1, T2.5),
// beside its heading, now with every answer closed at first. Moved here from sections.test.tsx, whose sections.tsx is gone.
// Plan names: `Faq` from ./Faq (section id `faq`, ids `faq-tab-<id>` and `faq-panel-<id>`), `faqHead` and `faqGroups` in
// src/config/site.ts, `nextTab` from ./tabKeys (its own tests: tabKeys.test.ts).
// Layouts, both themes, contrast and axe need a browser: e2e/landing.spec.ts.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fireEvent, render, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { faqGroups, faqHead } from '../../config/site'
import { Faq } from './Faq'

/** Words of answers allowed per group (user decision 2026-11-02, when the groups grew to 5/4/5). */
const MAX_GROUP_WORDS = 120
/** Questions per group, in config order (players, money, setup). */
const GROUP_SIZES = [5, 3, 5]
const TOTAL = 13

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length

function renderFaq() {
  const { container, unmount } = render(<Faq />)
  expect(container.querySelectorAll('section'), 'one section').toHaveLength(1)
  const section = container.querySelector<HTMLElement>('section#faq')
  if (!section) throw new Error('no section#faq')
  return { section, tabs: within(section).getAllByRole('tab'), user: userEvent.setup(), unmount }
}

/** True if no ancestor (or the element itself) carries the `hidden` attribute. */
const isShown = (el: Element) => el.closest('[hidden]') === null

/** The tabpanel a tab controls, found through its aria-controls id. */
function panelOf(section: HTMLElement, tab: HTMLElement): HTMLElement {
  const id = tab.getAttribute('aria-controls')
  expect(id, 'tab has aria-controls').toBeTruthy()
  const panel = section.querySelector<HTMLElement>(`[id="${id}"]`)
  expect(panel, `panel #${id}`).not.toBeNull()
  return panel!
}

/** Asserts that exactly the tab at `index` is selected, focusable and showing its panel. */
function expectSelected(section: HTMLElement, tabs: HTMLElement[], index: number) {
  tabs.forEach((tab, i) => {
    const { label } = faqGroups[i]
    expect(tab, label).toHaveAttribute('aria-selected', String(i === index))
    expect(tab, label).toHaveAttribute('tabindex', i === index ? '0' : '-1')
    expect(panelOf(section, tab).hasAttribute('hidden'), `${label} panel hidden`).toBe(i !== index)
  })
}

describe('Faq: the head (T11.8)', () => {
  it('is headed "What owners ask us", with a way to ask something else', () => {
    const { section } = renderFaq()
    const headings = within(section).getAllByRole('heading', { level: 2 })
    expect(headings.map((h) => h.textContent)).toEqual(['What owners ask us'])
    expect(section.textContent).toContain(faqHead.lead)
  })

  it('"Message us" opens Messenger (T1.11a)', () => {
    const { section } = renderFaq()
    const links = within(section).getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAccessibleName('Message us')
    expect(links[0]).toHaveAttribute('href', 'https://m.me/61595759948011')
  })
})

describe('Faq: the questions (T2.1)', () => {
  it('has three groups, Players, Money and Your setup, of 5, 3 and 5 questions (13 unique)', () => {
    expect(faqGroups.map((g) => g.id)).toEqual(['players', 'money', 'setup'])
    expect(faqGroups.map((g) => g.label)).toEqual(['Players', 'Money', 'Your setup'])
    expect(faqGroups.map((g) => g.items.length)).toEqual(GROUP_SIZES)
    for (const g of faqGroups) {
      for (const item of g.items) {
        expect(item.q.trim(), g.id).not.toBe('')
        expect(item.a.trim(), item.q).not.toBe('')
      }
    }
    const questions = faqGroups.flatMap((g) => g.items.map((i) => i.q))
    expect(questions).toHaveLength(TOTAL)
    expect(new Set(questions).size).toBe(TOTAL)
  })

  it('has at most 120 words of answers in each group', () => {
    for (const g of faqGroups) {
      const total = g.items.reduce((n, item) => n + words(item.a), 0)
      expect(total, g.id).toBeLessThanOrEqual(MAX_GROUP_WORDS)
    }
  })

  it.each([
    ['players', 'Can players see their booking later?'],
    ['players', 'Can I cancel or move a booking?'],
    ['money', 'Do I need a payment processor?'],
    ['setup', 'Can I manage more than one facility?'],
    ['setup', 'Can I block off a court for maintenance?'],
  ])('keeps the approved question in the %s group: "%s"', (id, q) => {
    const owners = faqGroups.filter((g) => g.items.some((i) => i.q === q)).map((g) => g.id)
    expect(owners).toEqual([id])
  })

  it('no longer mentions PayMongo anywhere in the Money group (T27.9)', () => {
    const money = faqGroups.find((g) => g.id === 'money')!
    expect(money.items.some((i) => /PayMongo/i.test(i.q + i.a))).toBe(false)
  })

  it('makes all thirteen reachable: each one is shown once its group’s tab is selected', async () => {
    const { section, user } = renderFaq()
    const seen = new Set<string>()
    for (const g of faqGroups) {
      await user.click(within(section).getByRole('tab', { name: g.label }))
      for (const item of g.items) {
        expect(isShown(within(section).getByText(item.q)), item.q).toBe(true)
        seen.add(item.q)
      }
      for (const other of faqGroups.filter((o) => o.id !== g.id)) {
        for (const item of other.items) expect(isShown(within(section).getByText(item.q)), item.q).toBe(false)
      }
    }
    expect(seen.size).toBe(TOTAL)
  })
})

describe('Faq: the answers (T11.8)', () => {
  it('are all in the page, and every one is closed at first, the first of each group too', async () => {
    const { section, tabs, user } = renderFaq()
    for (const [i, tab] of tabs.entries()) {
      await user.click(tab)
      const details = [...panelOf(section, tab).querySelectorAll('details')]
      expect(details, faqGroups[i].id).toHaveLength(GROUP_SIZES[i])
      faqGroups[i].items.forEach((item, j) => {
        expect(details[j].open, item.q).toBe(false)
        const summary = details[j].querySelector(':scope > summary')
        expect(summary?.textContent?.trim()).toBe(item.q)
        expect([...details[j].querySelectorAll('p')].map((p) => p.textContent)).toContain(item.a)
      })
    }
  })

  it('each question has its mark drawn beside it, left out for screen readers', () => {
    const { section } = renderFaq()
    const summaries = [...section.querySelectorAll('details > summary')]
    expect(summaries).toHaveLength(TOTAL)
    for (const s of summaries) {
      const marks = [...s.querySelectorAll('svg')]
      expect(marks, s.textContent ?? '').toHaveLength(1)
      expect(marks[0].closest('[aria-hidden="true"]')).not.toBeNull()
    }
  })
})

describe('Faq: the tabs (T2.5)', () => {
  it('is a named tablist with one tab per group, in config order', () => {
    const { section, tabs } = renderFaq()
    expect(within(section).getAllByRole('tablist')).toHaveLength(1)
    const tablist = within(section).getByRole('tablist')
    expect(tablist).toHaveAccessibleName()
    expect(within(tablist).getAllByRole('tab')).toEqual(tabs)
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(faqGroups.map((g) => g.label))
  })

  it('selects the first tab (Players) initially, with a roving tabindex and only its panel shown', () => {
    const { section, tabs } = renderFaq()
    expect(tabs).toHaveLength(3)
    expectSelected(section, tabs, 0)
  })

  it('links each tab to a tabpanel labelled by that tab, holding that group’s questions and answers', () => {
    const { section, tabs } = renderFaq()
    tabs.forEach((tab, i) => {
      const { id, items } = faqGroups[i]
      expect(tab.id).toBe(`faq-tab-${id}`)
      const panel = panelOf(section, tab)
      expect(panel.id).toBe(`faq-panel-${id}`)
      expect(panel).toHaveAttribute('role', 'tabpanel')
      expect(panel).toHaveAttribute('aria-labelledby', tab.id)
      for (const item of items) {
        expect(within(panel).getByText(item.q)).toBeInTheDocument()
        expect([...panel.querySelectorAll('p')].some((p) => p.textContent === item.a), item.q).toBe(true)
      }
    })
  })

  it('keeps all three panels in the DOM, the inactive ones with the hidden attribute', () => {
    const { section } = renderFaq()
    const panels = within(section).getAllByRole('tabpanel', { hidden: true })
    expect(panels).toHaveLength(3)
    expect(panels.filter((p) => p.hasAttribute('hidden'))).toHaveLength(2)
    expect(within(section).getAllByRole('tabpanel')).toHaveLength(1)
  })

  it('switches tabs on click: Money then Your setup then Players', async () => {
    const { section, tabs, user } = renderFaq()
    for (const i of [1, 2, 0]) {
      await user.click(tabs[i])
      expectSelected(section, tabs, i)
    }
  })

  it.each([
    ['ArrowRight moves to the next tab, wrapping from the last to the first', '{ArrowRight}', [1, 2, 0]],
    ['ArrowLeft moves to the one before, wrapping from the first to the last', '{ArrowLeft}', [2, 1, 0]],
  ])('%s, and focuses it', async (_, key, path) => {
    const { section, tabs, user } = renderFaq()
    tabs[0].focus()
    for (const i of path) {
      await user.keyboard(key)
      expectSelected(section, tabs, i)
      expect(tabs[i]).toHaveFocus()
    }
  })

  it('Home and End jump to the first and last tab and focus them, from either end too', async () => {
    const { section, tabs, user } = renderFaq()
    tabs[0].focus()
    for (const [key, i] of [['{Home}', 0], ['{End}', 2], ['{End}', 2], ['{Home}', 0]] as const) {
      await user.keyboard(key)
      expectSelected(section, tabs, i)
      expect(tabs[i]).toHaveFocus()
    }
  })

  it.each(['ArrowUp', 'ArrowDown'])('%s changes nothing and still scrolls the page: these tabs stand side by side (T11.6)', async (key) => {
    const { section, tabs, user } = renderFaq()
    for (const i of [0, 1, 2]) {
      await user.click(tabs[i])
      // fireEvent says false for an event whose default, the scrolling, was prevented
      expect(fireEvent.keyDown(tabs[i], { key }), faqGroups[i].label).toBe(true)
      expectSelected(section, tabs, i)
      expect(tabs[i]).toHaveFocus()
    }
  })
})

describe('Faq: its styles (T11.8)', () => {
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

  it('give a panel that isn’t chosen no display of its own, at any width: one group at a time (L5)', async () => {
    // In a browser a class that sets `display` beats the `hidden` attribute; jsdom hides the element all the same. So
    // the attribute is swapped for a stand-in, here and in the styles: "block" is then an element no style of ours touches.
    const style = document.createElement('style')
    style.textContent = openMedia(`${read('global.css')}\n${read('home.css')}`).replaceAll('[hidden]', '[data-away]')
    document.head.append(style)
    expect(style.sheet?.cssRules.length, 'the stylesheets parse').toBeGreaterThan(100)
    for (const i of [0, 2]) {
      const { section, tabs, user, unmount } = renderFaq()
      await user.click(tabs[i])
      const away = [...section.querySelectorAll<HTMLElement>('[hidden]')]
      expect(away).toHaveLength(2)
      for (const el of away) {
        el.removeAttribute('hidden')
        el.setAttribute('data-away', '')
        expect(['none', 'block'], `${el.id} is hidden`).toContain(getComputedStyle(el).display)
      }
      unmount()
    }
  })
})
