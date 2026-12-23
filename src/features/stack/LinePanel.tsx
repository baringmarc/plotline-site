import { useId, useState } from 'react'
import { paddleStack } from '../../config/paddleStack'
import type { Act } from './act'
import {
  addMatch,
  addPairs,
  addPlayers,
  backInLine,
  cancelMatch,
  lockPair,
  locksOffered,
  matchesOffered,
  removePlayer,
  timeOut,
  unlockPair,
} from './engine'
import { FixedMatchDialog } from './FixedMatchDialog'
import { parseNames } from './parseNames'
import { lineEntries, sideLabel, sidesOf, teamLabel } from './sides'
import type { Player, Session } from './types'

const { board } = paddleStack

/** Up next, who is on a time out, and adding players: everything about the line. */
export function LinePanel({ session, act }: { session: Session; act: Act }) {
  const [settingMatch, setSettingMatch] = useState(false)
  const [adding, setAdding] = useState('')
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const ids = { add: useId(), first: useId(), second: useId() }
  const out = session.players.filter((p) => p.status === 'out')
  const roundRobin = session.format === 'round-robin'
  /** Pairs can be locked and unlocked on the board (SPEC §4 "Pair locks"); Round Robin keeps the start's pairs. */
  const locks = locksOffered(session.play, session.format) && !roundRobin
  const pairedRoundRobin = roundRobin && session.players.some((p) => p.partner !== undefined)
  /** Players waiting for a fixed match (T9.6): no Pair with… for them, and not offered as partners. */
  const inMatch = new Set((session.matches ?? []).flatMap((m) => [...m.teamA, ...m.teamB]))
  /** Who a solo player can pair with: other solo players off court, not in a fixed match. */
  const candidates = (id: string) =>
    session.players.filter(
      (p) => p.id !== id && p.partner === undefined && !inMatch.has(p.id) && (p.status === 'waiting' || p.status === 'out'),
    )
  const label = sideLabel
  /** A side's Time out and Remove, named for the side. */
  const sideButtons = (side: Player[]) => (
    <>
      <button type="button" className="chipbtn" aria-label={`${board.timeOut} ${label(side)}`} onClick={() => act((s) => timeOut(s, side[0].id))}>
        {board.timeOut}
      </button>
      <button type="button" className="chipbtn" aria-label={`${board.remove} ${label(side)}`} onClick={() => act((s) => removePlayer(s, side[0].id))}>
        {board.remove}
      </button>
    </>
  )

  /** A side's buttons: Pair with… on a solo (in the line), Unlock on a pair. */
  const pairControls = (side: Player[], inLine: boolean) => {
    if (side.length === 2) {
      if (roundRobin) return null
      return (
        <button type="button" className="chipbtn" aria-label={`${board.unlock} ${label(side)}`} onClick={() => act((s) => unlockPair(s, side[0].id))}>
          {board.unlock}
        </button>
      )
    }
    const others = candidates(side[0].id)
    if (!locks || !inLine || others.length === 0) return null
    return (
      <select
        className="stack-pair-pick"
        aria-label={board.pairWith(side[0].name)}
        value=""
        onChange={(e) => {
          const other = e.target.value
          if (other) act((s) => lockPair(s, side[0].id, other))
        }}
      >
        <option value="">{board.pairPlaceholder}</option>
        {others.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    )
  }

  return (
    <>
      <section className="stack-line" aria-labelledby="stack-upnext">
        <h2 id="stack-upnext">{board.upNext}</h2>
        {session.line.length === 0 ? (
          <p className="hint">{board.lineEmpty}</p>
        ) : (
          <ol>
            {lineEntries(session).map((entry) => {
              if ('side' in entry) {
                const side = entry.side
                return (
                  <li key={entry.key} className={side.length === 2 ? 'stack-line-pair' : undefined}>
                    <span>{label(side)}</span>
                    {pairControls(side, true)}
                    {sideButtons(side)}
                  </li>
                )
              }
              const { match } = entry
              const [a, b] = [teamLabel(session, match.teamA), teamLabel(session, match.teamB)]
              // Each team's sides (a locked pair as one), team A first, with their own Time out and Remove.
              const sides = [match.teamA, match.teamB].flatMap((t) => sidesOf(session, [...t]))
              return (
                <li key={entry.key} className="stack-line-match">
                  <span>{board.matchEntry(a, b)}</span>
                  <button type="button" className="chipbtn" aria-label={board.matchCancelLabel(a, b)} onClick={() => act((s) => cancelMatch(s, match.teamA[0]))}>
                    {board.matchCancel}
                  </button>
                  <div className="stack-match-members">
                    {sides.map((side) => (
                      <div className="stack-match-member" key={side[0].id}>
                        <b>{label(side)}</b>
                        {sideButtons(side)}
                      </div>
                    ))}
                  </div>
                </li>
              )
            })}
          </ol>
        )}
        {matchesOffered(session.format) && (
          <div className="stack-match-open">
            <button type="button" className="chipbtn" onClick={() => setSettingMatch(true)}>
              {board.matchButton}
            </button>
          </div>
        )}
        {settingMatch && (
          <FixedMatchDialog
            session={session}
            onCreate={(teamA, teamB) => {
              setSettingMatch(false)
              act((s) => addMatch(s, teamA, teamB))
            }}
            onClose={() => setSettingMatch(false)}
          />
        )}
        {pairedRoundRobin ? (
          <form
            className="stack-add stack-add-pair"
            aria-labelledby={ids.add}
            onSubmit={(e) => {
              e.preventDefault()
              const [a, b] = [first.trim(), second.trim()]
              if (!a || !b) return
              act((s) => addPairs(s, [[a, b]]))
              setFirst('')
              setSecond('')
            }}
          >
            <p className="stack-add-pair-title" id={ids.add}>
              {board.addPairLabel}
            </p>
            <label htmlFor={ids.first}>{board.addPairFirst}</label>
            <input id={ids.first} type="text" value={first} onChange={(e) => setFirst(e.target.value)} />
            <label htmlFor={ids.second}>{board.addPairSecond}</label>
            <div>
              <input id={ids.second} type="text" value={second} onChange={(e) => setSecond(e.target.value)} />
              <button type="submit" className="btn dark">
                {board.addPairSubmit}
              </button>
            </div>
          </form>
        ) : (
          <form
            className="stack-add"
            onSubmit={(e) => {
              e.preventDefault()
              const list = parseNames(adding)
              if (list.length) act((s) => addPlayers(s, list))
              setAdding('')
            }}
          >
            <label htmlFor={ids.add}>{board.addLabel}</label>
            <div>
              <input id={ids.add} type="text" value={adding} onChange={(e) => setAdding(e.target.value)} />
              <button type="submit" className="btn dark">
                {board.addSubmit}
              </button>
            </div>
          </form>
        )}
      </section>
      {out.length > 0 && (
        <div className="stack-out">
          <p>{board.onBreak}</p>
          <ul>
            {sidesOf(
              session,
              out.map((p) => p.id),
            ).map((side) => (
              <li key={side[0].id} className={side.length === 2 ? 'stack-line-pair' : undefined}>
                <span>{label(side)}</span>
                {pairControls(side, false)}
                <button
                  type="button"
                  className="chipbtn"
                  aria-label={`${board.backInLine} ${label(side)}`}
                  onClick={() => act((s) => backInLine(s, side[0].id))}
                >
                  {board.backInLine}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
