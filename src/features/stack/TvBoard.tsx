import QrCreator from 'qr-creator'
import { useEffect, useMemo, useRef, type CSSProperties } from 'react'
import { paddleStack } from '../../config/paddleStack'
import { CourtLines } from './CourtLines'
import { isRoundFormat, nextGame } from './engine'
import { minutesOnCourt } from './gameTime'
import { venueLogoUrl } from './live/handoff'
import { joinUrl, shortJoinLink } from './live/joinLink'
import type { LiveVenue } from './live/liveKey'
import { Paddle } from './Paddle'
import { namer, teamLabel } from './sides'
import { courtTone, lastResult, nameWraps, teamStreak, tvColumns } from './tvInfo'
import type { Game, Session, Team } from './types'

const { board, tv } = paddleStack

/** The join QR and short link in the bottom band (T6.6). Dark on white so phones read it in either theme. */
function JoinQr({ code }: { code: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (canvas.current) QrCreator.render({ text: joinUrl(code), size: 300, ecLevel: 'M', quiet: 2, fill: '#000', background: '#fff' }, canvas.current)
  }, [code])
  return (
    <div className="stack-tv-qr has-code">
      <div>
        <p className="stack-tv-qr-title">{tv.join.title}</p>
        <p className="stack-tv-qr-link">{shortJoinLink(code)}</p>
      </div>
      <canvas ref={canvas} width={300} height={300} aria-label={tv.join.qrLabel} />
    </div>
  )
}

/** What the CSS sizes a name from: its longest line at 1 to 4 lines (`--w1` … `--w4`). */
const wraps = (name: string) => Object.fromEntries(nameWraps(name).map((longest, i) => [`--w${i + 1}`, longest])) as CSSProperties

/** A court from above with the names in their service boxes, as large as they fit (T10.5). */
function TvCourt({ number, game, session, now }: { number: number; game: Game | undefined; session: Session; now?: number }) {
  const nameOf = namer(session)
  const singles = session.play === 'singles'
  const last = lastResult(session, number)
  const minutes = game && now !== undefined ? minutesOnCourt(game, now) : null
  const side = (team: Team) => {
    const streak = teamStreak(session, team)
    const [first, second] = team.map((id) => {
      return (
        <span key={id} className="stack-tv-name" aria-hidden="true" style={wraps(nameOf(id))}>
          {nameOf(id)}
        </span>
      )
    })
    return (
      <div className={`stack-tv-side${singles ? ' singles' : ''}${streak >= 2 ? ' streak' : ''}`}>
        {first}
        {streak >= 2 && <span className="stack-tv-streak">{tv.streak(streak)}</span>}
        {second}
      </div>
    )
  }
  return (
    <section className={`stack-tv-court tone-${courtTone(number)}${game ? '' : ' empty'}`} aria-label={`${tv.court} ${number}`}>
      <div className="stack-tv-band">
        <h2>
          {tv.court} {number}
        </h2>
        {last && <span className="stack-tv-last">{tv.lastGame(last.high, last.low)}</span>}
        {minutes !== null && <span className="stack-tv-time">{minutes < 1 ? board.justStarted : board.minutes(minutes)}</span>}
      </div>
      <div className="stack-tv-pitch">
        <CourtLines singles={singles} />
        {game ? (
          <>
            {/* The teams as one sentence: the names below are drawn apart, each in its box. */}
            <p className="sr-only">{`${teamLabel(session, game.teamA)} ${tv.vs} ${teamLabel(session, game.teamB)}`}</p>
            {side(game.teamA)}
            {side(game.teamB)}
          </>
        ) : (
          <p className="stack-tv-waiting">{singles ? tv.waitingSingles : tv.waiting}</p>
        )}
      </div>
    </section>
  )
}

/**
 * The big-screen view for a TV or tablet facing the courts: no controls but Exit (or Escape).
 * The courts are drawn as on the organizer's board and fill the screen; the next game is in the band below (T10.5).
 */
export function TvBoard({
  session,
  nowOn,
  onExit,
  joinCode,
  now,
  venue,
}: {
  session: Session
  nowOn: number | null
  onExit: () => void
  /** The live stack's code while this device is live (T6.6): the bottom band shows its join QR and short link. */
  joinCode?: string | null
  /** Epoch ms, for the minutes on court (T10.5). */
  now?: number
  /** The venue that handed the stack over (T6.3), beside the title. */
  venue?: LiveVenue
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onExit()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onExit])

  const nameOf = namer(session)
  const next = useMemo(() => nextGame(session), [session])
  const perCourt = session.play === 'singles' ? 2 : 4
  const front = session.line.slice(0, perCourt)
  const upNext = next ? [...next.teamA, ...next.teamB] : front
  // In Americano and Mexicano each round picks its own players, so the line doesn't say who comes after.
  const then = isRoundFormat(session.format) ? [] : session.line.filter((id) => !upNext.includes(id)).slice(0, perCourt)
  const onBreak = session.players.filter((p) => p.status === 'out')
  const formatLabel = paddleStack.formats.find((f) => f.id === session.format)?.label ?? ''
  const playLabel = paddleStack.start.plays.find((p) => p.id === session.play)?.label ?? ''
  const { wide, tall } = tvColumns(session.courts)

  const paddles = (ids: readonly string[], tone: 'a' | 'b' | 'plain') => (
    <ul>
      {ids.map((id) => (
        <li key={id} style={wraps(nameOf(id))}>
          <Paddle name={nameOf(id)} tone={tone} />
          <span>{nameOf(id)}</span>
        </li>
      ))}
    </ul>
  )

  return (
    <div className="stack-tv">
      <header className="stack-tv-head">
        <div className="stack-tv-logo">
          <img src="/logo.svg" alt="" />
          <span>{tv.brand}</span>
        </div>
        <div className="stack-tv-heading">
          {session.title && <h1 className="stack-tv-title">{session.title}</h1>}
          {venue && (
            <p className="stack-tv-venue">
              {venue.logoPath && <img src={venueLogoUrl(venue.logoPath)} alt="" />}
              <span>{venue.name}</span>
            </p>
          )}
        </div>
        <div className="stack-tv-banner-slot">
          {nowOn !== null && (
            <p className="stack-tv-banner" key={`${nowOn}-${session.games.length}`}>
              {tv.nowOn} {nowOn}
            </p>
          )}
        </div>
      </header>
      <div className="stack-tv-courts" style={{ '--wide': wide, '--tall': tall } as CSSProperties}>
        {Array.from({ length: session.courts }, (_, i) => i + 1).map((n) => (
          <TvCourt key={n} number={n} game={session.games.find((g) => g.status === 'playing' && g.court === n)} session={session} now={now} />
        ))}
      </div>
      <div className="stack-tv-bottom">
        <div className="stack-tv-bottom-main">
          <section className="stack-tv-next" aria-label={tv.upNext}>
            <div>
              <h2>{next ? board.nextGame : tv.upNext}</h2>
              <p>{upNext.length === 0 ? tv.lineEmpty : next ? tv.getReady : tv.frontOfLine}</p>
            </div>
            {next ? (
              <div className="stack-tv-next-teams" style={{ '--n': upNext.length } as CSSProperties}>
                {paddles(next.teamA, 'a')}
                <span>{tv.vs}</span>
                {paddles(next.teamB, 'b')}
              </div>
            ) : (
              front.length > 0 && <div className="stack-tv-next-teams" style={{ '--n': front.length } as CSSProperties}>{paddles(front, 'plain')}</div>
            )}
          </section>
          {then.length > 0 && (
            <section className="stack-tv-then" aria-label={tv.then}>
              <h2>{tv.then}</h2>
              <p>{then.map(nameOf).join(', ')}</p>
            </section>
          )}
          {onBreak.length > 0 && (
            <p className="stack-tv-break">
              {tv.onBreak} {onBreak.map((p) => p.name).join(', ')}
            </p>
          )}
        </div>
        {joinCode ? <JoinQr code={joinCode} /> : <div className="stack-tv-qr" aria-hidden="true" />}
      </div>
      <footer className="stack-tv-foot">
        <span>{tv.footer}</span>
        <span className="stack-tv-meta">{[formatLabel, playLabel].filter(Boolean).join(' · ')}</span>
        <button type="button" className="chipbtn" onClick={onExit}>
          {tv.exit}
        </button>
      </footer>
    </div>
  )
}
