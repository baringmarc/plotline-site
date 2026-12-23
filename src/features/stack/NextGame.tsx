import { useId, useMemo } from 'react'
import { paddleStack } from '../../config/paddleStack'
import { isRoundFormat, nextGame } from './engine'
import { Paddle } from './Paddle'
import { namer } from './sides'
import type { Session } from './types'

const { board } = paddleStack

/** The longest word that fits under a paddle when four stand in a row. */
const FITS_UNDER = 8

/** The next game with its teams when the line settles them, else who is at the front of the line (T10.3a). */
export function NextGame({ session }: { session: Session }) {
  const id = useId()
  const next = useMemo(() => nextGame(session), [session])
  const nameOf = namer(session)
  const roundOn = isRoundFormat(session.format) && session.games.some((g) => g.status === 'playing')
  const paddles = (ids: readonly string[], tone: 'a' | 'b' | 'plain') =>
    ids.map((p) => (
      <span key={p} className="sb-next-player">
        <Paddle name={nameOf(p)} tone={tone} />
        <span>{nameOf(p)}</span>
      </span>
    ))
  const front = session.line.slice(0, session.play === 'singles' ? 2 : 4)
  const shown = next ? [...next.teamA, ...next.teamB] : front
  // Longer names stand beside their paddles, one player to a line, so none is broken in the middle.
  const long = shown.length > 2 && shown.some((p) => nameOf(p).split(/\s+/).some((w) => w.length > FITS_UNDER))
  return (
    <section className={long ? 'sb-next sb-next-long' : 'sb-next'} aria-labelledby={id}>
      <div className="sb-next-head">
        <h2 id={id}>{next ? board.nextGame : board.frontOfLine}</h2>
        {next && <span>{board.nextFree}</span>}
      </div>
      {next ? (
        <div className="sb-next-teams">
          <div>{paddles(next.teamA, 'a')}</div>
          <span>{board.vs}</span>
          <div>{paddles(next.teamB, 'b')}</div>
        </div>
      ) : front.length > 0 ? (
        <div className="sb-next-front">{paddles(front, 'plain')}</div>
      ) : (
        <p>{board.lineEmpty}</p>
      )}
      {roundOn && <p>{board.roundWait}</p>}
    </section>
  )
}
