import { useCallback, useState } from 'react'
import { paddleStack } from '../../config/paddleStack'
import { scoringOf, standings } from './engine'
import { ShareCardDialog } from './shareCards/ShareCardDialog'
import type { Session } from './types'

/** The standings with "Share card" on each row and "Share standings" under them; both open the card preview (T8.7). */
export function ShareableStandings({ session, label }: { session: Session; label: string }) {
  // undefined: closed; null: the group card; a player id: that player's card.
  const [card, setCard] = useState<string | null | undefined>(undefined)
  const close = useCallback(() => setCard(undefined), [])
  return (
    <>
      <StandingsTable session={session} label={label} onCard={setCard} />
      <ShareBox session={session} onOpen={() => setCard(null)} />
      {card !== undefined && <ShareCardDialog session={session} playerId={card ?? undefined} onClose={close} />}
    </>
  )
}

function StandingsTable({ session, label, onCard }: { session: Session; label: string; onCard: (playerId: string) => void }) {
  const rows = standings(session)
  // Winner only (T9.3): no points, so no +/− column.
  const points = scoringOf(session) === 'points'
  const s = paddleStack.standings
  if (rows.every((r) => r.games === 0)) return <p className="hint">{s.empty}</p>
  return (
    <div className="stack-table">
      <table aria-label={label}>
        <thead>
          <tr>
            <th scope="col">{s.place}</th>
            <th scope="col">{s.player}</th>
            <th scope="col">{s.wins}</th>
            <th scope="col">{s.losses}</th>
            {points && <th scope="col">{s.diff}</th>}
            <th scope="col">
              <span className="sr-only">{paddleStack.share.cardButton}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const diff = r.pointsFor - r.pointsAgainst
            return (
              <tr key={r.playerId}>
                <td>{r.place}</td>
                <td>{r.name}</td>
                <td>{r.wins}</td>
                <td>{r.losses}</td>
                {points && <td>{diff > 0 ? `+${diff}` : diff}</td>}
                <td>
                  <button
                    type="button"
                    className="stack-card-btn"
                    aria-label={paddleStack.share.cardButtonFor(r.name)}
                    onClick={() => onCard(r.playerId)}
                  >
                    {paddleStack.share.cardButton}
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** "Share standings": opens the group card's preview (T5.5, T8.7). Enabled once a game is scored. */
function ShareBox({ session, onOpen }: { session: Session; onOpen: () => void }) {
  const scored = session.games.some((g) => g.status === 'scored')
  return (
    <div className="stack-share">
      <div>
        <button type="button" className="btn main" disabled={!scored} onClick={onOpen}>
          {paddleStack.share.button}
        </button>
      </div>
    </div>
  )
}
