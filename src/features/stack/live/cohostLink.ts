/**
 * Opening a co-host link (T12.6; court-booking-system docs/PLATFORM.md §4 "Co-host link"): reads the board and checks
 * the key, so nothing on this device is replaced for a link that doesn't work. The code is in every player's link, so
 * the key has to be checked too: a made-up one would push out a good one.
 */
import type { Session } from '../types'
import { checkLiveKey, getLiveStack, LiveError, type LiveStackView } from './api'
import type { KeyLink } from './handoff'
import { hostSession } from './snapshot'

/** Why it can't be opened: the page has words for each (`paddleStack.cohost`). */
export type Refused = 'bad' | 'ended' | 'notStarted' | 'cannotHost' | 'failed'
export type Opened = { link: KeyLink; view: LiveStackView; session: Session }

export async function openCohostLink(link: KeyLink): Promise<Opened | Refused> {
  let key: Awaited<ReturnType<typeof checkLiveKey>>
  let view: LiveStackView | null | 'unreadable'
  try {
    ;[key, view] = await Promise.all([
      checkLiveKey(link),
      getLiveStack(link.code).catch((err: unknown) => {
        // A newer page published it, in a form this one doesn't know.
        if (err instanceof LiveError && err.code === 'invalid_snapshot') return 'unreadable' as const
        throw err
      }),
    ])
  } catch {
    return 'failed'
  }
  if (key === 'forbidden') return 'bad'
  if (key !== 'ok' || view === null) return 'ended'
  if (view === 'unreadable') return 'cannotHost'
  if (view.ended) return 'ended'
  if (!view.snapshot) return 'notStarted'
  const session = hostSession(view.snapshot)
  return session ? { link, view, session } : 'cannotHost'
}
