import { Fragment, useId, useRef } from 'react'
import { paddleStack } from '../../config/paddleStack'
import { CourtLines } from './CourtLines'
import { canClose, closeCourt, isClosing, keepCourt, recordScore, recordWinner, replacePlayer, scoringOf, skipGame } from './engine'
import { minutesOnCourt } from './gameTime'
import { Icon } from './Icon'
import { findPlayer, isSameGame } from './live/changes'
import { useCarried } from './live/useCarried'
import { MenuItem } from './MenuItem'
import { ReplaceDialog } from './ReplaceDialog'
import type { ScoreTarget } from './score'
import { ScoreSheet } from './ScoreSheet'
import { Sheet } from './Sheet'
import { namer, sideLabel, sidesOf, teamLabel } from './sides'
import { courtTone, teamStreak } from './tvInfo'
import type { Act } from './act'
import type { Game, Player, Session, Team } from './types'

const { board, tv } = paddleStack

/** A name's size on the court, so a long one still fits its service box. */
const nameSize = (name: string) => {
  const length = Array.from(name).length
  return length > 18 ? 'xs' : length > 12 ? 's' : length > 8 ? 'm' : 'l'
}

type Open = { what: 'score'; side: 'A' | 'B' } | { what: 'menu' } | { what: 'who' } | { what: 'replace'; side: Player[] }

interface CourtCardProps {
  number: number
  game: Game | undefined
  session: Session
  /** Epoch ms, for the minutes on court. */
  now: number
  target: ScoreTarget
  onTarget: (target: ScoreTarget) => void
  act: Act
  /** Where focus goes when the court closed and its card, with the button that opened its menu, is gone. */
  focusWhenGone?: () => HTMLElement | null
}

/**
 * One court, drawn as a court (T10.3a): tap the side that won to score the game; everything else is in its menu.
 */
export function CourtCard({ number, game, session, now, target, onTarget, act, focusWhenGone }: CourtCardProps) {
  // Another game on this court (a result, or an undo; T10.2): whatever was open was for the last one. So is a Replace
  // for a player another host replaced (T12.5).
  const [open, setOpen] = useCarried<Open | null>(session, null, (was, from, to) => {
    const before = from.games.find((g) => g.court === number && g.status === 'playing')
    if (!was || (before ? !game || !isSameGame(from, before, to, game) : game)) return null
    if (was.what !== 'replace') return was
    const side = was.side.flatMap((p) => findPlayer(from, p.id, to) ?? [])
    const on = game ? [...game.teamA, ...game.teamB] : []
    return side.length === was.side.length && side.every((p) => on.includes(p.id)) ? { ...was, side } : null
  })
  const id = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const nameOf = namer(session)
  const winnerOnly = scoringOf(session) === 'winner'
  const closing = isClosing(session, number)
  const closable = canClose(session, number)
  const minutes = game ? minutesOnCourt(game, now) : null

  const close = () => setOpen(null)
  const focusHeading = () => heading.current ?? focusWhenGone?.() ?? null

  const sideWon = (side: 'A' | 'B') => {
    if (!game) return
    if (!winnerOnly) return setOpen({ what: 'score', side })
    act((s, at, idOf) => recordWinner(s, idOf(game.id), side, at), board.teamWon(teamLabel(session, side === 'A' ? game.teamA : game.teamB)))
  }

  const streaks = game ? { A: teamStreak(session, game.teamA), B: teamStreak(session, game.teamB) } : { A: 0, B: 0 }
  const side = (which: 'A' | 'B', team: Team) => (
    <button
      type="button"
      className="sb-side"
      aria-label={board.sideWon(teamLabel(session, team), number)}
      aria-describedby={streaks[which] >= 2 ? `${id}-${which}` : undefined}
      onClick={() => sideWon(which)}
    >
      {team.map((p, i) => (
        <Fragment key={p}>
          {i > 0 && ' '}
          <span className={`sb-name ${nameSize(nameOf(p))}`}>
            <span>{nameOf(p)}</span>
          </span>
        </Fragment>
      ))}
    </button>
  )

  return (
    <section className={`sb-court tone-${courtTone(number)}${game ? '' : ' free'}`} aria-labelledby={`${id}-title`}>
      <div className="sb-court-head">
        <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>
          {board.court} {number}
        </h2>
        {closing && <span className="sb-court-closing">{board.courtClosing}</span>}
        {minutes !== null && <span className="sb-court-time">{minutes < 1 ? board.justStarted : board.minutes(minutes)}</span>}
        {(game || closable) && (
          <button type="button" className="sb-icon-btn" aria-label={board.courtOptions(number)} onClick={() => setOpen({ what: 'menu' })}>
            <Icon name="more" />
          </button>
        )}
      </div>
      <div className="sb-pitch">
        <CourtLines singles={session.play === 'singles'} />
        {game ? (
          <div className={session.play === 'singles' ? 'sb-sides singles' : 'sb-sides'}>
            {side('A', game.teamA)}
            {side('B', game.teamB)}
          </div>
        ) : (
          <p className="sb-court-waiting">{session.play === 'singles' ? board.waitingSingles : board.waiting}</p>
        )}
      </div>
      {(streaks.A >= 2 || streaks.B >= 2) && (
        <div className="sb-streaks">
          {(['A', 'B'] as const).map((which) => (
            <span key={which}>{streaks[which] >= 2 && <span id={`${id}-${which}`}>{tv.streak(streaks[which])}</span>}</span>
          ))}
        </div>
      )}

      {game && open?.what === 'score' && (
        <ScoreSheet
          court={number}
          names={{ A: game.teamA.map(nameOf), B: game.teamB.map(nameOf) }}
          tapped={open.side}
          target={target}
          onTarget={onTarget}
          onScore={(a, b) => {
            close()
            const won = teamLabel(session, a > b ? game.teamA : game.teamB)
            act((s, at, idOf) => recordScore(s, idOf(game.id), a, b, at), board.score.won(won, Math.max(a, b), Math.min(a, b)))
          }}
          onNone={() => {
            close()
            act((s, _, idOf) => skipGame(s, idOf(game.id)), board.score.noneDone(number))
          }}
          onClose={close}
          fallbackFocus={focusHeading}
        />
      )}
      {(open?.what === 'menu' || open?.what === 'who') && (
        <Sheet title={board.courtMenu(number)} onClose={close} fallbackFocus={focusHeading}>
          {game && open.what === 'who' ? (
            <div className="sb-who">
              <p>{board.replaceWho}</p>
              {[game.teamA, game.teamB].flatMap((team) => sidesOf(session, team)).map((side, i) => (
                <button key={side[0].id} type="button" className="sb-outline-btn" autoFocus={i === 0} onClick={() => setOpen({ what: 'replace', side })}>
                  {sideLabel(side)}
                </button>
              ))}
            </div>
          ) : (
            <div className="sb-menu">
              {game && (
                <>
                  <MenuItem icon="swap" label={board.replaceOpen} hint={board.replaceOpenHint} onClick={() => setOpen({ what: 'who' })} />
                  <MenuItem
                    icon="close"
                    label={board.score.none}
                    hint={board.score.noneHint}
                    onClick={() => {
                      close()
                      act((s, _, idOf) => skipGame(s, idOf(game.id)), board.score.noneDone(number))
                    }}
                  />
                </>
              )}
              {closing && (
              <MenuItem
                icon="court"
                label={board.keepCourt}
                hint={board.keepCourtHint}
                onClick={() => {
                  close()
                  act((s) => keepCourt(s, number))
                }}
              />
              )}
              {closable && (
              <MenuItem
                icon="court"
                label={board.closeCourt(number)}
                hint={game ? board.closeCourtHint : undefined}
                onClick={() => {
                  close()
                  act((s) => closeCourt(s, number))
                }}
              />
              )}
            </div>
          )}
        </Sheet>
      )}
      {game && open?.what === 'replace' && (
        <ReplaceDialog
          session={session}
          gameId={game.id}
          outId={open.side[0].id}
          outNames={open.side.map((p) => p.name)}
          onReplace={(inId, to) => {
            close()
            act((s, _, idOf) => replacePlayer(s, idOf(game.id), idOf(open.side[0].id), inId && idOf(inId), to))
          }}
          onClose={close}
          fallbackFocus={focusHeading}
        />
      )}
    </section>
  )
}
