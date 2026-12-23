// T11.2 The draft both forms share, and the rest of the page reads (TASKS.md Milestone 11): what's typed, the step and
// the sent state. Plan names: `useVenueDraft` in ./draft, `VenueDraftProvider` in ./VenueDraftProvider.
// T11.3 adds `venueSlug(name)` and `courtCount(typed)` to ./draft: the address and the number of courts the page shows.
// The forms themselves: src/features/contact/VenueForm.test.tsx.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { contact } from '../../config/site'
import { MAX_COURTS } from '../../lib/siteForms'
import { VenueForm } from '../contact/VenueForm'
import { courtCount, useVenueDraft, venueSlug } from './draft'
import { VenueDraftProvider } from './VenueDraftProvider'

vi.mock('../contact/api', () => ({ sendContact: () => Promise.resolve({ ok: true }) }))

const EMPTY = {
  venueName: '',
  location: '',
  courts: '',
  firstName: '',
  lastName: '',
  phone: '',
  email: '',
  facebook: '',
  message: '',
  consent: false,
  website: '',
}

describe('useVenueDraft (T11.2)', () => {
  it('starts empty, on step 1, not sent', () => {
    const { result } = renderHook(() => useVenueDraft(), { wrapper: VenueDraftProvider })
    expect(result.current.fields).toEqual(EMPTY)
    expect(result.current.step).toBe(1)
    expect(result.current.sent).toBe(false)
  })

  it('sets one field at a time and keeps the others, as typed', () => {
    const { result } = renderHook(() => useVenueDraft(), { wrapper: VenueDraftProvider })
    act(() => result.current.set('venueName', 'Sample Pickle Park '))
    act(() => result.current.set('courts', '12'))
    act(() => result.current.set('consent', true))
    expect(result.current.fields).toEqual({ ...EMPTY, venueName: 'Sample Pickle Park ', courts: '12', consent: true })
    expect(result.current.step).toBe(1)
  })

  it('tells the rest of the page what is typed, the step, and when it’s sent', async () => {
    function Page() {
      const { fields, step, sent } = useVenueDraft()
      return <output>{`${fields.venueName}, step ${step}, ${sent ? 'sent' : 'not sent'}`}</output>
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <VenueDraftProvider>
            <Page />
            <VenueForm place="hero" siteKey="" />
          </VenueDraftProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const user = userEvent.setup({ delay: null })
    const fill = (label: string, value: string) => fireEvent.input(screen.getByLabelText(label), { target: { value } })
    const page = document.querySelector('output')

    fill(contact.fields.venueName, 'Sample Pickle Park')
    expect(page).toHaveTextContent('Sample Pickle Park, step 1, not sent')
    fill(contact.fields.location, 'Pasig')
    fill(contact.fields.courts, '3')
    await user.click(screen.getByRole('button', { name: contact.continue }))
    expect(page).toHaveTextContent('Sample Pickle Park, step 2, not sent')

    fill(contact.fields.firstName, 'Ana')
    fill(contact.fields.lastName, 'Reyes')
    fill(contact.fields.phone, '09171234567')
    fill(contact.fields.email, 'ana@example.com')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: contact.submit }))
    await waitFor(() => expect(page?.textContent).toMatch(/, sent$/))
  })
})

// T11.3 What the four steps show of it (HowItWorks.test.tsx): the venue's address and its number of courts.
describe('venueSlug (T11.3)', () => {
  it.each([
    ['PRJ Pickle Court', 'prj-pickle-court'],
    ['Court 88', 'court-88'],
    ['  Smash Point ', 'smash-point'],
  ])('lower case, with a dash for each space: "%s"', (name, slug) => {
    expect(venueSlug(name)).toBe(slug)
  })

  it.each([
    ['Parañaque Café Olé', 'paranaque-cafe-ole'],
    ['ÑANDÚ', 'nandu'],
    ['Cafe\u0301 Court', 'cafe-court'],
  ])('drops the accents and keeps their letters: "%s"', (name, slug) => {
    expect(venueSlug(name)).toBe(slug)
  })

  it.each(['Leonard’s Pickleball', "Leonard's Pickleball"])('drops apostrophes, with no dash in their place: %s', (name) => {
    expect(venueSlug(name)).toBe('leonards-pickleball')
  })

  it.each([
    ['Smash & Dink -- Cebu', 'smash-dink-cebu'],
    ['(The) Court!', 'the-court'],
    ['A/B_C.D', 'a-b-c-d'],
  ])('makes one dash of a run of symbols, and none at the ends: "%s"', (name, slug) => {
    expect(venueSlug(name)).toBe(slug)
  })

  it.each(['', '   ', '!!!', '— & —', '★ 🏓', "'’"])('is "yourvenue" when nothing is left: "%s"', (name) => {
    expect(venueSlug(name)).toBe('yourvenue')
  })

  it('keeps the first 40 of 80 characters', () => {
    expect(venueSlug('P'.repeat(80))).toBe('p'.repeat(40))
    expect(venueSlug('p'.repeat(40))).toBe('p'.repeat(40))
    // Counted without the accents, however they were typed.
    expect(venueSlug('É'.repeat(80))).toBe('e'.repeat(40))
  })

  it('leaves no dash at the end where a long name is cut: a web address can’t end in one', () => {
    expect(venueSlug(`${'a'.repeat(39)} Pickleball`)).toBe('a'.repeat(39))
    const slug = venueSlug('Sentrong Pampalakasan at Pickleball ng Barangay San Antonio de Padua, Cagayan')
    expect(slug.length).toBeLessThanOrEqual(40)
    expect(slug).toMatch(/^sentrong-pampalakasan-at-pickleball[a-z-]*[a-z]$/)
  })
})

describe('courtCount (T11.3)', () => {
  it.each([
    ['1', 1],
    ['3', 3],
    [' 12 ', 12],
    ['50', 50],
  ])('is the number typed: "%s"', (typed, courts) => {
    expect(courtCount(typed)).toBe(courts)
  })

  it.each(['', '  ', '0', 'abc'])('is 0 while there is no number: "%s"', (typed) => {
    expect(courtCount(typed)).toBe(0)
  })

  it.each(['51', '999'])('is never over MAX_COURTS, the most the form takes: "%s"', (typed) => {
    expect(MAX_COURTS).toBe(50)
    expect(courtCount(typed)).toBe(MAX_COURTS)
  })

  it.each(['-3', '2.5', '4 courts', '1e3', 'Infinity'])('is always a whole number from 0 to MAX_COURTS: "%s"', (typed) => {
    const courts = courtCount(typed)
    expect(Number.isInteger(courts), String(courts)).toBe(true)
    expect(courts).toBeGreaterThanOrEqual(0)
    expect(courts).toBeLessThanOrEqual(MAX_COURTS)
  })
})
