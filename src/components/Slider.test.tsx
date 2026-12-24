// T11.7 The slider, which only the reviews use now: its row scrolls sideways, so a keyboard has to reach it (axe
// "scrollable-region-focusable"). Plan: the scrolling row has `tabIndex` 0, the role `group` and the slider's label.
// How far the arrows move needs a real layout: e2e.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { Slider } from './Slider'

function renderSlider() {
  render(
    <Slider label="Reviews">
      <p>First</p>
      <p>Second</p>
    </Slider>,
  )
  return screen.getByRole('group', { name: 'Reviews' })
}

describe('Slider (T11.7)', () => {
  it('names the row that scrolls, and that row holds the cards alone', () => {
    const row = renderSlider()
    expect(within(row).getByText('First')).toBeVisible()
    expect(within(row).getByText('Second')).toBeVisible()
    expect(within(row).queryByRole('button')).toBeNull()
  })

  it('lets the keyboard reach the row', async () => {
    const row = renderSlider()
    expect(row).toHaveAttribute('tabindex', '0')
    await userEvent.setup().tab()
    expect(row).toHaveFocus()
  })
})
