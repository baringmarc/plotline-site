// T11.2 The two-step form (TASKS.md Milestone 11), shown twice on the page and one form in both places: what's typed, the
// step and the sent state are shared. Step 1 asks for the venue, step 2 for the owner, then it posts the fields of
// court-booking-system docs/PLATFORM.md §4. The rules and messages are src/lib/siteForms.ts's.
// The component's own Turnstile runs here; only Cloudflare's script is a stand-in (`fakeCloudflare`).
// Fields are filled with one change each, not key by key: typing whole forms made two cases slow under load (T1.19).
// Contrast, widths and axe need a browser: e2e/landing.spec.ts.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { contact, messageLink, site } from '../../config/site'
import type { ContactPayload } from '../../lib/siteForms'
import type { TurnstileApi } from '../../lib/turnstile'
import type { FormPlace } from '../landing/draft'
import { VenueDraftProvider } from '../landing/VenueDraftProvider'
import { VenueForm } from './VenueForm'

const sendContact = vi.fn<(p: ContactPayload) => Promise<{ ok: true }>>()
vi.mock('./api', () => ({ sendContact: (p: ContactPayload) => sendContact(p) }))

// ---------- Cloudflare's stand-in ----------

type Options = Parameters<TurnstileApi['render']>[1]

/** `window.turnstile` with a button for a check. Each pass hands over a new token: token-1, token-2, … */
function fakeCloudflare() {
  const live = new Map<string, HTMLElement>()
  const seen = { widgets: 0, tokens: 0, mostAtOnce: 0, options: [] as Options[] }
  window.turnstile = {
    render: (el, options) => {
      const id = `w${++seen.widgets}`
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = 'Pass the check'
      button.addEventListener('click', () => options.callback(`token-${++seen.tokens}`))
      el.append(button)
      live.set(id, button)
      seen.options.push(options)
      seen.mostAtOnce = Math.max(seen.mostAtOnce, live.size)
      return id
    },
    reset: () => {},
    remove: (id) => {
      live.get(id)?.remove()
      live.delete(id)
    },
  }
  return { live, seen }
}

const cloudflareScript = () =>
  document.head.querySelector<HTMLScriptElement>('script[src^="https://challenges.cloudflare.com/"]')

// ---------- the form, in its two places ----------

const PLACES: FormPlace[] = ['hero', 'close']

function renderForms(siteKey = 'site-key') {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <VenueDraftProvider>
          {PLACES.map((place) => (
            <div key={place} data-testid={place}>
              <VenueForm place={place} siteKey={siteKey} />
            </div>
          ))}
        </VenueDraftProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup({ delay: null })
}
type User = ReturnType<typeof renderForms>

const part = (place: FormPlace) => screen.getByTestId(place)

const LABEL = {
  venueName: contact.fields.venueName,
  location: contact.fields.location,
  courts: contact.fields.courts,
  firstName: contact.fields.firstName,
  lastName: contact.fields.lastName,
  phone: contact.fields.phone,
  email: contact.fields.email,
  // its label goes on with "(optional)"
  facebook: new RegExp(`^${contact.fields.facebook}`),
}
type Key = keyof typeof LABEL

const VENUE = { venueName: 'Sample Pickle Park', location: 'Pasig', courts: '3' }
const OWNER = { firstName: 'Ana', lastName: 'Reyes', phone: '09171234567', email: 'ana@example.com' }

const field = (place: FormPlace, key: Key) => within(part(place)).getByLabelText<HTMLInputElement>(LABEL[key])
const consent = (place: FormPlace) => within(part(place)).getByRole('checkbox')
const button = (place: FormPlace, name: string) => within(part(place)).getByRole('button', { name })
const check = (place: FormPlace) => within(part(place)).queryByRole('button', { name: 'Pass the check' })
const thanks = (place: FormPlace) => within(part(place)).queryByText(contact.thanksTitle)

/** Goes to a field and fills it in one change. */
function fill(place: FormPlace, values: Partial<Record<Key, string>>) {
  for (const [key, value] of Object.entries(values) as [Key, string][]) {
    const el = field(place, key)
    act(() => el.focus())
    fireEvent.input(el, { target: { value } })
  }
}

/** Step 1 filled in and continued, in one place. */
async function toStepTwo(user: User, place: FormPlace = 'hero') {
  fill(place, VENUE)
  await user.click(button(place, contact.continue))
}

/** Both steps filled in and the consent given, in one place; the check and Send are left. */
async function toSend(user: User, place: FormPlace = 'hero') {
  await toStepTwo(user, place)
  fill(place, OWNER)
  await user.click(consent(place))
}

async function pass(user: User, place: FormPlace = 'hero') {
  await user.click(await within(part(place)).findByRole('button', { name: 'Pass the check' }))
}

/** The labels of the fields a person is asked for, in order. */
const asked = (place: FormPlace) =>
  [...part(place).querySelectorAll<HTMLInputElement>('input, textarea, select')]
    .filter((el) => !el.closest('[aria-hidden="true"], [hidden]'))
    .map((el) => (el.labels?.[0]?.textContent ?? '').replace(/\s+/g, ' ').trim())

const ASKED = {
  1: ['Your venue’s name', 'City or town', 'Courts'],
  2: [
    'First name',
    'Last name',
    'Mobile number',
    'Email',
    'Facebook page (optional)',
    `${contact.consentBefore} ${contact.consentLink}.`,
  ],
}

function expectStep(place: FormPlace, step: 1 | 2) {
  expect(asked(place), `${place}, step ${step}`).toEqual(ASKED[step])
  const title = { 1: contact.stepOneTitle, 2: contact.stepTwoTitle }
  expect(within(part(place)).getByText(title[step])).toBeVisible()
  expect(within(part(place)).getByText(contact.stepNote(step))).toBeVisible()
}

beforeEach(() => {
  sendContact.mockReset()
  sendContact.mockResolvedValue({ ok: true })
})
afterEach(() => {
  delete window.turnstile
  cloudflareScript()?.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe.each(PLACES)('VenueForm, from the first field to the thank-you, in one place: %s (T11.2)', (place) => {
  beforeEach(() => {
    fakeCloudflare()
  })

  it('step 1, "Put your name on it": the venue’s name, city or town and courts, Continue, or message us', () => {
    renderForms()
    expectStep(place, 1)
    const form = within(part(place))
    expect(button(place, contact.continue)).toBeEnabled()
    expect(form.getByRole('link', { name: contact.messageInstead })).toHaveAttribute('href', messageLink)
    expect(form.getByText(contact.note)).toBeVisible()
    expect(form.queryByRole('button', { name: contact.submit })).toBeNull()
    expect(form.queryByRole('button', { name: contact.back })).toBeNull()
    expect(form.queryByRole('alert')).toBeNull()
  })

  it('step 2, "Where do we reach you?": the owner’s details, the consent with the privacy notice, Send and Back', async () => {
    const user = renderForms()
    await toStepTwo(user, place)
    expectStep(place, 2)
    const form = within(part(place))
    expect(consent(place)).not.toBeChecked()
    expect(form.getByRole('link', { name: contact.consentLink })).toHaveAttribute('href', '/privacy')
    expect(button(place, contact.submit)).toBeEnabled()
    expect(button(place, contact.back)).toBeEnabled()
    expect(form.queryByRole('button', { name: contact.continue })).toBeNull()
    expect(form.queryByText(contact.note)).toBeNull()
    expect(form.queryByRole('alert')).toBeNull()
  })

  it('sends exactly the PLATFORM.md §4 fields, with an empty message, and only on Send', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch')
    const user = renderForms()
    await toStepTwo(user, place)
    await user.click(button(place, contact.back))
    await user.click(button(place, contact.continue))
    fill(place, { ...OWNER, facebook: 'facebook.com/samplepicklepark' })
    await user.click(consent(place))
    await pass(user, place)
    expect(sendContact).not.toHaveBeenCalled()
    expect(fetched).not.toHaveBeenCalled()

    await user.click(button(place, contact.submit))
    await waitFor(() => expect(thanks(place)).toBeVisible())
    expect(sendContact).toHaveBeenCalledTimes(1)
    expect(sendContact.mock.calls[0][0]).toEqual({
      firstName: 'Ana',
      lastName: 'Reyes',
      email: 'ana@example.com',
      phone: '09171234567',
      venueName: 'Sample Pickle Park',
      location: 'Pasig',
      courts: 3,
      facebook: 'facebook.com/samplepicklepark',
      message: '',
      consent: true,
      website: '',
      started: expect.any(Number),
      turnstileToken: 'token-1',
    })
  })
})

describe('VenueForm, both steps (T11.2)', () => {
  beforeEach(() => {
    fakeCloudflare()
  })

  it('has a placeholder where it helps, and the right keyboard and autofill for each field', async () => {
    const user = renderForms()
    expect(field('hero', 'venueName')).toHaveAttribute('placeholder', contact.fields.venueNamePlaceholder)
    expect(field('hero', 'venueName')).toHaveAttribute('autocomplete', 'organization')
    expect(field('hero', 'location')).toHaveAttribute('placeholder', contact.fields.locationPlaceholder)
    expect(field('hero', 'courts')).toHaveAttribute('placeholder', contact.fields.courtsPlaceholder)
    expect(field('hero', 'courts')).toHaveAttribute('inputmode', 'numeric')
    await toStepTwo(user)
    expect(field('hero', 'firstName')).toHaveAttribute('autocomplete', 'given-name')
    expect(field('hero', 'lastName')).toHaveAttribute('autocomplete', 'family-name')
    expect(field('hero', 'phone')).toHaveAttribute('type', 'tel')
    expect(field('hero', 'phone')).toHaveAttribute('placeholder', contact.fields.phonePlaceholder)
    expect(field('hero', 'email')).toHaveAttribute('type', 'email')
    expect(field('hero', 'facebook')).toHaveAttribute('placeholder', contact.fields.facebookPlaceholder)
  })

  it('has no trial, password or sign-up wording, and no message box', async () => {
    const user = renderForms()
    const unwanted = /trial|password|sign[ -]?up|anything we should know/i
    expect(document.body.textContent).not.toMatch(unwanted)
    await toStepTwo(user)
    expect(document.body.textContent).not.toMatch(unwanted)
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('uses no id twice, though the form is on the page twice', async () => {
    const user = renderForms()
    const ids = () => [...document.querySelectorAll('[id]')].map((el) => el.id)
    expect(ids()).toEqual([...new Set(ids())])
    await toStepTwo(user)
    expect(ids()).toEqual([...new Set(ids())])
  })
})

describe('VenueForm, step 1’s checks (T11.2)', () => {
  beforeEach(() => {
    fakeCloudflare()
  })

  const NAME = 'Please enter your venue name.'
  const CITY = 'Please enter your city or town.'
  const COURTS = 'Please choose how many courts you have.'

  it('asks for the venue’s name first when nothing is filled in, and not yet for the owner’s', async () => {
    const user = renderForms()
    await user.click(button('hero', contact.continue))
    expect(within(part('hero')).getByRole('alert')).toHaveTextContent(NAME)
    expectStep('hero', 1)
    expect(sendContact).not.toHaveBeenCalled()
  })

  it.each([
    ['no venue name', { venueName: '' }, NAME],
    ['a venue name of spaces', { venueName: '   ' }, NAME],
    ['a venue name of 1 character', { venueName: 'P' }, NAME],
    ['a venue name of 81 characters', { venueName: 'P'.repeat(81) }, NAME],
    ['no city', { location: '' }, CITY],
    ['a city of 1 character', { location: 'P' }, CITY],
    ['a city of 121 characters', { location: 'P'.repeat(121) }, CITY],
    ['no courts', { courts: '' }, COURTS],
    ['0 courts', { courts: '0' }, COURTS],
    ['51 courts', { courts: '51' }, COURTS],
    ['2.5 courts', { courts: '2.5' }, COURTS],
    ['-1 courts', { courts: '-1' }, COURTS],
  ])('Continue stays on step 1 with the rule’s message: %s', async (_, wrong, message) => {
    const user = renderForms()
    fill('hero', { ...VENUE, ...wrong })
    await user.click(button('hero', contact.continue))
    expect(within(part('hero')).getByRole('alert')).toHaveTextContent(message)
    expectStep('hero', 1)

    // Put right, it goes on, and the message goes.
    fill('hero', VENUE)
    await user.click(button('hero', contact.continue))
    expectStep('hero', 2)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(sendContact).not.toHaveBeenCalled()
  })

  it.each([
    ['a venue name of 2 characters', { venueName: 'PJ' }],
    ['a venue name of 80 characters with no space', { venueName: 'P'.repeat(80) }],
    ['a city of 2 characters', { location: 'Iz' }],
    ['a city of 120 characters', { location: 'P'.repeat(120) }],
    ['1 court', { courts: '1' }],
    ['50 courts', { courts: '50' }],
  ])('Continue goes on at the limits: %s', async (_, edge) => {
    const user = renderForms()
    fill('hero', { ...VENUE, ...edge })
    await user.click(button('hero', contact.continue))
    expectStep('hero', 2)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each(['venueName', 'location', 'courts'] as const)('Enter in step 1 continues, and sends nothing: from %s', async (key) => {
    const user = renderForms()
    fill('hero', VENUE)
    await user.click(field('hero', key))
    await user.keyboard('{Enter}')
    expectStep('hero', 2)
    expect(sendContact).not.toHaveBeenCalled()
  })
})

describe('VenueForm, step 2’s checks (T11.2)', () => {
  beforeEach(() => {
    fakeCloudflare()
  })

  it.each([
    ['no first name', { firstName: '' }, 'Please enter your first and last name.'],
    ['no last name', { lastName: '' }, 'Please enter your first and last name.'],
    ['a first name of 61 characters', { firstName: 'A'.repeat(61) }, 'Your name is too long.'],
    ['no mobile number', { phone: '' }, 'Please enter a mobile number like 0917 123 4567.'],
    ['a landline', { phone: '(032) 234 5678' }, 'Please enter a mobile number like 0917 123 4567.'],
    ['no email', { email: '' }, 'Please enter a valid email address.'],
    ['an email without a domain', { email: 'ana@example' }, 'Please enter a valid email address.'],
    ['a Facebook link of 201 characters', { facebook: 'f'.repeat(201) }, 'The Facebook link is too long.'],
  ])('Send stops with the rule’s message, and keeps the rest: %s', async (_, wrong, message) => {
    const user = renderForms()
    await toSend(user)
    await pass(user)
    fill('hero', wrong)
    await user.click(button('hero', contact.submit))
    expect(within(part('hero')).getByRole('alert')).toHaveTextContent(message)
    expectStep('hero', 2)
    for (const [key, value] of Object.entries({ ...OWNER, ...wrong })) expect(field('hero', key as Key)).toHaveValue(value)
    expect(consent('hero')).toBeChecked()
    expect(sendContact).not.toHaveBeenCalled()
  })

  it('Send stops without the consent', async () => {
    const user = renderForms()
    await toStepTwo(user)
    fill('hero', OWNER)
    await pass(user)
    await user.click(button('hero', contact.submit))
    expect(within(part('hero')).getByRole('alert')).toHaveTextContent('Please agree to be contacted so we can reply.')
    expect(sendContact).not.toHaveBeenCalled()
  })

  it('Send stops until the human check is passed', async () => {
    const user = renderForms()
    await toSend(user)
    await waitFor(() => expect(check('hero')).toBeVisible())
    await user.click(button('hero', contact.submit))
    expect(within(part('hero')).getByRole('alert')).toHaveTextContent(contact.turnstileNeeded)
    expect(sendContact).not.toHaveBeenCalled()

    await pass(user)
    await user.click(button('hero', contact.submit))
    await waitFor(() => expect(sendContact).toHaveBeenCalledTimes(1))
  })

  it('takes a number with spaces and names of 60 characters, and needs no Facebook page', async () => {
    const user = renderForms()
    await toSend(user)
    fill('hero', { firstName: 'A'.repeat(60), lastName: 'R'.repeat(60), phone: '0917 123 4567' })
    await pass(user)
    await user.click(button('hero', contact.submit))
    await waitFor(() => expect(thanks('hero')).toBeVisible())
    expect(sendContact.mock.calls[0][0]).toMatchObject({ firstName: 'A'.repeat(60), lastName: 'R'.repeat(60), facebook: '' })
  })
})

describe('VenueForm, Back (T11.2)', () => {
  beforeEach(() => {
    fakeCloudflare()
  })

  it('keeps what was typed, in both steps, and sends nothing', async () => {
    const user = renderForms()
    await toSend(user)
    fill('hero', { facebook: 'facebook.com/samplepicklepark' })
    await user.click(button('hero', contact.back))
    expectStep('hero', 1)
    for (const [key, value] of Object.entries(VENUE)) expect(String(field('hero', key as Key).value), key).toBe(value)

    fill('hero', { venueName: 'Sample Paddle Club' })
    await user.click(button('hero', contact.continue))
    expectStep('hero', 2)
    for (const [key, value] of Object.entries(OWNER)) expect(field('hero', key as Key), key).toHaveValue(value)
    expect(field('hero', 'facebook')).toHaveValue('facebook.com/samplepicklepark')
    expect(consent('hero')).toBeChecked()
    expect(sendContact).not.toHaveBeenCalled()

    await pass(user)
    await user.click(button('hero', contact.submit))
    await waitFor(() => expect(sendContact).toHaveBeenCalledTimes(1))
    expect(sendContact.mock.calls[0][0]).toMatchObject({ venueName: 'Sample Paddle Club', location: 'Pasig', firstName: 'Ana' })
  })

  it('leaves no step 2 message behind on step 1', async () => {
    const user = renderForms()
    await toStepTwo(user)
    await user.click(button('hero', contact.submit))
    expect(within(part('hero')).getByRole('alert')).toBeVisible()
    await user.click(button('hero', contact.back))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('VenueForm, where the focus goes (T11.2)', () => {
  beforeEach(() => {
    fakeCloudflare()
  })

  it.each(PLACES)('to step 2’s first field, back to the venue’s name, and to the thank-you, in the form in use: %s', async (place) => {
    const user = renderForms()
    await toStepTwo(user, place)
    await waitFor(() => expect(field(place, 'firstName')).toHaveFocus())
    await user.click(button(place, contact.back))
    await waitFor(() => expect(field(place, 'venueName')).toHaveFocus())

    await user.click(button(place, contact.continue))
    fill(place, OWNER)
    await user.click(consent(place))
    await pass(user, place)
    await user.click(button(place, contact.submit))
    await waitFor(() => expect(thanks(place)).toBeVisible())
    await waitFor(() => {
      expect(part(place)).toContainElement(document.activeElement as HTMLElement)
      expect(document.activeElement).toContainElement(thanks(place))
    })
  })

  it('doesn’t move on its own when the page opens', () => {
    renderForms()
    expect(document.body).toHaveFocus()
  })
})

describe('VenueForm, one form in two places (T11.2)', () => {
  it('shows what is typed in one in the other, key by key', async () => {
    fakeCloudflare()
    const user = renderForms()
    await user.type(field('hero', 'venueName'), 'PJ')
    expect(field('close', 'venueName')).toHaveValue('PJ')
    await user.type(field('close', 'venueName'), ' Courts')
    expect(field('hero', 'venueName')).toHaveValue('PJ Courts')
  })

  it.each([
    ['hero', 'close'],
    ['close', 'hero'],
  ] as const)('is started in one and sent from the other: %s, then %s', async (first, second) => {
    fakeCloudflare()
    const user = renderForms()
    await toStepTwo(user, first)
    expectStep(first, 2)
    expectStep(second, 2)
    fill(first, { firstName: 'Ana' })
    fill(second, { lastName: 'Reyes', phone: '09171234567', email: 'ana@example.com' })
    expect(field(first, 'email')).toHaveValue('ana@example.com')
    await user.click(consent(second))
    expect(consent(first)).toBeChecked()
    await pass(user, second)
    await user.click(button(second, contact.submit))

    await waitFor(() => expect(thanks(second)).toBeVisible())
    expect(sendContact).toHaveBeenCalledTimes(1)
    expect(sendContact.mock.calls[0][0]).toMatchObject({
      ...VENUE,
      courts: 3,
      ...OWNER,
      consent: true,
      turnstileToken: 'token-1',
    })
  })

  it('goes back in both', async () => {
    fakeCloudflare()
    const user = renderForms()
    await toStepTwo(user, 'hero')
    await user.click(button('close', contact.back))
    expectStep('close', 1)
    expectStep('hero', 1)
    await waitFor(() => expect(field('close', 'venueName')).toHaveFocus())
  })

  it.each(PLACES)('says thank you in both, with nothing left to fill in or send: sent from %s', async (place) => {
    const { live } = fakeCloudflare()
    const user = renderForms()
    await toSend(user, place)
    await pass(user, place)
    await user.click(button(place, contact.submit))
    for (const p of PLACES) {
      await waitFor(() => expect(thanks(p)).toBeVisible())
      expect(within(part(p)).getByText(contact.thanksBody)).toBeVisible()
      expect(asked(p)).toEqual([])
      for (const name of [contact.submit, contact.sending, contact.continue, contact.back]) {
        expect(within(part(p)).queryByRole('button', { name })).toBeNull()
      }
    }
    expect(live.size).toBe(0)
  })

  it('sends once: while one is sending, neither sends again', async () => {
    sendContact.mockReturnValue(new Promise(() => {}))
    const user = renderForms('')
    await toSend(user, 'hero')
    await user.click(button('hero', contact.submit))
    await waitFor(() => expect(button('hero', contact.sending)).toBeDisabled())
    await user.click(button('hero', contact.sending))
    const other = within(part('close')).queryByRole('button', { name: /^send/i })
    if (other) await user.click(other)
    expect(sendContact).toHaveBeenCalledTimes(1)
  })
})

describe('VenueForm, the human check (T11.2)', () => {
  it('waits for step 2, then shows one check at a time, in the form in use, light like its card', async () => {
    const { live, seen } = fakeCloudflare()
    const user = renderForms()
    fill('hero', VENUE)
    fill('close', { location: 'Pasig' })
    expect(live.size).toBe(0)

    await user.click(button('hero', contact.continue))
    await waitFor(() => expect(check('hero')).toBeVisible())
    expect(check('close')).toBeNull()

    act(() => field('close', 'email').focus())
    await waitFor(() => expect(check('close')).toBeVisible())
    expect(check('hero')).toBeNull()

    act(() => field('hero', 'email').focus())
    await waitFor(() => expect(check('hero')).toBeVisible())
    expect(check('close')).toBeNull()

    await user.click(button('hero', contact.back))
    await waitFor(() => expect(live.size).toBe(0))
    expect(seen.mostAtOnce).toBe(1)
    for (const o of seen.options) expect(o).toMatchObject({ sitekey: 'site-key', theme: 'light' })
  })

  it('sends the token of the check in the form it is sent from', async () => {
    fakeCloudflare()
    const user = renderForms()
    await toSend(user, 'hero')
    await pass(user, 'hero')
    act(() => field('close', 'email').focus())
    await pass(user, 'close')
    await user.click(button('close', contact.submit))
    await waitFor(() => expect(sendContact).toHaveBeenCalledTimes(1))
    expect(sendContact.mock.calls[0][0].turnstileToken).toBe('token-2')
  })

  it.each([
    ['a validation error (400)', 'Please enter a valid email address.'],
    ['a failed human check (403)', 'We could not check that you are human. Please try again.'],
    ['the form being off (503)', 'The contact form is unavailable right now. Please message us instead.'],
    ['a server error (500)', 'We could not send your message. Please try again.'],
    ['no connection', 'Network problem. Please check your connection and try again.'],
  ])('shows the reply for %s, asks for a fresh token and lets the owner try again', async (_, message) => {
    fakeCloudflare()
    sendContact.mockRejectedValueOnce(new Error(message))
    const user = renderForms()
    await toSend(user)
    await pass(user)
    await user.click(button('hero', contact.submit))
    expect(await within(part('hero')).findByRole('alert')).toHaveTextContent(message)
    expectStep('hero', 2)
    for (const [key, value] of Object.entries(OWNER)) expect(field('hero', key as Key), key).toHaveValue(value)
    expect(button('hero', contact.submit)).toBeEnabled()

    // The used token is no good any more: nothing goes out until the check is passed again.
    await user.click(button('hero', contact.submit))
    expect(within(part('hero')).getByRole('alert')).toHaveTextContent(contact.turnstileNeeded)
    expect(sendContact).toHaveBeenCalledTimes(1)

    await pass(user)
    await user.click(button('hero', contact.submit))
    await waitFor(() => expect(thanks('hero')).toBeVisible())
    expect(sendContact.mock.calls.map(([p]) => p.turnstileToken)).toEqual(['token-1', 'token-2'])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('after a failed send in one place, can be sent from the other', async () => {
    fakeCloudflare()
    sendContact.mockRejectedValueOnce(new Error('We could not send your message. Please try again.'))
    const user = renderForms()
    await toSend(user, 'hero')
    await pass(user, 'hero')
    await user.click(button('hero', contact.submit))
    await within(part('hero')).findByRole('alert')

    act(() => field('close', 'email').focus())
    await pass(user, 'close')
    await user.click(button('close', contact.submit))
    for (const p of PLACES) await waitFor(() => expect(thanks(p)).toBeVisible())
    expect(sendContact.mock.calls.map(([p]) => p.turnstileToken)).toEqual(['token-1', 'token-2'])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says so when the check can’t load, with a way to reach us, and sends nothing', async () => {
    const user = renderForms()
    await toSend(user)
    const script = await waitFor(() => {
      const el = cloudflareScript()
      if (!el) throw new Error('Cloudflare’s script was not asked for')
      return el
    })
    fireEvent.error(script)
    const alert = await within(part('hero')).findByRole('alert')
    expect(alert).toHaveTextContent(contact.turnstileFailed)
    expect(within(part('hero')).getByRole('link', { name: contact.messageUs })).toHaveAttribute('href', messageLink)

    await user.click(button('hero', contact.submit))
    expect(within(part('hero')).getAllByRole('alert')).toHaveLength(1)
    expect(within(part('hero')).getByRole('alert')).toHaveTextContent(contact.turnstileFailed)
    expect(sendContact).not.toHaveBeenCalled()
  })

  // No stand-in in these two: Cloudflare's script would be added to the page, as in the test above.
  it('asks Cloudflare for nothing while the owner is on step 1', () => {
    renderForms()
    fill('hero', VENUE)
    fill('close', VENUE)
    expect(cloudflareScript()).toBeNull()
  })

  it('with no site key: no check, no script, and it sends without a token', async () => {
    const user = renderForms('')
    await toSend(user)
    await user.click(button('hero', contact.submit))
    await waitFor(() => expect(thanks('hero')).toBeVisible())
    expect(cloudflareScript()).toBeNull()
    expect(sendContact.mock.calls[0][0]).not.toHaveProperty('turnstileToken')
  })
})

describe('VenueForm, against bots (T11.2)', () => {
  const honeypot = () => within(part('hero')).getByLabelText<HTMLInputElement>('Website')

  it('keeps the honeypot out of people’s way: no tab stop, no autofill, hidden from screen readers', async () => {
    const user = renderForms('')
    await toStepTwo(user)
    expect(honeypot()).toHaveAttribute('tabindex', '-1')
    expect(honeypot()).toHaveAttribute('autocomplete', 'off')
    expect(within(part('hero')).queryByRole('textbox', { name: 'Website' })).toBeNull()
    expect(honeypot()).toHaveValue('')
  })

  it('sends what a bot put in the honeypot, so site-contact can drop it', async () => {
    const user = renderForms('')
    await toSend(user)
    fireEvent.input(honeypot(), { target: { value: 'https://spam.test' } })
    await user.click(button('hero', contact.submit))
    await waitFor(() => expect(sendContact).toHaveBeenCalledTimes(1))
    expect(sendContact.mock.calls[0][0].website).toBe('https://spam.test')
  })

  it.each([
    ['hero', 'close'],
    ['close', 'hero'],
  ] as const)('sends the time of the first touch, in either form: %s first, sent from %s', async (first, second) => {
    const opened = Date.UTC(2026, 11, 24, 2, 0, 0)
    vi.useFakeTimers({ toFake: ['Date'], now: opened })
    const user = renderForms('')
    const touched = opened + 90_000
    vi.setSystemTime(touched)
    act(() => field(first, 'venueName').focus())
    vi.setSystemTime(touched + 20_000)
    await toStepTwo(user, first)
    vi.setSystemTime(touched + 60_000)
    fill(second, OWNER)
    await user.click(consent(second))
    vi.setSystemTime(touched + 120_000)
    await user.click(button(second, contact.submit))
    await waitFor(() => expect(sendContact).toHaveBeenCalledTimes(1))
    expect(sendContact.mock.calls[0][0].started).toBe(touched)
  })
})

describe('VenueForm, the book-a-call link after sending (T11.2)', () => {
  const before = site.bookCallUrl
  afterEach(() => {
    site.bookCallUrl = before
  })

  async function send() {
    const user = renderForms('')
    await toSend(user)
    await user.click(button('hero', contact.submit))
    for (const p of PLACES) await waitFor(() => expect(thanks(p)).toBeVisible())
  }

  it('is in both thank-yous when it’s set', async () => {
    site.bookCallUrl = 'https://calendar.test/plotline'
    await send()
    for (const p of PLACES) {
      expect(within(part(p)).getByRole('link', { name: new RegExp(contact.bookCall) })).toHaveAttribute(
        'href',
        'https://calendar.test/plotline',
      )
    }
  })

  it('is left out when it isn’t', async () => {
    site.bookCallUrl = ''
    await send()
    for (const p of PLACES) expect(within(part(p)).queryByRole('link', { name: new RegExp(contact.bookCall) })).toBeNull()
  })
})
