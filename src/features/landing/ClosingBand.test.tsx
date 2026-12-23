// T11.2 The closing terracotta band (TASKS.md Milestone 11): its line takes the venue's name once one is typed, a link to
// Messenger, and the same form as the hero's. Plan name: `ClosingBand` from ./ClosingBand (section id `final`).
// What the form does: src/features/contact/VenueForm.test.tsx; typed in the hero, shown here: LandingPage.test.tsx.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { closing, contact, messageLink } from '../../config/site'
import { ClosingBand } from './ClosingBand'
import { VenueDraftProvider } from './VenueDraftProvider'

vi.mock('../contact/api', () => ({ sendContact: vi.fn() }))
vi.mock('../../components/Turnstile', () => ({ Turnstile: () => null }))

function renderBand() {
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <VenueDraftProvider>
          <ClosingBand />
        </VenueDraftProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  const section = container.querySelector<HTMLElement>('section#final')
  if (!section) throw new Error('no section#final')
  return section
}

const typeName = (value: string) =>
  fireEvent.input(screen.getByLabelText(contact.fields.venueName), { target: { value } })
const title = () => screen.getByRole('heading', { level: 2 })

describe('ClosingBand (T11.2)', () => {
  it('with no name typed: "Ready to stop answering “available pa po?”"', () => {
    const section = renderBand()
    expect(title()).toHaveTextContent(/^Ready to stop answering “available pa po\?”$/)
    expect(within(section).getByText(closing.body)).toBeVisible()
    expect(within(section).queryByText(closing.bodyNamed)).toBeNull()
  })

  it('with a name: "Put <name> online", and that step 1 is started', () => {
    const section = renderBand()
    typeName('Sample Pickle Park')
    expect(title()).toHaveTextContent(/^Put Sample Pickle Park online$/)
    expect(within(section).getByText(closing.bodyNamed)).toBeVisible()
    expect(within(section).queryByText(closing.body)).toBeNull()

    typeName('')
    expect(title()).toHaveTextContent(closing.title)
  })

  it('takes a name of spaces for no name, and drops the spaces around one', () => {
    renderBand()
    typeName('   ')
    expect(title()).toHaveTextContent(closing.title)
    typeName('  Sample Pickle Park ')
    expect(title().textContent).toBe('Put Sample Pickle Park online')
  })

  it('writes an 80-character name with no spaces in full', () => {
    renderBand()
    typeName('P'.repeat(80))
    expect(title().textContent).toBe(`Put ${'P'.repeat(80)} online`)
  })

  it('has "Message us on Messenger", and the form on step 1', () => {
    const section = renderBand()
    expect(within(section).getByRole('link', { name: 'Message us on Messenger' })).toHaveAttribute('href', messageLink)
    expect(within(section).getByText(contact.stepOneTitle)).toBeVisible()
    expect(within(section).getByRole('button', { name: contact.continue })).toBeEnabled()
  })
})
