import { useCallback, useState } from 'react'
import { paddleStack } from '../../config/paddleStack'
import { recentResults, scoringOf, standings } from './engine'
import { Icon } from './Icon'
import { ShareCardDialog } from './shareCards/ShareCardDialog'
import type { Session } from './types'

const { standings: copy, share } = paddleStack

/** The standings (T10.3b): a player's name opens their card, "Share standings" the group's (T8.7). */
export function ShareableStandings({ session, label }: { session: Session; label: string }) {
  // undefined: closed; null: the group card; a player id: that player's card.
  const [card, setCard] = useState<string | null | undefined>(undefined)
  const close = useCallback(() => setCard(undefined), [])
  const scored = session.games.some((g) => g.status === 'scored')
  return (
    <>
      <div className="sb-share-row">
        <p>{scored ? copy.tip : copy.empty}</p>
        <button type="button" className="sb-share-btn" disabled={!scored} onClick={() => setCard(null)}>
          <Icon name="share" size={18} />
          {share.button}
        </button>
      </div>
      {scored && <StandingsTable session={session} label={label} onCard={setCard} />}
      {card !== undefined && <ShareCardDialog session={session} playerId={card ?? undefined} onClose={close} />}
    </>
  )
}

/** The places, last games and records. With `onCard` a name opens that player's card; a player's phone has names only (T10.6a). */
export function StandingsTable({ session, label, onCard }: { session: Session; label: string; onCard?: (playerId: string) => void }) {
  // Winner only (T9.3): no points, so no +/− column.
  const points = scoringOf(session) === 'points'
  return (
    <div className="sb-table">
      <table aria-label={label}>
        <thead>
          <tr>
            <th scope="col">{copy.place}</th>
            <th scope="col">{copy.player}</th>
            <th scope="col">{copy.last}</th>
            <th scope="col">{copy.record}</th>
            {points && <th scope="col">{copy.diff}</th>}
          </tr>
        </thead>
        <tbody>
          {standings(session).map((r) => {
            const diff = r.pointsFor - r.pointsAgainst
            const recent = recentResults(session, r.playerId)
            return (
              <tr key={r.playerId} className={r.place <= 3 ? 'top' : undefined}>
                <td>{r.place}</td>
                <td>
                  {onCard ? (
                    <button type="button" aria-label={share.cardButtonFor(r.name)} onClick={() => onCard(r.playerId)}>
                      {r.name}
                    </button>
                  ) : (
                    <span>{r.name}</span>
                  )}
                </td>
                <td>
                  <span className="sb-dots" aria-hidden="true">
                    {recent.map((x, i) => (
                      <i key={i} className={x === 'W' ? 'won' : undefined} />
                    ))}
                  </span>
                  <span className="sr-only">{copy.recent(recent)}</span>
                </td>
                <td>
                  {r.wins}–{r.losses}
                </td>
                {points && <td>{diff > 0 ? `+${diff}` : diff < 0 ? `−${-diff}` : 0}</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
