/**
 * `/paddle-stack/live/<code>` (T6.4, T10.6a): the organizer's board on a player's own phone, view-only. A player picks
 * their name once and sees where they stand. It follows the stack live (`useLiveViewer`) and rebuilds the board from
 * the snapshot (SPEC §4 "Live stacks").
 */
import { useEffect, useId, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { paddleStack } from '../../../config/paddleStack'
import { useHideSiteChrome } from '../../../routes/siteChrome'
import { standings } from '../engine'
import { loadStackFonts } from '../fonts'
import { minutesOnCourt } from '../gameTime'
import { Sheet } from '../Sheet'
import { namer, teamLabel } from '../sides'
import { StandingsTable } from '../StandingsPanel'
import { courtTone, teamStreak } from '../tvInfo'
import type { Game, Session, Team } from '../types'
import { useWide } from '../useWide'
import type { LiveStackView, LiveVenue } from './api'
import { venueBookUrl, venueLogoUrl } from './handoff'
import { clearMyName, loadMyName, saveMyName } from './myName'
import { MyPlace } from './MyPlace'
import { ShareMyCard } from './ShareMyCard'
import { sessionFromSnapshot } from './snapshot'
import { useLiveViewer } from './useLiveViewer'
import { gamesOf, whereIs } from './whereIs'

const { board, tv, viewer: copy, handoff } = paddleStack
/** How often the minutes on court are worked out again. */
const CLOCK_MS = 15_000

const timeOf = (d: Date) => d.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })

export function PlayerView() {
  const { code = '' } = useParams()
  const state = useLiveViewer(code)
  useEffect(() => {
    loadStackFonts()
  }, [])
  // A running board has its own header, like the organizer's (T10.3a).
  useHideSiteChrome(state.kind === 'ready' && !state.view.ended)

  let body
  if (state.kind === 'loading') {
    body = (
      <>
        <h1>{copy.heading}</h1>
        <p className="hint" role="status">
          {copy.loading}
        </p>
      </>
    )
  } else if (state.kind === 'not_found') {
    body = (
      <>
        <h1>{copy.heading}</h1>
        <p className="stack-note">{copy.notFound}</p>
      </>
    )
  } else if (state.kind === 'error') {
    body = (
      <div role="alert">
        <h1>{copy.heading}</h1>
        <p className="stack-note">{copy.error}</p>
        <button type="button" className="btn main" onClick={() => window.location.reload()}>
          {copy.reload}
        </button>
      </div>
    )
  } else {
    // One phone can follow several links: each has its own name.
    body = <Ready key={code} code={code} view={state.view} mode={state.mode} updatedAt={state.updatedAt} />
  }

  return (
    <div className="page paddle-stack stack-viewer">
      {body}
      <aside className="stack-venue">
        <p>{copy.ownStack}</p>
        <Link className="btn ghost" to="/paddle-stack">
          {copy.ownStackLink}
        </Link>
      </aside>
    </div>
  )
}

function Ready({ code, view, mode, updatedAt }: { code: string; view: LiveStackView; mode: 'live' | 'polling'; updatedAt: Date }) {
  // One session per board, so an open share card redraws only when the board changes, not on every render.
  const session = useMemo(() => (view.snapshot ? sessionFromSnapshot(view.snapshot) : null), [view.snapshot])
  const wide = useWide()
  const [picked, setPicked] = useState(() => loadMyName(code))
  const where = session && picked !== null && !view.ended ? whereIs(session, picked, view.snapshot?.ahead) : null
  const me = where && session && picked !== null ? { id: picked, name: namer(session)(picked), where } : null

  // The name is dropped with the stack, or when its player has left; a board that hasn't come yet says nothing.
  const gone = picked !== null && (view.ended || (session !== null && !me))
  const [drops, setDrops] = useState(0)
  if (gone) {
    setPicked(null)
    setDrops(drops + 1)
  }
  // Only when this page drops it: the same link in another tab may have just kept a name.
  useEffect(() => {
    if (drops > 0) clearMyName(code)
  }, [code, drops])

  const change = () => {
    clearMyName(code)
    setPicked(null)
  }
  const pick = (id: string) => {
    if (view.ended) return
    saveMyName(code, id)
    setPicked(id)
  }

  const status = view.ended ? copy.endedNote : mode === 'live' ? copy.live : copy.polling
  return (
    <>
      <header className="lv-header">
        <img src="/logo.svg" alt="Plotline" width={36} height={36} />
        <div>
          <h1>{view.title || copy.heading}</h1>
          <p className="stack-viewer-status">
            <span aria-label={copy.statusLabel} role="status" className={`stack-viewer-dot ${view.ended ? 'ended' : mode}`}>
              {status}
            </span>
            <span>
              {copy.lastUpdated} {timeOf(updatedAt)}
            </span>
          </p>
        </div>
      </header>
      {view.venue && <VenueHeader venue={view.venue} />}
      {!session ? (
        // An ended stack with no board says only that it has ended (the status line above).
        !view.ended && <p className="stack-note">{copy.notStarted}</p>
      ) : view.ended ? (
        <section className="stack-ended" aria-labelledby="viewer-final">
          <h2 id="viewer-final">{copy.finalStandings}</h2>
          <Standings session={session} label={copy.finalStandings} />
        </section>
      ) : (
        <div className="lv-board">
          <MyPlace session={session} me={me} onPick={pick} onChange={change} />
          {/* On a wide screen the line stands under the courts; on a phone it can be long, so it comes last. */}
          <div className="lv-board-main">
            <Courts session={session} />
            {wide && <UpNext session={session} me={me?.id ?? null} />}
          </div>
          {me && <MyGames session={session} playerId={me.id} />}
          {!wide && <UpNext session={session} me={me?.id ?? null} />}
        </div>
      )}
      {/* One spot for live and ended, so an open card stays open when the stack ends (it then shows the final stats). */}
      {session && (
        <div className="lv-actions">
          {!view.ended && <FullStandings session={session} />}
          <ShareMyCard session={session} me={me?.id ?? null} onPick={pick} />
        </div>
      )}
      <p className="hint">{copy.viewOnly}</p>
    </>
  )
}

function VenueHeader({ venue }: { venue: LiveVenue }) {
  return (
    <div className="stack-viewer-venue">
      <p className="stack-viewer-venue-name">
        {venue.logoPath && <img className="stack-venue-logo" src={venueLogoUrl(venue.logoPath)} alt="" />}
        <span>{handoff.venueOf(venue.name)}</span>
      </p>
      <a className="btn main" href={venueBookUrl(venue.slug)}>
        {copy.bookCourt}
      </a>
    </div>
  )
}

function MyGames({ session, playerId }: { session: Session; playerId: string }) {
  const id = useId()
  const games = gamesOf(session, playerId)
  const won = games.filter((g) => g.won).length
  return (
    <section className="lv-panel" aria-labelledby={id}>
      <div className="lv-panel-head">
        <h2 id={id}>{copy.games.title}</h2>
        {games.length > 0 && <b>{copy.games.record(won, games.length - won)} </b>}
      </div>
      {games.length === 0 ? (
        <p className="hint">{copy.games.empty}</p>
      ) : (
        <ul className="lv-games">
          {games.map((g) => (
            <li key={g.id}>
              {g.score && <b>{`${g.score[0]}–${g.score[1]}`}</b>}
              <span>
                {g.with.length > 0 && <span>{copy.games.with(g.with.join(' & '))}</span>}
                <span>{copy.games.against(g.against.join(' & '))}</span>
              </span>
              <em className={g.won ? 'won' : undefined}>{g.won ? copy.games.won : copy.games.lost}</em>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Courts({ session }: { session: Session }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS)
    return () => clearInterval(timer)
  }, [])
  return (
    <div className="lv-courts">
      {Array.from({ length: session.courts }, (_, i) => i + 1).map((n) => (
        <Court key={n} number={n} game={session.games.find((g) => g.status === 'playing' && g.court === n)} session={session} now={now} />
      ))}
    </div>
  )
}

function UpNext({ session, me }: { session: Session; me: string | null }) {
  const nameOf = namer(session)
  const out = session.players.filter((p) => p.status === 'out')
  return (
    <section className="lv-panel" aria-labelledby="viewer-upnext">
      <h2 id="viewer-upnext">{board.upNext}</h2>
      {session.line.length === 0 ? (
        <p className="hint">{board.lineEmpty}</p>
      ) : (
        <ol className="lv-line">
          {session.line.map((id) => (
            <li key={id} className={id === me ? 'me' : undefined}>
              <span>{nameOf(id)}</span>
            </li>
          ))}
        </ol>
      )}
      {out.length > 0 && (
        <p className="lv-break">
          {board.onBreak}: {out.map((p) => p.name).join(', ')}
        </p>
      )}
    </section>
  )
}

function Court({ number, game, session, now }: { number: number; game: Game | undefined; session: Session; now: number }) {
  const headingId = useId()
  const minutes = game ? minutesOnCourt(game, now) : null
  const side = (team: Team) => {
    const streak = teamStreak(session, team)
    return (
      <>
        <span>{teamLabel(session, team)}</span>
        {streak >= 2 && <small>{tv.streak(streak)}</small>}
      </>
    )
  }
  return (
    <section className={`lv-court tone-${courtTone(number)}${game ? '' : ' empty'}`} aria-labelledby={headingId}>
      <div className="lv-panel-head">
        <h2 id={headingId}>
          {board.court} {number}
        </h2>
        {minutes !== null && <span>{minutes < 1 ? board.justStarted : board.minutes(minutes)}</span>}
      </div>
      {game ? (
        <div className="stack-teams lv-court-teams">
          {side(game.teamA)}
          <small className="stack-vs">{board.vs}</small>
          {side(game.teamB)}
        </div>
      ) : (
        <p>{session.play === 'singles' ? tv.waitingSingles : tv.waiting}</p>
      )}
    </section>
  )
}

function FullStandings({ session }: { session: Session }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="lv-action" onClick={() => setOpen(true)}>
        {copy.fullStandings}
      </button>
      {open && (
        <Sheet title={paddleStack.standings.title} onClose={() => setOpen(false)}>
          <Standings session={session} label={paddleStack.standings.title} />
        </Sheet>
      )}
    </>
  )
}

function Standings({ session, label }: { session: Session; label: string }) {
  if (standings(session).every((r) => r.games === 0)) return <p className="hint">{paddleStack.standings.empty}</p>
  return <StandingsTable session={session} label={label} />
}
