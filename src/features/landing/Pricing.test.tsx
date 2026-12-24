/// <reference types="node" />
// T11.8 "What it costs" (TASKS.md Milestone 11): #pricing, on sage: ₱0 for the venue and the fee per confirmed online
// booking as the heading, "Try your own rate", and four facts. Replaces the short version, `Costs`, the money timeline,
// the percentage comparison and `AtAGlance`, and with them sections.tsx.
// Plan names: `Pricing` from ./Pricing (section id `pricing`), `rateExample` from ./rateExample (its tests:
// rateExample.test.ts), `costs` in src/config/site.ts (its words: src/config/content.test.ts; that its facts agree with
// the Terms: src/routes/SimplePages.test.tsx), and the classes `hp-try` and `hp-cost-facts`.
// The claims rules and the word limits, for every section: claims.test.tsx. The fee on the whole page: LandingPage.test.tsx.
// Layouts, both themes, contrast and axe need a browser: e2e/landing.spec.ts.
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { costs, navLinks, peso, pricing } from '../../config/site'
import { Pricing } from './Pricing'

const RATES = [200, 300, 400, 600]
const LENGTHS = [1, 2, 3]
/** Every rate with every length. */
const CHOICES = RATES.flatMap((rate) => LENGTHS.map((hours) => [rate, hours] as const))

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>
}

function renderPricing() {
  const { container } = render(
    <MemoryRouter>
      <Pricing />
      <Where />
    </MemoryRouter>,
  )
  expect(container.querySelectorAll('section'), 'one section').toHaveLength(1)
  const section = container.querySelector<HTMLElement>('section#pricing')
  if (!section) throw new Error('no section#pricing')
  return { section, user: userEvent.setup() }
}

const shown = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()
/** Whether some element in it says exactly these words. */
const says = (el: Element, words: string) => [el, ...el.querySelectorAll('*')].some((e) => shown(e) === words)
const comesBefore = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
/** An amount as written, and not as the start of a longer one. */
const amount = (pesos: number) => new RegExp(`${peso(pesos)}(?!,?\\d)`)

/** The one element with that class, in `el`. */
function part(el: Element, name: string): HTMLElement {
  const found = el.querySelectorAll<HTMLElement>(`.${name}`)
  expect(found, `.${name}`).toHaveLength(1)
  return found[0]
}

const group = (section: HTMLElement, name: string) => within(section).getByRole('group', { name })
const rateButton = (section: HTMLElement, rate: number) =>
  within(group(section, costs.tryIt.rate)).getByRole('button', { name: peso(rate) })
const lengthButton = (section: HTMLElement, hours: number) =>
  within(group(section, costs.tryIt.hours)).getByRole('button', { name: costs.tryIt.lengthLabel(hours) })

/** The names of the pressed buttons in a group, every button saying whether it is. */
function pressed(el: HTMLElement): string[] {
  const buttons = within(el).getAllByRole('button')
  for (const b of buttons) expect(b.getAttribute('aria-pressed'), shown(b)).toMatch(/^(true|false)$/)
  return buttons.filter((b) => b.getAttribute('aria-pressed') === 'true').map(shown)
}

/** The part a screen reader reads out by itself when it changes. */
function live(section: HTMLElement): HTMLElement {
  const found = section.querySelectorAll<HTMLElement>('[aria-live], [role="status"], [role="alert"]')
  expect(found, 'one live region').toHaveLength(1)
  return found[0]
}

/** Each result's label with its amount. */
const results = (section: HTMLElement) =>
  [...live(section).querySelectorAll('dt')].map((dt) => [shown(dt), dt.nextElementSibling && shown(dt.nextElementSibling)])

/** That rate and length are the ones chosen, and the results are theirs. */
function expectChosen(section: HTMLElement, rate: number, hours: number, fee: number = pricing.bookingFee) {
  expect(pressed(group(section, costs.tryIt.rate))).toEqual([peso(rate)])
  expect(pressed(group(section, costs.tryIt.hours))).toEqual([costs.tryIt.lengthLabel(hours)])
  expect(results(section)).toEqual([
    [costs.tryIt.playerPays, peso(rate * hours + fee)],
    [costs.tryIt.youKeep, peso(rate * hours)],
  ])
}

describe('Pricing: the two prices (T11.8)', () => {
  it('is #pricing, where the nav’s "Pricing" goes', () => {
    renderPricing()
    expect(navLinks.find((l) => l.label === 'Pricing')?.href).toBe('#pricing')
  })

  it('is headed by both prices, each with what it’s for: ₱0 for the venue, then the fee per online booking', () => {
    const { section } = renderPricing()
    const headings = within(section).getAllByRole('heading', { level: 2 })
    expect(headings).toHaveLength(1)
    const words = shown(headings[0])
    expect(words).toMatch(amount(0))
    expect(words).toMatch(amount(pricing.bookingFee))
    const places = [costs.venue.amount, costs.venue.note, costs.booking.amount, costs.booking.note].map((w) => words.indexOf(w))
    expect(places).not.toContain(-1)
    expect(places).toEqual([...places].sort((a, b) => a - b))
  })

  it('says under them what we earn', () => {
    const { section } = renderPricing()
    expect(within(section).getByText(costs.body)).toBeVisible()
  })

  it('shows no amount but the two prices, the rates and what the example comes to', () => {
    const { section } = renderPricing()
    const { rate, hours } = costs.tryIt.start
    const known = [0, pricing.bookingFee, ...RATES, rate * hours, rate * hours + pricing.bookingFee].map(peso)
    const found = shown(section).match(/₱\s?\d+(?:,\d{3})*/g) ?? []
    expect(found.length).toBeGreaterThanOrEqual(8)
    for (const a of found) expect(known).toContain(a)
  })
})

describe('Pricing: "Try your own rate" (T11.8)', () => {
  it('has a group of rates and a group of lengths, each named by the label over it', () => {
    const { section } = renderPricing()
    const box = part(section, 'hp-try')
    expect(within(box).getByText(costs.tryIt.title)).toBeVisible()
    expect(within(box).getAllByRole('group')).toHaveLength(2)
    for (const label of [costs.tryIt.rate, costs.tryIt.hours]) {
      expect(within(box).getByText(label)).toBeVisible()
      expect(box).toContainElement(group(section, label))
    }
    const names = (label: string) => within(group(section, label)).getAllByRole('button').map(shown)
    expect(names(costs.tryIt.rate)).toEqual(RATES.map(peso))
    expect(names(costs.tryIt.hours)).toEqual(['1 hour', '2 hours', '3 hours'])
  })

  it('starts at ₱400 an hour for 2 hours', () => {
    const { section } = renderPricing()
    expectChosen(section, 400, 2)
  })

  it.each(CHOICES)('₱%i an hour for %i h: what the player pays, and what the venue keeps', async (rate, hours) => {
    const { section, user } = renderPricing()
    await user.click(rateButton(section, rate))
    await user.click(lengthButton(section, hours))
    expectChosen(section, rate, hours)
  })

  it('keeps one choice while the other changes, and a choice pressed twice stays chosen', async () => {
    const { section, user } = renderPricing()
    await user.click(lengthButton(section, 3))
    expectChosen(section, 400, 3)
    await user.click(rateButton(section, 600))
    expectChosen(section, 600, 3)
    await user.click(rateButton(section, 600))
    await user.click(lengthButton(section, 3))
    expectChosen(section, 600, 3)
    await user.click(lengthButton(section, 1))
    expectChosen(section, 600, 1)
  })

  it('works from the keyboard, and leaves the focus on the button pressed', async () => {
    const { section, user } = renderPricing()
    rateButton(section, 200).focus()
    await user.keyboard('{Enter}')
    expectChosen(section, 200, 2)
    expect(rateButton(section, 200)).toHaveFocus()
    lengthButton(section, 1).focus()
    await user.keyboard(' ')
    expectChosen(section, 200, 1)
    expect(lengthButton(section, 1)).toHaveFocus()
  })

  it('announces the two results politely, as one, when a choice changes', async () => {
    const { section, user } = renderPricing()
    const region = live(section)
    expect(region.tagName).toBe('DL')
    expect(region).toHaveAttribute('aria-live', 'polite')
    expect(region).toHaveAttribute('aria-atomic', 'true')
    expect(part(section, 'hp-try')).toContainElement(region)
    // only the results: a button in it would be read out with them
    expect(region.querySelectorAll('dt')).toHaveLength(2)
    expect(region.querySelectorAll('dd')).toHaveLength(2)
    expect(region.querySelectorAll('button, a')).toHaveLength(0)

    const before = shown(region)
    await user.click(rateButton(section, 600))
    // the same element with new words: a region that is swapped for another isn't read out
    expect(live(section)).toBe(region)
    expect(shown(region)).not.toBe(before)
    const priced = shown(region)
    await user.click(lengthButton(section, 3))
    expect(live(section)).toBe(region)
    expect(shown(region)).not.toBe(priced)
  })

  it('says where the fee goes: on the monthly invoice', () => {
    const { section } = renderPricing()
    const note = within(part(section, 'hp-try')).getByText(costs.tryIt.note)
    expect(note).toBeVisible()
    expect(shown(note)).toMatch(amount(pricing.bookingFee))
  })
})

describe('Pricing: the four facts (T11.8)', () => {
  it('shows each fact with its title, in order', () => {
    const { section } = renderPricing()
    const facts = part(section, 'hp-cost-facts')
    expect(costs.facts).toHaveLength(4)
    let from = 0
    for (const fact of costs.facts) {
      expect(says(facts, fact.title), fact.title).toBe(true)
      const at = shown(facts).indexOf(fact.title, from)
      expect(at, fact.title).toBeGreaterThanOrEqual(from)
      const body = shown(facts).indexOf(fact.body, at)
      expect(body, fact.body).toBeGreaterThan(at)
      from = body + fact.body.length
    }
  })

  it('leads from the last one, leaving, to the Terms, without loading the site again', async () => {
    const { section, user } = renderPricing()
    const facts = part(section, 'hp-cost-facts')
    const last = costs.facts[3]
    expect(costs.facts.filter((f) => f.link)).toEqual([last])
    const links = within(facts).getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAccessibleName(last.link!.label)
    expect(links[0]).toHaveAttribute('href', '/terms')
    expect(comesBefore(within(facts).getByText(last.title), links[0])).toBe(true)
    await user.click(links[0])
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/terms$/)
  })
})

describe('Pricing: a different fee in config (T11.8)', () => {
  afterEach(() => {
    vi.doUnmock('../../config/pricing')
    vi.resetModules()
  })

  it('changes every amount built from it: the heading, the note, and the result of every rate and length', async () => {
    vi.resetModules()
    vi.doMock('../../config/pricing', async (importOriginal) => {
      const real = await importOriginal<typeof import('../../config/pricing')>()
      const pricing = { ...real.pricing, bookingFee: 15 }
      return { pricing, peso: (n: number) => `${pricing.currency}${n.toLocaleString('en-PH')}` }
    })
    const { Pricing: Swapped } = await import('./Pricing')
    // from the same fresh registry, since the section's link needs its router
    const { MemoryRouter: SwappedRouter } = await import('react-router-dom')
    const { container } = render(
      <SwappedRouter>
        <Swapped />
      </SwappedRouter>,
    )
    const section = container.querySelector<HTMLElement>('section#pricing')!
    const user = userEvent.setup()
    expect(shown(within(section).getByRole('heading', { level: 2 }))).toMatch(/₱15(?!,?\d)/)
    expect(shown(part(section, 'hp-try'))).toMatch(/₱15(?!,?\d)/)
    for (const [rate, hours] of CHOICES) {
      await user.click(rateButton(section, rate))
      await user.click(lengthButton(section, hours))
      expectChosen(section, rate, hours, 15)
      expect(section.outerHTML, `₱${rate}, ${hours} h`).not.toMatch(/₱10(?!,?\d)/)
    }
    expect(shown(live(section))).toContain('₱1,815')
  })
})

describe('Pricing: what it replaces is gone (T11.8)', () => {
  const at = (path: string) => resolve(process.cwd(), path)

  it.each(['sections.tsx', 'pricing.ts'])('%s', (file) => {
    expect(existsSync(at(`src/features/landing/${file}`))).toBe(false)
  })

  it.each([
    ['the short version', ['chips']],
    ['the worked example', ['tile', 'tiles', 'nots', 'bar-wrap', 'paysline', 'brace']],
    ['the money timeline', ['timeline']],
    ['the percentage comparison', ['tablewrap', 'ptable']],
    ['"At a glance"', ['grp']],
    ['the old FAQ’s tabs and the old footer', ['faq-tabs', 'foot']],
  ])('the styles of %s, in global.css and, since T11.9, stack.css', (_, names) => {
    const css = ['global.css', 'stack.css']
      .map((name) => readFileSync(at(`src/styles/${name}`), 'utf8'))
      .join('\n')
      .replace(/\/\*[\s\S]*?\*\//g, '')
    expect(names.filter((name) => new RegExp(`\\.${name}(?![\\w-])`).test(css))).toEqual([])
  })
})
