// T11.2, found in the browser: pressing Continue took the focus off its field, so the bar came back under the finger and
// the tap landed on it. The bar waits a moment before it comes back.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HomeBar } from './HomeBar'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const bar = () => document.querySelector<HTMLElement>('.hp-bar')!

it('stays out of the way while a button of the form is pressed, then comes back', () => {
  render(
    <>
      <input aria-label="Courts" />
      <button type="button">Continue</button>
      <HomeBar />
    </>,
  )
  act(() => screen.getByLabelText('Courts').focus())
  expect(bar().hidden).toBe(true)
  act(() => screen.getByRole('button', { name: 'Continue' }).focus())
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  expect(bar().hidden).toBe(true)
  act(() => vi.advanceTimersByTime(1000))
  expect(bar().hidden).toBe(false)
})

it('comes back when the field goes away with the focus, as after sending with the Enter key', () => {
  const page = (sent: boolean) => (
    <>
      {sent ? <h3 tabIndex={-1}>Thanks</h3> : <input aria-label="Courts" />}
      <HomeBar />
    </>
  )
  const { rerender } = render(page(false))
  act(() => screen.getByLabelText('Courts').focus())
  // Firefox and Safari don't fire focusout for a field that is removed.
  const quiet = (e: Event) => e.stopImmediatePropagation()
  window.addEventListener('focusout', quiet, true)
  rerender(page(true))
  window.removeEventListener('focusout', quiet, true)
  act(() => screen.getByRole('heading', { name: 'Thanks' }).focus())
  act(() => vi.advanceTimersByTime(1000))
  expect(bar().hidden).toBe(false)
})

it('stays away when the press leads to another field', () => {
  render(
    <>
      <input aria-label="Courts" />
      <input aria-label="First name" />
      <HomeBar />
    </>,
  )
  act(() => screen.getByLabelText('Courts').focus())
  act(() => screen.getByLabelText('Courts').blur())
  act(() => screen.getByLabelText('First name').focus())
  act(() => vi.advanceTimersByTime(1000))
  expect(bar().hidden).toBe(true)
})
