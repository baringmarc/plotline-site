import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { paddleStack } from '../../config/paddleStack'
import { useHideSiteChrome } from '../../routes/siteChrome'
import { Board, type BoardTab } from './Board'
import type { Act } from './act'
import { createSession, fillCourts, StackError } from './engine'
import { loadStackFonts } from './fonts'
import { Guide, VenuePitch } from './Guide'
import { getLiveStack, type LiveStackView } from './live/api'
import { findGame, sameId, type Change } from './live/changes'
import { HANDOFF_QUERY, parseHandoff, venueLogoUrl } from './live/handoff'
import { LIVE_KEY_STORAGE_KEY, loadLiveKey } from './live/liveKey'
import type { HostBoard } from './live/publisher'
import { useLiveStack } from './live/useLiveStack'
import { Message, type BoardMessage } from './Message'
import { DEFAULT_TARGET, type ScoreTarget } from './score'
import { SessionHeader } from './SessionHeader'
import { Recap } from './Recap'
import { StartForm } from './StartForm'
import { clearStack, loadStack, loadVoicePref, saveStack, saveVoicePref, STACK_STORAGE_KEY, type StackState } from './storage'
import { TvBoard } from './TvBoard'
import type { Game, Session } from './types'
import { pushStep } from './undo'
import { announce, callOutText, canSpeak, requestWakeLock, swapText } from './voice'
import '../../styles/stack.css'

const { board, ended: endedCopy, handoff: handoffCopy } = paddleStack

/** The day a session was played: when its last game went on (T10.2); today for one saved without times. */
const playedOn = (s: Session) => new Date(Math.max(0, ...s.games.map((g) => g.startedAt ?? 0)) || Date.now())
/** Epoch ms, for the minutes on court. */
const epoch = () => Date.now()
/** How often the minutes on court are worked out again. */
const CLOCK_MS = 15_000

/** Games on court in `next` that weren't on court in `prev`. Another host's board can have one under another id (T12.5). */
const newGames = (prev: Session, next: Session): Game[] => {
  const known = new Set(prev.games.filter((g) => g.status === 'playing').map((g) => findGame(prev, g, next)?.id))
  return next.games.filter((g) => {
    if (g.status !== 'playing' || known.has(g.id)) return false
    const was = prev.games.find((x) => x.id === g.id)
    // One that had ended and is back on court was taken back, not started.
    return !was || findGame(prev, was, next) !== g
  })
}

/** `/paddle-stack`: a free open-play queue on one device (SPEC §4 "PaddleLine rules"). */
export function StackPage() {
  const [state, setState] = useState<StackState | null>(() => loadStack())
  /** Earlier sessions the board can go back to (T10.2): in memory only, latest last. */
  const [steps, setSteps] = useState<Session[]>([])
  /** What the last change did, with Undo (T10.3a). */
  const [message, setMessage] = useState<BoardMessage | null>(null)
  const clearMessage = useCallback(() => setMessage(null), [])
  const heading = useRef<HTMLHeadingElement>(null)
  const [storageFailed, setStorageFailed] = useState(false)
  const [speakable] = useState(() => canSpeak())
  const [voiceOn, setVoiceOn] = useState(() => speakable && loadVoicePref())
  const [tvOpen, setTvOpen] = useState(false)
  const [tab, setTab] = useState<BoardTab>('courts')
  const [nowOn, setNowOn] = useState<number | null>(null)
  /** A hand-off link that couldn't be used (T6.3), and a hand-off waiting for the organizer's answer. */
  const [handoffNote, setHandoffNote] = useState<string | null>(null)
  const [asking, setAsking] = useState<{ code: string; secret: string; view: LiveStackView } | null>(null)
  const handoffTaken = useRef(false)
  const release = useRef<Promise<() => void> | null>(null)
  const askedFullscreen = useRef(false)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  /** The `?tv=1` window opened by "Open TV in a new window": the TV board alone, following the organizer's window. */
  const tvWindow = params.get('tv') === '1'
  /** The session shown now, ahead of the next render: another host's board can come at any moment (T12.5). */
  const current = useRef(state)
  const show = (next: StackState | null) => {
    current.current = next
    setState(next)
    setNow(epoch())
  }
  // The ?tv=1 window never publishes, so it doesn't hold a channel of its own (T6.9).
  const live = useLiveStack({ joinChannel: !tvWindow, saved: () => current.current, onBoard: (b) => follow(b) })
  const { sync } = live
  /** The `?tv=1` window is showing the TV board (not the start screen or the final standings). */
  const tvWindowBoard = tvWindow && !!state && !state.ended
  /**
   * The live key behind the `?tv=1` window's join QR (T6.6) and venue. That window doesn't publish, so it can't see the
   * live status: it follows the key the organizer's window saves on this device.
   */
  const [windowKey, setWindowKey] = useState(loadLiveKey)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === LIVE_KEY_STORAGE_KEY || e.key === null) setWindowKey(loadLiveKey())
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  const running = !!state && !state.ended
  useHideSiteChrome(running)
  /** Epoch ms, for the minutes on court: moves on by itself while a session runs, and with every change. */
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS)
    return () => clearInterval(timer)
  }, [running])
  // PaddleLine's display face (T8.2), loaded only here so the landing page's first load doesn't grow.
  useEffect(() => {
    loadStackFonts()
  }, [])

  /** Courts filled by a change, here or on another host: the banner and, with voice on, each one called out once. */
  const callOut = (prev: Session | null, next: Session) => {
    const filled = prev ? newGames(prev, next) : next.games.filter((g) => g.status === 'playing')
    if (filled.length) setNowOn(filled[filled.length - 1].court)
    if (!voiceOn || !speakable) return
    const nameOf = (id: string) => next.players.find((p) => p.id === id)?.name ?? ''
    for (const g of filled) announce(callOutText(g.court, g.teamA.map(nameOf), g.teamB.map(nameOf)))
    // A player on court replaced (T9.5): say who came in for whom.
    for (const g of prev?.games ?? []) {
      const now = g.status === 'playing' && findGame(prev!, g, next)
      if (!now || now.status !== 'playing') continue
      const names = (s: Session, x: Game) => [...x.teamA, ...x.teamB].map((id) => s.players.find((p) => p.id === id)?.name ?? '')
      const [before, after] = [names(prev!, g), names(next, now)]
      const cameIn = after.filter((n) => !before.includes(n))
      // Back on court, with fewer replaced than before: another host took a replacement back, and an undo is never said.
      const replaced = (g.replaced ?? []).map((id) => prev!.players.find((p) => p.id === id)?.name ?? '')
      const undone = cameIn.every((n) => replaced.includes(n)) && (now.replaced ?? []).length < replaced.length
      if (cameIn.length && !undone) announce(swapText(g.court, cameIn, before.filter((n) => !after.includes(n))))
    }
  }

  const commit = (next: StackState, change?: Change) => {
    callOut(current.current?.session ?? null, next.session)
    apply(next, change)
  }

  const save = (next: StackState) => {
    if (!saveStack(next)) setStorageFailed(true)
  }
  /** Shows, saves and publishes a new state. */
  const apply = (next: StackState, change?: Change) => {
    show(next)
    save(next)
    // Every change goes to the live stack (if this device has one); the final board is published as the end.
    if (next.ended) live.end(next.session)
    else live.submit(next.session, change)
  }

  const notKept = (dropped: Change[]) =>
    setMessage({ text: board.notKept(dropped.length, dropped.length === 1 ? dropped[0].text : undefined), undo: false })

  /** Another host's board, with this device's unpublished changes on top (T12.5; SPEC §4 "Several hosts"). */
  const follow = ({ session, ended, dropped }: HostBoard) => {
    const prev = current.current
    if (prev && !ended) {
      callOut(prev.session, session)
      // They went back a change: no court was just called.
      if (session.games.length < prev.session.games.length) setNowOn(null)
    }
    // Going back would take back the other host's change.
    setSteps([])
    if (ended && tvOpen) closeTv()
    if (dropped.length) notKept(dropped)
    else if (ended) setMessage(null)
    const next = { ...prev, session, ended }
    show(next)
    save(next)
  }

  const openTv = () => {
    setTvOpen(true)
    // It would come back, long out of date, when TV mode closes.
    setMessage(null)
    try {
      const root = document.documentElement as HTMLElement & { requestFullscreen?: () => Promise<void> }
      if (root.requestFullscreen) {
        askedFullscreen.current = true
        void root.requestFullscreen()?.catch?.(() => {})
      }
    } catch {
      // Full screen is optional.
    }
    release.current = requestWakeLock()
  }
  const closeTv = () => {
    askedFullscreen.current = false
    setTvOpen(false)
    void release.current?.then((done) => done())
    release.current = null
    try {
      if (document.fullscreenElement) void document.exitFullscreen?.()?.catch?.(() => {})
    } catch {
      // Not in full screen.
    }
  }
  // The browser drops the wake lock when the tab is hidden; ask again when it comes back while a TV board shows.
  useEffect(() => {
    if (!tvOpen && !tvWindowBoard) return
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      void release.current?.then((done) => done())
      release.current = requestWakeLock()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [tvOpen, tvWindowBoard])
  // Follow changes saved by another window on this device (the `?tv=1` window, or a second tab). Those changes
  // were already called out where they were made, so here they only move the banner.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STACK_STORAGE_KEY) return
      const loaded = loadStack()
      const was = current.current?.session
      const filled = loaded ? (was ? newGames(was, loaded.session) : loaded.session.games.filter((g) => g.status === 'playing')) : []
      if (filled.length) setNowOn(filled[filled.length - 1].court)
      // The other window went back a change (T10.2): no court was just called.
      else if ((loaded?.session.games.length ?? 0) < (was?.games.length ?? 0)) setNowOn(null)
      current.current = loaded
      setState(loaded)
      setNow(Date.now())
      if (loaded) sync(loaded.session)
      // Going back would drop the other window's change.
      setSteps([])
      setMessage(null)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [sync])
  // Leaving full screen (the browser's own Escape) closes TV mode, if TV mode asked for it.
  useEffect(() => {
    const onChange = () => {
      if (askedFullscreen.current && !document.fullscreenElement) closeTv()
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  })
  // The TV window keeps its screen on from the start; any page left while holding the lock lets it go.
  useEffect(() => {
    if (tvWindowBoard) release.current = requestWakeLock()
    return () => {
      void release.current?.then((done) => done())
      release.current = null
    }
  }, [tvWindowBoard])
  /** Runs an engine action, then refills the courts. Refused actions leave the session as it was. */
  const act: Act = (fn, text) => {
    const latest = current.current
    if (!state || !latest) return
    const at = Date.now()
    const from = state.session
    const change: Change = { from, run: (s, idOf) => fillCourts(fn(s, at, idOf), at), text }
    // Another host's board came in after the one this was tapped on was drawn.
    if (latest.session !== from) {
      notKept([change])
      return
    }
    let next: Session
    try {
      next = change.run(from, sameId)
    } catch (err) {
      if (err instanceof StackError) return
      throw err
    }
    setSteps((s) => pushStep(s, from, next))
    setMessage(text === undefined ? null : { text, undo: true })
    commit({ ...latest, session: next }, change)
  }
  /** Goes back one change (T10.2). It's a change like any other (saved, published), but nothing is called out. */
  const undo = () => {
    const before = steps[steps.length - 1]
    const latest = current.current
    // Another host's board came in after this button was drawn: there is nothing to go back to any more.
    if (!latest || !before || latest.session !== state?.session) return
    setSteps(steps.slice(0, -1))
    setNowOn(null)
    setMessage({ text: board.undone, undo: false })
    apply({ ...latest, session: before }, { from: latest.session, back: before, text: board.undo })
  }
  /** Starts a session (or a venue's): the courts fill now, and there is nothing to undo yet. */
  const begin = (session: Session) => {
    setSteps([])
    setMessage(null)
    setTab('courts')
    commit({ session: fillCourts(session, Date.now()), ended: false })
    started.current = true
  }
  // From the start form, which was scrolled down to its button: the board starts at the top, with focus on its title.
  const started = useRef(false)
  useEffect(() => {
    if (!running || !started.current) return
    started.current = false
    document.documentElement.scrollTop = 0
    heading.current?.focus({ preventScroll: true })
  }, [running])
  /** What the score sheet plays to: remembered with the session, but not part of it (no undo step, not published). */
  const setTarget = (target: ScoreTarget) => {
    if (!current.current) return
    const next = { ...current.current, target }
    show(next)
    save(next)
  }
  const reset = () => {
    live.forget()
    clearStack()
    setSteps([])
    setMessage(null)
    show(null)
  }

  /** Starts the venue's stack here: the key is stored with the venue, and the session takes its title and courts. */
  const startHandoff = (link: { code: string; secret: string }, view: LiveStackView) => {
    live.adopt({
      code: link.code,
      secret: link.secret,
      version: view.version,
      ...(view.venue ? { venue: { name: view.venue.name, logoPath: view.venue.logoPath } } : {}),
    })
    setHandoffNote(null)
    setAsking(null)
    begin(createSession({ format: 'fair', courts: view.courts, title: view.title }))
  }

  // A hand-off link from a venue (T6.3). The secret leaves the address bar at once, whatever the outcome; this runs
  // once, since React's development mode mounts twice and the first run already took the link.
  useEffect(() => {
    if (handoffTaken.current) return
    if (!new URLSearchParams(window.location.search).has(HANDOFF_QUERY)) return
    handoffTaken.current = true
    const link = parseHandoff(window.location.search, window.location.hash)
    window.history.replaceState(null, '', '/paddle-stack')
    // The `?tv=1` window never takes a hand-off; it only loses the link from its address bar.
    if (tvWindow) return
    // A link that doesn't parse reads nothing; every outcome is reported from the promise.
    const reading: Promise<LiveStackView | null> = link ? getLiveStack(link.code) : Promise.resolve(null)
    reading.then(
      (view) => {
        if (!link) setHandoffNote(handoffCopy.bad)
        else if (!view || view.ended) setHandoffNote(handoffCopy.expired)
        else if (current.current && !current.current.ended) setAsking({ ...link, view })
        else startHandoff(link, view)
      },
      () => setHandoffNote(handoffCopy.failed),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per page load, by design
  }, [tvWindow])

  /** Closes the `?tv=1` window. Browsers refuse to close a window the script didn't open (a bookmark, a typed URL), so then it goes back to the board. */
  function exitTvWindow() {
    window.close()
    setTimeout(() => {
      if (!window.closed) navigate('/paddle-stack', { replace: true })
    }, 150)
  }

  if (tvWindowBoard && state) {
    return (
      <div className="page paddle-stack">
        <TvBoard
          session={state.session}
          nowOn={nowOn}
          onExit={exitTvWindow}
          joinCode={windowKey?.code}
          now={now}
          venue={windowKey?.venue}
        />
      </div>
    )
  }

  const canUndo = steps.length > 0 ? undo : undefined
  /** The live stack this device still changes. */
  const sharing = live.status?.state !== 'stopped' ? live.key : null
  return (
    <div className={running ? 'page paddle-stack sb-page' : 'page paddle-stack'}>
      {running && !tvOpen ? (
        <SessionHeader
          session={state.session}
          live={live}
          headingRef={heading}
          speakable={speakable}
          voiceOn={voiceOn}
          onVoice={(on) => {
            setVoiceOn(on)
            saveVoicePref(on)
          }}
          onTv={openTv}
          onUndo={canUndo}
          onEnd={() => {
            setSteps([])
            setMessage(null)
            commit({ ...(current.current ?? state), ended: true })
          }}
          onRestart={() => {
            if (window.confirm(sharing ? paddleStack.restartLiveConfirm : paddleStack.restartConfirm)) reset()
          }}
        />
      ) : (
        !running && (
          <>
            <h1>{(state?.ended && state.session.title) || paddleStack.title}</h1>
            {!state && <p className="lead">{paddleStack.lead}</p>}
          </>
        )
      )}
      {storageFailed && (
        <p className="hint" role="status">
          {paddleStack.storageNote}
        </p>
      )}
      {!state && <StartForm onStart={begin} />}
      {running && tvOpen && (
        <TvBoard
          session={state.session}
          nowOn={nowOn}
          onExit={closeTv}
          joinCode={sharing ? sharing.code : null}
          now={now}
          venue={live.key?.venue}
        />
      )}
      {handoffNote && <p className="hint stack-note" role="alert">{handoffNote}</p>}
      {asking && (
        <section className="stack-ask" role="alertdialog" aria-labelledby="stack-ask-title">
          <p id="stack-ask-title">{handoffCopy.ask}</p>
          <button type="button" className="btn main" onClick={() => startHandoff(asking, asking.view)}>
            {handoffCopy.replace}
          </button>
          <button type="button" className="btn ghost" onClick={() => setAsking(null)}>
            {handoffCopy.keep}
          </button>
        </section>
      )}
      {running && !tvOpen && live.key?.venue && (
        <p className="stack-handoff-venue">
          {live.key.venue.logoPath && (
            <img className="stack-venue-logo" src={venueLogoUrl(live.key.venue.logoPath)} alt="" />
          )}
          <span>{handoffCopy.venueOf(live.key.venue.name)}</span>
        </p>
      )}
      {running && !tvOpen && (
        <>
          <Board session={state.session} now={now} target={state.target ?? DEFAULT_TARGET} onTarget={setTarget} act={act} tab={tab} onTab={setTab} />
          <Message message={message} onUndo={canUndo} onDone={clearMessage} />
        </>
      )}
      {state?.ended && message && <p className="hint stack-note" role="status">{message.text}</p>}
      {state?.ended && (
        <Recap session={state.session} date={playedOn(state.session)}>
          <button type="button" className="btn ghost" onClick={reset}>
            {endedCopy.again}
          </button>
        </Recap>
      )}
      {!running && (
        <>
          <Guide />
          <VenuePitch />
        </>
      )}
    </div>
  )
}
