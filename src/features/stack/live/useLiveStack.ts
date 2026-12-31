/**
 * The page's live controller (T6.2): goes live with a Turnstile token, keeps the key and the publisher, and
 * forgets them on Start over. The key loads from this device on mount. While it holds one, the page is a host (T12.5):
 * it follows the stack, and the publisher says what each board means for the one shown here.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { openCourts } from '../engine'
import type { Session } from '../types'
import { getLiveStack, goLive as goLiveApi, LiveError, type LiveBroadcast, type LiveErrorCode } from './api'
import type { Change } from './changes'
import { followStack } from './follow'
import { clearLiveKey, LIVE_KEY_STORAGE_KEY, loadLiveKey, saveLiveKey, type LiveKey } from './liveKey'
import { createLivePublisher, type HostBoard, type HostState, type LivePublisher, type LiveStatus } from './publisher'

export interface LiveController {
  key: LiveKey | null
  status: LiveStatus | null
  /** Why going live failed, as a stable code; null once it works (or nothing failed). */
  error: LiveErrorCode | null
  goLive(turnstileToken: string, session: Session): Promise<void>
  /** The board after a change; `change` is what to apply again if another host's board comes first. */
  submit(session: Session, change?: Change): void
  end(session: Session): void
  /** Start over: stops publishing and forgets the key on this device. */
  forget(): void
  /** A key from a link (T6.3, T12.6): stops this device's publishing for the old one and keeps the new. Publishes nothing. */
  adopt(key: LiveKey): void
}

/** What the page itself needs besides. */
export interface HostController extends LiveController {
  /** Another window of this device changed the session, and publishes it itself. */
  sync(session: Session): void
}

export interface LiveStackOptions {
  /** Follow this stack while it is live (T6.9, T12.5). The `?tv=1` window passes false: it never publishes. */
  joinChannel?: boolean
  /** The session on this device. */
  saved?: () => HostState | null
  /** The board this device must now show, after another host's (T12.5). `joining`: the first one since a co-host link's key was taken. */
  onBoard?: (board: HostBoard, joining: boolean) => void
}

export function useLiveStack({ joinChannel = true, saved, onBoard }: LiveStackOptions = {}): HostController {
  const [key, setKey] = useState<LiveKey | null>(() => loadLiveKey())
  const [status, setStatus] = useState<LiveStatus | null>(null)
  const [error, setError] = useState<LiveErrorCode | null>(null)
  const keyRef = useRef(key)
  const publisher = useRef<LivePublisher | null>(null)
  const page = useRef({ saved, onBoard })
  useEffect(() => {
    page.current = { saved, onBoard }
  })
  /** The key this page took from a co-host link (T12.6): the first board to come for it is news to nobody here. */
  const taken = useRef<string | null>(null)
  /** The code this page found on the device: other hosts may have moved it on, so it's read at once. */
  const found = useRef(key?.code)

  // Leaving the page stops publishing; the stack itself stays live until its time runs out.
  useEffect(
    () => () => {
      publisher.current?.stop()
      publisher.current = null
    },
    [],
  )

  const remember = useCallback((next: LiveKey | null) => {
    keyRef.current = next
    setKey(next)
  }, [])

  const start = useCallback(
    (next: LiveKey): LivePublisher => {
      publisher.current?.stop()
      const created = createLivePublisher({
        key: next,
        saved: page.current.saved?.(),
        onBoard: (board, first) => page.current.onBoard?.(board, first && taken.current === next.secret),
        onStatus: setStatus,
        onVersion: (version) => {
          const updated = { ...next, version }
          saveLiveKey(updated)
          remember(updated)
        },
      })
      publisher.current = created
      return created
    },
    [remember],
  )

  /** The publisher for the key held now, if there is one. */
  const current = useCallback(() => (keyRef.current ? (publisher.current ?? start(keyRef.current)) : null), [start])

  const receive = useCallback((board: LiveBroadcast) => current()?.receive(board), [current])

  // T6.9: join `live-stack:<code>` as soon as the stack exists and keep it for the session, so today's Realtime
  // message partition exists before the first publish. Keyed on the code, not the key: every publish saves a new
  // version. Left on Start over (no key), a permanent stop, a new code and unmount; Reconnecting keeps it.
  const channelCode = joinChannel && key && status?.state !== 'stopped' ? key.code : null
  useEffect(() => {
    if (!channelCode) return
    return followStack(
      channelCode,
      { onBoard: receive, onGone: () => current()?.gone() },
      { readNow: found.current === channelCode },
    )
  }, [channelCode, current, receive])

  // A co-host link's key (T12.6): the board that came with it may be old by the time it's taken, and the channel takes a
  // while to connect, or is connected already when the key is a new one for the same stack.
  const [joined, setJoined] = useState<LiveKey | null>(null)
  useEffect(() => {
    if (!joined) return
    let left = false
    getLiveStack(joined.code).then(
      (view) => {
        if (left || keyRef.current?.secret !== joined.secret) return
        if (view) receive(view)
        else current()?.gone()
      },
      // The channel's own reads try again.
      () => {},
    )
    return () => {
      left = true
    }
  }, [joined, current, receive])

  /** Holds another key, or none: whatever the last one was publishing stops. */
  const change = useCallback(
    (next: LiveKey | null) => {
      publisher.current?.stop()
      publisher.current = null
      remember(next)
      setStatus(null)
      setError(null)
    },
    [remember],
  )

  // Another window of this device went live, took another stack or started over (T12.5): so does this one.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== LIVE_KEY_STORAGE_KEY && e.key !== null) return
      const next = loadLiveKey()
      if (next?.code === keyRef.current?.code && next?.secret === keyRef.current?.secret) return
      found.current = next?.code
      change(next)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [change])

  const goLive = useCallback(
    async (turnstileToken: string, session: Session) => {
      setError(null)
      try {
        const made = await goLiveApi({ turnstileToken, courts: openCourts(session).length, title: session.title })
        const next: LiveKey = { code: made.code, secret: made.secret, version: 0 }
        saveLiveKey(next)
        remember(next)
        setStatus(null)
        // The board may have moved on while the check ran.
        start(next).submit(page.current.saved?.()?.session ?? session)
      } catch (err) {
        setError(err instanceof LiveError ? err.code : 'unknown')
      }
    },
    [remember, start],
  )

  const submit = useCallback((session: Session, made?: Change) => current()?.submit(session, made), [current])
  const end = useCallback((session: Session) => current()?.end(session), [current])
  const sync = useCallback((session: Session) => publisher.current?.sync(session), [])

  const forget = useCallback(() => {
    clearLiveKey()
    change(null)
  }, [change])

  const adopt = useCallback(
    (next: LiveKey) => {
      saveLiveKey(next)
      change(next)
      setJoined(next.cohost ? next : null)
      taken.current = next.cohost ? next.secret : null
    },
    [change],
  )

  return { key, status, error, goLive, submit, end, sync, forget, adopt }
}
