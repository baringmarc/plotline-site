// T11.1 The bar at the bottom of the screen on the landing page (TASKS.md Milestone 11): "Get your venue online" and
// "Message us", out of the way while a form field has focus (the phone's keyboard is up then). Plan name: `HomeBar`,
// class `hp-bar`. Only on `/`: src/routes/homeShell.t111.test.tsx. Up to 820 px: src/styles/home.t111.test.tsx.
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { contactAnchor, messageLink } from '../config/site'
import { HomeBar } from './HomeBar'

function renderBar() {
  render(
    <MemoryRouter>
      <form>
        <label>
          Venue name <input />
        </label>
        <label>
          Mobile number <input type="tel" />
        </label>
        <label>
          City
          <select>
            <option>Cebu City</option>
          </select>
        </label>
        <label>
          Message <textarea />
        </label>
      </form>
      <HomeBar />
    </MemoryRouter>,
  )
  return userEvent.setup()
}

const bar = () => document.querySelector<HTMLElement>('.hp-bar')
/** Out of the way: taken off the page, or hidden with the `hidden` attribute. */
const expectAway = () =>
  waitFor(() => {
    const el = bar()
    if (el) expect(el).not.toBeVisible()
    expect(screen.queryByRole('link', { name: 'Message us' })).toBeNull()
  })
const expectShown = () =>
  waitFor(() => {
    expect(bar()).not.toBeNull()
    expect(bar()).toBeVisible()
  })

describe('HomeBar (T11.1)', () => {
  it('has two links: "Get your venue online" to the contact form, then "Message us" to Messenger in a new tab', async () => {
    renderBar()
    await expectShown()
    const links = within(bar()!).getAllByRole('link')
    expect(links.map((a) => a.textContent?.trim())).toEqual(['Get your venue online', 'Message us'])
    expect(links[0]).toHaveAttribute('href', contactAnchor)
    expect(links[0]).toHaveAttribute('href', '#contact')
    expect(links[1]).toHaveAttribute('href', messageLink)
    expect(links[1]).toHaveAttribute('target', '_blank')
    expect(links[1]).toHaveAttribute('rel', expect.stringContaining('noreferrer'))
  })

  it.each(['Venue name', 'Mobile number', 'City', 'Message'])(
    'is out of the way while a form field has focus, and back once it hasn’t: %s',
    async (label) => {
      renderBar()
      await expectShown()
      const field = screen.getByLabelText(label)
      act(() => field.focus())
      expect(field).toHaveFocus()
      await expectAway()
      act(() => field.blur())
      await expectShown()
    },
  )

  it('stays out of the way going from one field to the next', async () => {
    const user = renderBar()
    await expectShown()
    await user.click(screen.getByLabelText('Venue name'))
    await expectAway()
    await user.tab()
    expect(screen.getByLabelText('Mobile number')).toHaveFocus()
    await expectAway()
  })

  it('stays when its own links have focus, so it works from the keyboard', async () => {
    renderBar()
    await expectShown()
    const link = within(bar()!).getByRole('link', { name: 'Get your venue online' })
    act(() => link.focus())
    await expectShown()
    expect(link).toHaveFocus()
  })
})
