import { useId, useMemo, useRef, useState } from 'react'
import { paddleStack } from '../../config/paddleStack'
import type { Act } from './act'
import { addMatch, addPairs, addPlayers, backInLine, locksOffered, matchesOffered, nextGame } from './engine'
import { FixedMatchDialog } from './FixedMatchDialog'
import { Icon } from './Icon'
import { findPlayer, isSameMatch } from './live/changes'
import { useCarried } from './live/useCarried'
import { Paddle } from './Paddle'
import { parseNames } from './parseNames'
import { MatchMenu, PlayerMenu } from './PlayerMenu'
import { lineEntries, sideLabel, sidesOf, teamLabel, type LineEntry } from './sides'
import type { FixedMatch, Player, Session, Team } from './types'

const { board } = paddleStack

type Open = { side: Player[]; inMatch?: boolean } | { match: FixedMatch }

/** An open menu on a newer board: whose it is, or closed when they are no longer where it found them (T12.5). */
function carryMenu(open: Open | null, from: Session, to: Session): Open | null {
  if (!open) return null
  if ('match' in open) {
    const match = to.matches?.find((m) => isSameMatch(from, open.match, to, m))
    return match ? { match } : null
  }
  const side = open.side.flatMap((was) => {
    const p = findPlayer(from, was.id, to)
    const partner = was.partner && findPlayer(from, was.partner, to)?.id
    return p && p.status === was.status && p.partner === partner ? [p] : []
  })
  return side.length === open.side.length ? { ...open, side } : null
}

/** Up next, who is on a break, and adding players: everything about the line (T10.3b). */
export function LinePanel({ session, act }: { session: Session; act: Act }) {
  const [settingMatch, setSettingMatch] = useState(false)
  const [open, setOpen] = useCarried<Open | null>(session, null, carryMenu)
  const [adding, setAdding] = useState('')
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const id = useId()
  const ids = { add: useId(), first: useId(), second: useId() }
  const heading = useRef<HTMLHeadingElement>(null)
  const roundRobin = session.format === 'round-robin'
  /** Pairs can be locked and unlocked on the board (SPEC §4 "Pair locks"); Round Robin keeps the start's pairs. */
  const locks = locksOffered(session.play, session.format) && !roundRobin
  const pairedRoundRobin = roundRobin && session.players.some((p) => p.partner !== undefined)
  /** Players waiting for a fixed match (T9.6) can't be paired. */
  const inMatch = new Set((session.matches ?? []).flatMap((m) => [...m.teamA, ...m.teamB]))
  /** Who a solo player can pair with: other solo players off court, not in a fixed match. */
  const candidates = (player: Player) =>
    session.players.filter(
      (p) => p.id !== player.id && p.partner === undefined && !inMatch.has(p.id) && (p.status === 'waiting' || p.status === 'out'),
    )
  const played = useMemo(() => {
    const counts = new Map<string, number>()
    for (const g of session.games) {
      if (g.status !== 'scored' && g.status !== 'skipped') continue
      for (const p of [...g.teamA, ...g.teamB]) counts.set(p, (counts.get(p) ?? 0) + 1)
    }
    return counts
  }, [session])
  const countsOf = (side: Player[]) => {
    const [a, b = a] = side.map((p) => played.get(p.id) ?? 0)
    return [a, b]
  }
  const games = (side: Player[]) => {
    const [a, b] = countsOf(side)
    return a === b ? board.games(a) : board.gamesEach(a, b)
  }

  const next = useMemo(() => nextGame(session), [session])
  const entries = lineEntries(session).map((entry, i) => ({ entry, place: i + 1 }))
  const idsOf = (entry: LineEntry) => ('side' in entry ? entry.side.map((p) => p.id) : [...entry.match.teamA, ...entry.match.teamB])
  const goesNext = new Set(next ? [...next.teamA, ...next.teamB] : [])
  const groups = next
    ? [
        { title: board.nextGame, note: board.nextFree, rows: entries.filter(({ entry }) => idsOf(entry).every((p) => goesNext.has(p))) },
        { title: board.afterThat, rows: entries.filter(({ entry }) => !idsOf(entry).every((p) => goesNext.has(p))) },
      ].filter((g) => g.rows.length > 0)
    : [{ title: null, rows: entries }]
  const tone = (p: string) => (next?.teamA.includes(p) ? 'a' : next?.teamB.includes(p) ? 'b' : 'plain')

  const options = (label: string, target: Open) => (
    <button type="button" className="sb-icon-btn sb-row-options" aria-label={label} onClick={() => setOpen(target)}>
      <Icon name="more" />
    </button>
  )
  const row = ({ entry, place }: (typeof entries)[number]) => {
    if ('side' in entry) {
      const { side } = entry
      return (
        <li key={entry.key} className="sb-row">
          <span className="sb-row-place">{place}</span>
          {side.map((p) => (
            <Paddle key={p.id} name={p.name} tone={tone(p.id)} height={36} />
          ))}
          {side.length > 1 ? (
            // Two names need the row's width, so the count goes under them.
            <span className="sb-row-pair">
              <b>{sideLabel(side)}</b>
              <span className="sb-row-games">{games(side)}</span>
            </span>
          ) : (
            <>
              <b>{sideLabel(side)}</b>
              <span className="sb-row-games">{games(side)}</span>
            </>
          )}
          {options(board.playerOptions(side.map((p) => p.name)), { side })}
        </li>
      )
    }
    const [a, b] = [teamLabel(session, entry.match.teamA), teamLabel(session, entry.match.teamB)]
    return (
      <li key={entry.key} className="sb-row">
        <span className="sb-row-place">{place}</span>
        <b>{board.matchEntry(a, b)}</b>
        {options(board.matchOptions(a, b), { match: entry.match })}
      </li>
    )
  }

  const out = sidesOf(
    session,
    session.players.filter((p) => p.status === 'out').map((p) => p.id),
  )
  const placeOf = (side: Player[]) => entries.find(({ entry }) => idsOf(entry).includes(side[0].id))?.place
  const statusOf = (side: Player[]) => {
    if (side[0].status === 'out') return board.restStatus(games(side))
    const [a, b] = countsOf(side)
    const place = placeOf(side) ?? 1
    return a === b ? board.lineStatus(a, place) : board.pairStatus(a, b, place)
  }
  const close = () => setOpen(null)
  const fallbackFocus = () => heading.current

  return (
    <>
      <section className="sb-line" aria-labelledby={`${id}-line`}>
        <h2 id={`${id}-line`} ref={heading} tabIndex={-1} className={next ? 'grouped' : undefined}>
          {board.upNext}
        </h2>
        {session.line.length === 0 ? (
          <p className="hint">{board.lineEmpty}</p>
        ) : (
          groups.map((g, i) => (
            <div key={g.title ?? 'line'} className="sb-line-group">
              {g.title && (
                <div className="sb-line-head">
                  <h3 id={`${id}-${i}`}>{g.title}</h3>
                  {'note' in g && <span>{g.note}</span>}
                </div>
              )}
              <ol aria-labelledby={g.title ? `${id}-${i}` : `${id}-line`}>{g.rows.map(row)}</ol>
            </div>
          ))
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
              act((s, _, idOf) => addMatch(s, teamA.map(idOf) as Team, teamB.map(idOf) as Team))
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
        <section className="sb-line" aria-labelledby={`${id}-out`}>
          <h2 id={`${id}-out`}>{board.onBreak}</h2>
          <ul>
            {out.map((side) => (
              <li key={side[0].id} className="sb-row">
                {side.map((p) => (
                  <Paddle key={p.id} name={p.name} height={36} />
                ))}
                <b>{sideLabel(side)}</b>
                <button
                  type="button"
                  className="sb-outline-btn sb-row-back"
                  aria-label={`${board.backInLine} ${sideLabel(side)}`}
                  onClick={() => act((s, _, idOf) => backInLine(s, idOf(side[0].id)))}
                >
                  {board.backInLine}
                </button>
                {options(board.playerOptions(side.map((p) => p.name)), { side })}
              </li>
            ))}
          </ul>
        </section>
      )}
      {open && 'side' in open && (
        <PlayerMenu
          key={open.side[0].name}
          side={open.side}
          status={statusOf(open.side)}
          partners={locks && !open.inMatch && open.side.length === 1 && open.side[0].status === 'waiting' ? candidates(open.side[0]) : []}
          canUnlock={open.side.length === 2 && !roundRobin && !open.inMatch}
          resting={open.side[0].status === 'out'}
          act={act}
          onClose={close}
          fallbackFocus={fallbackFocus}
        />
      )}
      {open && 'match' in open && (
        <MatchMenu
          session={session}
          match={open.match}
          onSide={(side) => setOpen({ side, inMatch: true })}
          act={act}
          onClose={close}
          fallbackFocus={fallbackFocus}
        />
      )}
    </>
  )
}
