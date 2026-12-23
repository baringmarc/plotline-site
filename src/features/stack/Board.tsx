import { useId } from 'react'
import { paddleStack } from '../../config/paddleStack'
import type { Act } from './act'
import { CourtCard } from './CourtCard'
import { closeLastCourt, MAX_COURTS, MIN_COURTS, scoringOf, setCourts } from './engine'
import { LinePanel } from './LinePanel'
import { NextGame } from './NextGame'
import type { ScoreTarget } from './score'
import { ShareableStandings } from './StandingsPanel'
import { Tabs } from './Tabs'
import type { Session } from './types'
import { useWide } from './useWide'

const { board } = paddleStack

/** What a phone shows, one at a time. */
export type BoardTab = 'courts' | 'line' | 'standings'

interface BoardProps {
  session: Session
  now: number
  target: ScoreTarget
  onTarget: (target: ScoreTarget) => void
  act: Act
  /** The open tab, kept by the page so TV mode comes back to it. */
  tab: BoardTab
  onTab: (tab: BoardTab) => void
}

/**
 * The running session: the courts (T10.3a), the next game, how many courts, the line and the standings. On a phone one
 * tab at a time; on a wide screen everything at once, in two columns (T10.3b).
 */
export function Board({ session, now, target, onTarget, act, tab, onTab }: BoardProps) {
  const id = useId()
  const wide = useWide()
  const last = session.courts
  const closing = session.closing === true
  const atMax = last >= MAX_COURTS
  const playing = session.games.filter((g) => g.status === 'playing')
  const courts = (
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
    </>
  )
  const row = (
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
  )
  const next = <NextGame session={session} />
  return (
    <Tabs
      label={board.tabs.label}
      wide={wide}
      open={tab}
      onOpen={(to) => {
        onTab(to)
        document.documentElement.scrollTop = 0
      }}
      tabs={[
        {
          id: 'courts',
          label: board.tabs.courts,
          panel: (
            <>
              {courts}
              {!wide && next}
              {row}
            </>
          ),
        },
        {
          id: 'line',
          label: board.tabs.line(session.line.length),
          panel: (
            <>
              {wide && next}
              <LinePanel session={session} act={act} />
            </>
          ),
        },
        {
          id: 'standings',
          label: board.tabs.standings,
          panel: (
            <section className="sb-standings" aria-labelledby={`${id}-standings`}>
              <h2 id={`${id}-standings`}>{paddleStack.standings.title}</h2>
              <ShareableStandings session={session} label={paddleStack.standings.title} />
            </section>
          ),
        },
      ]}
    />
  )
}
