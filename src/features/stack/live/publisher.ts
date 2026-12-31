/**
 * Publishes this host's board to its live stack and takes in the other hosts' (court-booking-system docs/PLATFORM.md §4
 * "Live stacks"; SPEC §4 "Organizer", "Several hosts"): at most one snapshot every 2 s, with the latest board, and the
 * server's answers handled as the contract says. Changes made here and not published yet are applied again on top of
 * a newer board. Stops for good on the reasons that end publishing (ended, forbidden, not_found, limit_reached,
 * too_large, invalid_snapshot) and on a board it can't host from; a network failure shows Reconnecting and retries
 * every 5 s.
 */
import { serialize } from '../engine'
import type { Session } from '../types'
import { getLiveStack, LiveError, publishLiveStack, type LiveBroadcast, type LiveErrorCode } from './api'
import { applyAgain, isIn, type Change } from './changes'
import type { LiveKey } from './liveKey'
import { buildSnapshot, hostSession, readSnapshot, sessionFromSnapshot, snapshotFits, type LiveSnapshot } from './snapshot'

export const MIN_PUBLISH_GAP_MS = 2000
/** After another host's board: the server's 1 s minimum is shared by the whole stack. */
export const OTHERS_GAP_MS = 1100
export const RETRY_AFTER_NETWORK_MS = 5000

/** `cannot_follow`: another host's board doesn't hold all a host needs (T12.4: no `save`). */
export type StopReason = LiveErrorCode | 'cannot_follow'
export type LiveStatus = { state: 'live' } | { state: 'reconnecting' } | { state: 'stopped'; reason: StopReason }

/** The session on this device. */
export type HostState = { session: Session; ended: boolean }
/** The board this device must now show, and the changes made here that it has to be told were dropped. */
export type HostBoard = HostState & { dropped: Change[] }

export interface LivePublisher {
  /** The board after a change here. Changes inside the gap collapse into one publish of the latest. */
  submit(session: Session, change?: Change): void
  /** The final board: published with `end: true`, then publishing stops. */
  end(session: Session): void
  /** A board from the channel or from a read. */
  receive(board: LiveBroadcast): void
  /** Another window of this device changed the session, and publishes it itself. */
  sync(session: Session): void
  /** The stack no longer exists. */
  gone(): void
  /** Stops without publishing anything more. */
  stop(): void
}

type Options = {
  key: LiveKey
  /** The session saved on this device, when the page opens with a key. */
  saved?: HostState | null
  onStatus: (status: LiveStatus) => void
  /** The version the server last confirmed, so the next publish continues from it. */
  onVersion: (version: number) => void
  /** `first`: until now, nothing had shown whether the board on this device was the newest. */
  onBoard?: (board: HostBoard, first: boolean) => void
}

/** Answers that end publishing for good. */
const STOP_REASONS: readonly LiveErrorCode[] = ['forbidden', 'not_found', 'limit_reached', 'too_large', 'invalid_snapshot']

/** What one publish held. */
type Sent = { version: number; session: Session; end: boolean; snapshot: LiveSnapshot; changes: readonly Change[] }

/** Read back the same way, so the order of the fields doesn't matter. */
const sameBoard = (a: LiveSnapshot, b: LiveSnapshot) => JSON.stringify(readSnapshot(a)) === JSON.stringify(readSnapshot(b))

export function createLivePublisher({ key, saved = null, onStatus, onVersion, onBoard = () => {} }: Options): LivePublisher {
  /** The newest version known, and the board on this device: that version's, with `changes` on top. */
  let version = key.version
  let shown = saved?.session ?? null
  let ending = saved?.ended ?? false
  /** Whether the board shown still has to be published. */
  let unsent = false
  let changes: Change[] = []
  /** Changes the stack may hold already: sent with no answer, or shown in another window of this device. */
  let maybeIn = new Set<Change>()
  let unanswered: Sent[] = []
  let sending: Sent | null = null
  /** The newest board that came while waiting for an answer. */
  let held: LiveBroadcast | null = null
  /** Whether the saved session was checked against the published board of its version. */
  let checked = false
  let earliest = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false
  let left = false

  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  /** Sends the board once the gap has passed (or after `delay`), if there is anything to send. */
  const schedule = (delay = Math.max(0, earliest - Date.now())) => {
    if (stopped || timer !== null || sending || !unsent) return
    timer = setTimeout(() => {
      timer = null
      void flush()
    }, delay)
  }

  const finish = (reason: StopReason) => {
    stopped = true
    unsent = false
    clearTimer()
    onStatus({ state: 'stopped', reason })
  }

  /** After an answer: first the board that came meanwhile, then what is left to send. */
  const next = (delay?: number) => {
    sending = null
    const board = held
    held = null
    if (board) receive(board)
    schedule(delay)
  }

  const published = (sent: Sent, at: number) => {
    version = at
    checked = true
    changes = changes.filter((c) => !sent.changes.includes(c))
    for (const c of sent.changes) maybeIn.delete(c)
    unanswered = []
    unsent = shown !== sent.session || ending !== sent.end
    earliest = Date.now() + MIN_PUBLISH_GAP_MS
    onVersion(version)
    if (sent.end) finish('ended')
    else onStatus({ state: 'live' })
  }

  /** The change an undo takes back, while neither is known to be published. */
  const takenBack = (undo: Change, at = changes.length) =>
    'back' in undo ? changes.slice(0, at).findLast((c) => 'run' in c && c.from === undo.back) : undefined

  /** Puts the changes made here on top of another host's board; `over`: it has ended, so nothing can be added. */
  const putOnTop = (base: Session, over: boolean) => {
    const neither = new Set<Change>()
    changes.forEach((undo, i) => {
      const change = takenBack(undo, i)
      if (change && !(maybeIn.has(change) && isIn(change, base))) neither.add(change).add(undo)
    })
    const kept: Change[] = []
    const dropped: Change[] = []
    let session = base
    for (const change of changes) {
      if (neither.has(change)) continue
      const after = applyAgain(change, session)
      if (after && serialize(after) === serialize(session)) continue
      if (after && !over) {
        session = after
        kept.push(change)
      } else if (!(maybeIn.has(change) && isIn(change, session))) dropped.push(change)
    }
    return { session, kept, dropped }
  }

  /** A newer board than this device knows. */
  const take = (board: LiveBroadcast) => {
    const { snapshot } = board
    if (!snapshot) return
    const own = unanswered.find((s) => s.version === board.version && sameBoard(s.snapshot, snapshot))
    if (own) {
      published(own, board.version)
      return
    }
    const first = !checked
    version = board.version
    checked = true
    earliest = Math.max(earliest, Date.now() + OTHERS_GAP_MS)
    clearTimer()
    // A board without all a host needs is no news when it's the one shown here: it was sent from this device.
    const mine = shown && sameBoard(buildSnapshot(shown), snapshot) ? shown : null
    const base = hostSession(snapshot) ?? (board.ended ? sessionFromSnapshot(snapshot) : mine)
    if (!base) {
      finish('cannot_follow')
      return
    }
    const { session, kept, dropped } = putOnTop(base, board.ended)
    changes = kept
    maybeIn = new Set()
    unanswered = []
    unsent = kept.length > 0 || ending
    // Another window of this device may have shown it already.
    if (!shown || dropped.length > 0 || (board.ended && !ending) || serialize(session) !== serialize(shown)) {
      shown = session
      onBoard({ session, ended: board.ended || ending, dropped }, first)
    }
    onVersion(version)
    if (board.ended) finish('ended')
    else if (!unsent) onStatus({ state: 'live' })
  }

  /** The board this page opened with, against the published one of the same version: anything not sent goes out now. */
  const check = ({ snapshot, ended }: LiveBroadcast) => {
    checked = true
    if (ended) {
      if (shown && !ending) onBoard({ session: shown, ended: true, dropped: [] }, true)
      finish('ended')
    } else if (shown && (ending || !snapshot || !sameBoard(buildSnapshot(shown), snapshot))) unsent = true
  }

  function receive(board: LiveBroadcast) {
    if (stopped) return
    if (sending) {
      if (!held || board.version > held.version) held = board
      return
    }
    if (board.version > version) take(board)
    else if (board.version === version && !checked) check(board)
    schedule()
  }

  const reconnecting = () => {
    onStatus({ state: 'reconnecting' })
    next(RETRY_AFTER_NETWORK_MS)
  }

  /** Another host published first (stale_version): the newest board. */
  const reread = async () => {
    let view
    try {
      view = await getLiveStack(key.code)
    } catch {
      if (!stopped) reconnecting()
      return
    }
    if (stopped) return
    if (view === null) {
      finish('not_found')
      return
    }
    // No board there yet: only its version matters.
    if (!view.snapshot) version = view.version
    else if (!held || view.version > held.version) held = view
    next()
  }

  /** Another host ended the session: the final board, tried until it comes or the page goes. */
  const readFinal = async () => {
    let view
    try {
      view = await getLiveStack(key.code)
    } catch {
      if (!left) timer = setTimeout(() => void readFinal(), RETRY_AFTER_NETWORK_MS)
      return
    }
    if (!left && view) take(view)
  }

  const refused = async (err: unknown, sent: Sent) => {
    const code: LiveErrorCode = err instanceof LiveError ? err.code : 'unknown'
    if (code === 'too_fast') {
      // Too soon after the last publish, here or on another host: retry after the gap, same version.
      earliest = Date.now() + MIN_PUBLISH_GAP_MS
      next()
    } else if (code === 'stale_version') {
      // The board that beat this one may be here already.
      if (held && held.version > version) next()
      else await reread()
    } else if (code === 'ended') {
      finish('ended')
      if (held?.ended) take(held)
      else await readFinal()
    } else if (STOP_REASONS.includes(code)) {
      finish(code)
    } else {
      // Network trouble (or a call that failed for another reason). It may be stored all the same: retry.
      unanswered.push(sent)
      for (const c of sent.changes) maybeIn.add(c)
      reconnecting()
    }
  }

  async function flush(): Promise<void> {
    if (stopped || sending || !unsent || !shown) return
    const sent: Sent = { version: version + 1, session: shown, end: ending, snapshot: buildSnapshot(shown), changes: [...changes] }
    if (!snapshotFits(sent.snapshot)) {
      finish('too_large')
      return
    }
    sending = sent
    let reply
    try {
      reply = await publishLiveStack({ code: key.code, secret: key.secret, version: sent.version, snapshot: sent.snapshot, end: sent.end })
    } catch (err) {
      if (!stopped) await refused(err, sent)
      return
    }
    // Stopped while the reply was on its way (Start over, leaving the page): the stack is no longer ours to update.
    if (stopped) return
    published(sent, reply.version)
    next()
  }

  return {
    submit(session, change) {
      // Nothing more after a queued end: the final board is the last one.
      if (stopped || ending) return
      shown = session
      unsent = true
      if (change && serialize(change.from) !== serialize(session)) {
        const undone = takenBack(change)
        // A change that never left goes, with whatever came after it; one that did is taken back by publishing the undo.
        if (undone && !maybeIn.has(undone) && !sending?.changes.includes(undone)) changes = changes.slice(0, changes.indexOf(undone))
        else changes.push(change)
      }
      schedule()
    },
    end(session) {
      if (stopped) return
      shown = session
      ending = true
      unsent = true
      schedule()
    },
    receive,
    sync(session) {
      if (stopped) return
      shown = session
      for (const c of changes) maybeIn.add(c)
    },
    gone() {
      if (!stopped) finish('not_found')
    },
    stop() {
      stopped = true
      left = true
      clearTimer()
    },
  }
}
