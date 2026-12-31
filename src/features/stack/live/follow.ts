/**
 * A host follows its live stack (T12.5; court-booking-system docs/PLATFORM.md §4 "Hosts", "Fallback"): the boards from
 * its channel, a read each time the channel connects, and a read every 15 s while it's down. Which boards are news is
 * for the publisher to say.
 */
import { getLiveStack, subscribeLiveStack, type LiveBroadcast } from './api'
import { POLL_MS } from './viewer'

export interface FollowHandlers {
  onBoard(board: LiveBroadcast): void
  /** The stack no longer exists. */
  onGone(): void
}

/** Follows until the returned function is called. `readNow`: read at once too, for a page that opened with a saved key. */
export function followStack(code: string, { onBoard, onGone }: FollowHandlers, { readNow = false }: { readNow?: boolean } = {}): () => void {
  let left = false
  /** The next read: the 15 s poll while the channel is down, or one more try after a read that failed. */
  let polling: ReturnType<typeof setInterval> | null = null
  let retry: ReturnType<typeof setTimeout> | null = null
  const stopTimers = () => {
    if (polling !== null) clearInterval(polling)
    if (retry !== null) clearTimeout(retry)
    polling = retry = null
  }

  const read = async () => {
    let view
    try {
      view = await getLiveStack(code)
    } catch {
      if (!left && polling === null && retry === null) {
        retry = setTimeout(() => {
          retry = null
          void read()
        }, POLL_MS)
      }
      return
    }
    if (left) return
    if (view === null) onGone()
    else if (view) onBoard(view)
  }

  const leave = subscribeLiveStack(code, {
    onSnapshot: (board) => {
      if (!left) onBoard(board)
    },
    onStatus: (status) => {
      if (left) return
      if (status === 'SUBSCRIBED') {
        stopTimers()
        // What was sent before the channel connected never arrives on it.
        void read()
      } else polling ??= setInterval(() => void read(), POLL_MS)
    },
  })
  if (readNow) void read()

  return () => {
    left = true
    stopTimers()
    leave()
  }
}
