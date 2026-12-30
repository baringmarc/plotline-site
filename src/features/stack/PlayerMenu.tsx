import { useState } from 'react'
import { paddleStack } from '../../config/paddleStack'
import type { Act } from './act'
import { cancelMatch, lockPair, removePlayer, timeOut, unlockPair } from './engine'
import { MenuItem } from './MenuItem'
import { Paddle } from './Paddle'
import { Sheet } from './Sheet'
import { sideLabel, sidesOf, teamLabel } from './sides'
import type { FixedMatch, Player, Session } from './types'

const { board } = paddleStack

interface PlayerMenuProps {
  /** The player, or the locked pair. */
  side: Player[]
  /** "6 games played, 3 in line". */
  status: string
  /** Who a solo can pair with; empty when pairs aren't offered. */
  partners: Player[]
  canUnlock: boolean
  /** On a break already: no "Take a break". */
  resting?: boolean
  act: Act
  onClose: () => void
  fallbackFocus: () => HTMLElement | null
}

/** What can be done with someone off court (T10.3b). Leaving asks nothing: the message has Undo. */
export function PlayerMenu({ side, status, partners, canUnlock, resting, act, onClose, fallbackFocus }: PlayerMenuProps) {
  const [picking, setPicking] = useState(false)
  const names = sideLabel(side)
  const id = side[0].id
  const run = (...args: Parameters<Act>) => {
    onClose()
    act(...args)
  }
  return (
    <Sheet title={names} onClose={onClose} fallbackFocus={fallbackFocus} lead={<Paddle name={side[0].name} height={46} />} note={status}>
      {picking ? (
        <div className="sb-who">
          <p>{board.pairWho}</p>
          {partners.map((p, i) => (
            <button key={p.id} type="button" className="sb-outline-btn" autoFocus={i === 0} onClick={() => run((s, _, idOf) => lockPair(s, idOf(id), idOf(p.id)))}>
              {p.name}
            </button>
          ))}
        </div>
      ) : (
        <div className="sb-menu">
          {partners.length > 0 && <MenuItem icon="pair" label={board.pair} hint={board.pairHint} onClick={() => setPicking(true)} />}
          {canUnlock && <MenuItem icon="pair" label={board.unlock} hint={board.unlockHint} onClick={() => run((s, _, idOf) => unlockPair(s, idOf(id)))} />}
          {!resting && (
            <MenuItem icon="pause" label={board.takeBreak} hint={board.takeBreakHint} onClick={() => run((s, _, idOf) => timeOut(s, idOf(id)), board.breakDone(side.map((p) => p.name)))} />
          )}
          <MenuItem icon="close" label={board.leaves} hint={board.leavesHint} warn onClick={() => run((s, _, idOf) => removePlayer(s, idOf(id)), board.leftDone(side.map((p) => p.name)))} />
        </div>
      )}
    </Sheet>
  )
}

interface MatchMenuProps {
  session: Session
  match: FixedMatch
  /** Opens a side's own menu. */
  onSide: (side: Player[]) => void
  act: Act
  onClose: () => void
  fallbackFocus: () => HTMLElement | null
}

/** A waiting fixed match (T9.6): cancel it, or open one of its players. */
export function MatchMenu({ session, match, onSide, act, onClose, fallbackFocus }: MatchMenuProps) {
  const sides = [match.teamA, match.teamB].flatMap((t) => sidesOf(session, [...t]))
  return (
    <Sheet title={board.matchEntry(teamLabel(session, match.teamA), teamLabel(session, match.teamB))} onClose={onClose} fallbackFocus={fallbackFocus}>
      <div className="sb-menu">
        <MenuItem
          icon="close"
          label={board.matchCancel}
          hint={board.matchCancelHint}
          onClick={() => {
            onClose()
            act((s, _, idOf) => cancelMatch(s, idOf(match.teamA[0])))
          }}
        />
      </div>
      <div className="sb-who">
        {sides.map((side) => (
          <button key={side[0].id} type="button" className="sb-outline-btn" onClick={() => onSide(side)}>
            {sideLabel(side)}
          </button>
        ))}
      </div>
    </Sheet>
  )
}
