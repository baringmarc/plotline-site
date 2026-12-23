import { useId } from 'react'
import { paddleStack } from '../../config/paddleStack'
import type { Act } from './act'
import { CourtCard } from './CourtCard'
import { closeLastCourt, MAX_COURTS, MIN_COURTS, scoringOf, setCourts } from './engine'
import { LinePanel } from './LinePanel'
import { NextGame } from './NextGame'
import type { ScoreTarget } from './score'
import { ShareableStandings } from './StandingsPanel'
import type { Session } from './types'

const { board } = paddleStack

interface BoardProps {
  session: Session
  now: number
  target: ScoreTarget
  onTarget: (target: ScoreTarget) => void
  act: Act
}

/** The running session (T10.3a): the courts, the next game, how many courts, then the line and the standings. */
export function Board({ session, now, target, onTarget, act }: BoardProps) {
  const id = useId()
  const last = session.courts
  const closing = session.closing === true
  const atMax = last >= MAX_COURTS
  const playing = session.games.filter((g) => g.status === 'playing')
  return (
    <>
      {playing.length > 0 && <p className="sb-tip">{scoringOf(session) === 'winner' ? board.tapWinnerOnly : board.tapWinner}</p>}
      <div className="sb-courts">
        {Array.from({ length: session.courts }, (_, i) => i + 1).map((n) => (
          <CourtCard
            key={n}
            number={n}
            game={playing.find((g) => g.court === n)}
            session={session}
            now={now}
            target={target}
            onTarget={onTarget}
            act={act}
          />
        ))}
      </div>
      <NextGame session={session} />
      <div className="sb-courts-row">
        <span>{board.courtsOpen(session.courts)}</span>
        <button
          type="button"
          className="sb-soft-btn"
          aria-describedby={closing ? `${id}-closing` : undefined}
          disabled={last <= MIN_COURTS || closing}
          onClick={() => act(closeLastCourt)}
        >
          {board.closeCourt(last)}
        </button>
        <button
          type="button"
          className="sb-soft-btn"
          aria-describedby={atMax ? `${id}-max` : undefined}
          disabled={atMax}
          onClick={() => act((s) => setCourts(s, s.courts + 1))}
        >
          {board.addCourt}
        </button>
        {atMax && (
          <p className="hint" id={`${id}-max`}>
            {board.courtsMax}
          </p>
        )}
        {closing && (
          <p className="hint" id={`${id}-closing`}>
            {board.courtClosingHint(last)}
          </p>
        )}
      </div>
      <LinePanel session={session} act={act} />
      <section className="stack-standings" aria-labelledby={`${id}-standings`}>
        <h2 id={`${id}-standings`}>{paddleStack.standings.title}</h2>
        <ShareableStandings session={session} label={paddleStack.standings.title} />
      </section>
    </>
  )
}
