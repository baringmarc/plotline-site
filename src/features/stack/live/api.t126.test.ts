// T12.6 Checking a co-host link's key before anything on the device is replaced (TASKS.md Milestone 12, "Plan approved";
// SPEC §6 row 2026-12-31; court-booking-system docs/PLATFORM.md §4 "Live stacks", publish_live_stack's checks in order):
// a publish of version 0, which the server refuses without storing anything. A good key gets as far as `stale_version`; a
// wrong one gets `forbidden`. Name from the approved plan: `checkLiveKey({ code, secret })` ->
// 'ok' | 'forbidden' | 'ended' | 'not_found', and a LiveError for anything else, as the other calls throw it.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { checkLiveKey, LiveError, type LiveErrorCode } from './api'

const callFunction = vi.fn()
const rpc = vi.fn()

vi.mock('../../../lib/functions', () => ({ callFunction: (...a: unknown[]) => callFunction(...a) }))
vi.mock('../../../lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }))

/** What supabase-js gives back for an RPC that raised: a PostgREST error with a `hint`. */
const pgError = (hint: string) => ({
  data: null,
  error: { message: `raised ${hint || 'something'}`, code: 'P0001', hint, details: '' },
})

const KEY = { code: 'code-1', secret: 'sec-1' }

async function expectLiveError(code: LiveErrorCode) {
  const thrown = await checkLiveKey(KEY).then(
    (answer) => `answered ${answer}`,
    (e: unknown) => e,
  )
  expect(thrown).toBeInstanceOf(LiveError)
  expect((thrown as LiveError).code).toBe(code)
}

beforeEach(() => {
  callFunction.mockReset()
  rpc.mockReset().mockResolvedValue(pgError('stale_version'))
})

describe('checkLiveKey (T12.6)', () => {
  it('asks once, with a publish of version 0 that can’t store or end anything; the key goes nowhere else', async () => {
    await checkLiveKey(KEY)
    // No options either: a GET would put the key in a query string.
    expect(rpc.mock.calls).toEqual([
      ['publish_live_stack', { p_code: 'code-1', p_secret: 'sec-1', p_version: 0, p_snapshot: {}, p_end: false }],
    ])
    expect(callFunction).not.toHaveBeenCalled()
  })

  it('a good key: refused only for its version', async () => {
    await expect(checkLiveKey(KEY)).resolves.toBe('ok')
  })

  it.each(['forbidden', 'ended', 'not_found'] as const)('%s is an answer, not an error', async (hint) => {
    rpc.mockResolvedValue(pgError(hint))
    await expect(checkLiveKey(KEY)).resolves.toBe(hint)
  })

  it.each<LiveErrorCode>(['too_fast', 'too_large', 'invalid_snapshot', 'limit_reached'])('%s doesn’t say the key is good: it throws', async (hint) => {
    rpc.mockResolvedValue(pgError(hint))
    await expectLiveError(hint)
  })

  it.each([
    ['a hint it doesn’t know', () => Promise.resolve(pgError('something_new'))],
    ['an error with no hint', () => Promise.resolve(pgError(''))],
    ['no connection', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('%s throws unknown', async (_label, reply) => {
    rpc.mockImplementation(reply)
    await expectLiveError('unknown')
  })
})
