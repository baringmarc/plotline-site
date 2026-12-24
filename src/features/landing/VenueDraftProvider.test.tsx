// T11.2, from the review: each token works once, so it goes with the check that gave it.
import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useVenueDraft } from './draft'
import { VenueDraftProvider } from './VenueDraftProvider'

function filled() {
  const { result } = renderHook(() => useVenueDraft(), { wrapper: VenueDraftProvider })
  const typed = {
    venueName: 'Smash Point', location: 'Cebu', courts: '4',
    firstName: 'Ana', lastName: 'Reyes', email: 'ana@example.com', phone: '0917 123 4567', consent: true,
  }
  act(() => {
    for (const [key, value] of Object.entries(typed)) result.current.set(key as keyof typeof typed, value as never)
  })
  act(() => result.current.next())
  act(() => result.current.setToken('used'))
  return result
}

it('drops the token on the way back to step 1, where its check goes away', () => {
  const draft = filled()
  act(() => draft.current.setCheckFailed(true))
  act(() => draft.current.back())
  expect(draft.current.token).toBe('')
  expect(draft.current.checkFailed).toBe(false)
})

it('drops the token after a failed send, also when step 2 was left while it was on its way', async () => {
  const draft = filled()
  let fail: (reason: Error) => void = () => {}
  const post = vi.fn(() => new Promise<void>((_, reject) => { fail = reject }))
  act(() => draft.current.send('key', post))
  expect(post).toHaveBeenCalledOnce()
  act(() => draft.current.back())
  act(() => draft.current.next())
  act(() => draft.current.setToken('late'))
  await act(async () => fail(new Error('No')))
  await waitFor(() => expect(draft.current.sending).toBe(false))
  expect(draft.current.token).toBe('')
  expect(draft.current.error).toBe('No')
})
