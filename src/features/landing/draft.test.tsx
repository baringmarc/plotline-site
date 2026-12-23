// T11.2 The draft both forms share, and the rest of the page reads (TASKS.md Milestone 11): what's typed, the step and
// the sent state. Plan names: `useVenueDraft` in ./draft, `VenueDraftProvider` in ./VenueDraftProvider.
// The forms themselves: src/features/contact/VenueForm.test.tsx.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { contact } from '../../config/site'
import { VenueForm } from '../contact/VenueForm'
import { useVenueDraft } from './draft'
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
