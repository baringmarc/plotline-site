// T11.7 The review form on its own page, /review (TASKS.md Milestone 11). What it sends is unchanged: the fields of
// court-booking-system docs/PLATFORM.md §4 `site-review`, with the rules and messages of src/lib/siteForms.ts. Its words
// come from `reviews.form` in src/config/site.ts, and after sending the thanks is an h2 that takes the focus.
// Fields are filled with one change each, as in src/features/contact/VenueForm.test.tsx (T1.19).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reviews } from '../../config/site'
import type { ReviewPayload } from '../../lib/siteForms'
import type { FeedbackReply } from './api'
import { ReviewForm } from './ReviewForm'

const sendReview = vi.fn<(p: ReviewPayload) => Promise<FeedbackReply>>()
vi.mock('./api', () => ({ sendReview: (p: ReviewPayload) => sendReview(p), fetchApprovedReviews: () => Promise.resolve([]) }))

const THANKS = 'Thank you! Your review will show once we approve it.'

function renderForm() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ReviewForm />
      </MemoryRouter>
    </QueryClientProvider>,
  ).container
}

/** The box whose label starts with these words: the venue's goes on with "(optional)". "Venue owner" is a choice, not a box. */
const box = <T extends HTMLInputElement | HTMLTextAreaElement = HTMLInputElement>(words: string) =>
  screen.getByLabelText<T>(new RegExp(`^${words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), {
    selector: 'input:not([type="radio"]):not([type="checkbox"]), textarea',
  })

const field = {
  name: () => box(reviews.form.name),
  venue: () => box(reviews.form.venue),
  quote: () => box<HTMLTextAreaElement>(reviews.form.quote),
}
type Key = keyof typeof field

const star = (n: number) => within(screen.getByRole('group', { name: reviews.form.rating })).getByRole('button', { name: reviews.form.star(n) })
const role = (name: string) => within(screen.getByRole('radiogroup', { name: reviews.form.role })).getByRole('radio', { name })
const consent = () => screen.getByRole('checkbox', { name: reviews.form.consent })
const sendButton = () => screen.getByRole('button', { name: reviews.form.send })

function fill(values: Partial<Record<Key, string>>) {
  for (const [key, value] of Object.entries(values) as [Key, string][]) {
    const el = field[key]()
    act(() => el.focus())
    fireEvent.input(el, { target: { value } })
  }
}

const GOOD = { name: 'Ana R.', venue: 'Acme Courts', quote: 'Booked our Tuesday game in a minute.' }

/** Everything filled in and agreed to, with `over` in place of the good answers. */
function fillAll(over: Partial<Record<Key, string>> = {}) {
  fireEvent.click(star(4))
  fill({ ...GOOD, ...over })
  fireEvent.click(consent())
}

const send = () => act(async () => void fireEvent.click(sendButton()))
const sent = () => sendReview.mock.calls.map(([payload]) => payload)

beforeEach(() => {
  sendReview.mockReset()
  sendReview.mockResolvedValue({ ok: true, message: THANKS })
  // jsdom has no scrolling.
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('ReviewForm: what it asks (T11.7)', () => {
  it('has the stars, the name, player or owner, the venue, the review and the consent', () => {
    renderForm()
    const stars = within(screen.getByRole('group', { name: reviews.form.rating })).getAllByRole('button')
    expect(stars).toHaveLength(5)
    stars.forEach((button, i) => expect(button).toHaveAccessibleName(reviews.form.star(i + 1)))
    expect(field.name()).toHaveAttribute('placeholder', reviews.form.namePlaceholder)
    expect(field.venue()).toHaveAttribute('placeholder', reviews.form.venuePlaceholder)
    expect(field.venue().labels?.[0]).toHaveTextContent(reviews.form.optional)
    expect(role(reviews.roles.player)).toBeChecked()
    expect(role(reviews.roles.owner)).not.toBeChecked()
    expect(field.quote()).toBeVisible()
    expect(consent()).not.toBeChecked()
    expect(sendButton()).toBeEnabled()
  })

  it('stops typing at the platform’s limits: 60 for the name, 80 for the venue, 400 for the review', () => {
    renderForm()
    expect([field.name(), field.venue(), field.quote()].map((el) => el.maxLength)).toEqual([60, 80, 400])
  })
})

describe('ReviewForm: what it sends (T11.7, PLATFORM.md §4 `site-review`)', () => {
  it('sends the platform’s fields and no others, `started` being the first touch', async () => {
    const start = Date.UTC(2026, 11, 24, 4, 0, 0)
    vi.useFakeTimers({ toFake: ['Date'], now: start })
    renderForm()
    vi.setSystemTime(start + 2_000)
    act(() => field.name().focus())
    vi.setSystemTime(start + 30_000)
    fillAll()
    await send()
    expect(sent()).toEqual([
      {
        name: 'Ana R.',
        venue: 'Acme Courts',
        quote: 'Booked our Tuesday game in a minute.',
        role: 'player',
        rating: 4,
        consent: true,
        website: '',
        started: start + 2_000,
      },
    ])
  })

  it('sends an owner’s review, with the last star picked, and an empty venue when there is none', async () => {
    renderForm()
    fireEvent.click(star(2))
    fillAll({ venue: '' })
    fireEvent.click(star(5))
    fireEvent.click(role(reviews.roles.owner))
    expect([1, 2, 3, 4, 5].filter((n) => star(n).getAttribute('aria-pressed') === 'true')).toEqual([5])
    await send()
    expect(sent()).toEqual([expect.objectContaining({ role: 'owner', rating: 5, venue: '' })])
  })

  it('keeps the honeypot out of people’s way, and sends what a bot puts in it', async () => {
    const container = renderForm()
    const trap = container.querySelector<HTMLInputElement>('[aria-hidden="true"] input')
    expect(trap).not.toBeNull()
    expect(trap).toHaveAttribute('tabindex', '-1')
    expect(trap).toHaveAttribute('autocomplete', 'off')
    fillAll()
    fireEvent.input(trap!, { target: { value: 'https://spam.test' } })
    await send()
    expect(sent()).toEqual([expect.objectContaining({ website: 'https://spam.test' })])
  })
})

describe('ReviewForm: its checks (T11.7)', () => {
  it.each<[string, () => void, string]>([
    ['nothing filled in', () => {}, 'Please pick a star rating.'],
    ['no star', () => [fill(GOOD), fireEvent.click(consent())], 'Please pick a star rating.'],
    ['no name', () => fillAll({ name: '   ' }), 'Please enter your name.'],
    ['a name of 61 characters', () => fillAll({ name: 'N'.repeat(61) }), 'Please enter your name.'],
    ['a venue of 81 characters', () => fillAll({ venue: 'V'.repeat(81) }), 'The venue name is too long.'],
    ['a review of 9 characters', () => fillAll({ quote: 'Q'.repeat(9) }), 'Please write a few words (10 characters at least).'],
    ['a review of 401 characters', () => fillAll({ quote: 'Q'.repeat(401) }), 'Your review is too long (400 characters at most).'],
    ['no consent', () => [fireEvent.click(star(4)), fill(GOOD)], 'Please allow us to show your review.'],
  ])('%s: says so and sends nothing', async (_, answer, message) => {
    renderForm()
    expect(screen.queryByRole('alert')).toBeNull()
    answer()
    await send()
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(sendReview).not.toHaveBeenCalled()
  })

  it.each<[string, Partial<Record<Key, string>>]>([
    ['a review of 10 characters', { quote: 'Q'.repeat(10) }],
    ['the longest answers', { name: 'N'.repeat(60), venue: 'V'.repeat(80), quote: 'Q'.repeat(400) }],
  ])('sends %s', async (_, answers) => {
    renderForm()
    fillAll(answers)
    await send()
    expect(sent()).toEqual([expect.objectContaining(answers)])
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('ReviewForm: sending (T11.7)', () => {
  it('says it is sending, and can’t be sent twice', async () => {
    sendReview.mockReturnValue(new Promise(() => {}))
    renderForm()
    fillAll()
    await send()
    const button = screen.getByRole('button', { name: reviews.form.sending })
    expect(button).toBeDisabled()
    fireEvent.click(button)
    expect(sendReview).toHaveBeenCalledTimes(1)
  })

  it('thanks the visitor in an h2 that takes the focus, in the form’s place', async () => {
    const container = renderForm()
    fillAll()
    await send()
    const thanks = await screen.findByRole('heading', { level: 2, name: THANKS })
    expect(thanks).toHaveFocus()
    expect(container.querySelector('form')).toBeNull()
  })

  it('shows the server’s message when it fails, keeps what was typed, and can be sent again', async () => {
    sendReview.mockRejectedValueOnce(new Error('Something went wrong. Please try again.'))
    renderForm()
    fillAll()
    await send()
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.')
    expect([field.name().value, field.venue().value, field.quote().value]).toEqual([GOOD.name, GOOD.venue, GOOD.quote])
    expect(star(4)).toHaveAttribute('aria-pressed', 'true')
    expect(consent()).toBeChecked()

    await send()
    expect(await screen.findByRole('heading', { level: 2, name: THANKS })).toBeVisible()
    expect(sendReview).toHaveBeenCalledTimes(2)
    expect(sent()[1]).toEqual(sent()[0])
  })
})
