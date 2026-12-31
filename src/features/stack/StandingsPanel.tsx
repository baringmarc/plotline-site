import { paddleStack } from '../../config/paddleStack'
import { recentResults, scoringOf, standings, winPercent } from './engine'
import { Icon } from './Icon'
import { findPlayer } from './live/changes'
import { useCarried } from './live/useCarried'
import { ShareCardDialog } from './shareCards/ShareCardDialog'
import type { Session } from './types'

const { standings: copy, share } = paddleStack

/** The open card on a newer board (T12.5): still that player's, also when they have left. */
const carryCard = (card: string | null | undefined, from: Session, to: Session) => {
  if (!card) return card
  const name = (s: Session) => s.players.find((p) => p.id === card)?.name
  return name(from) === name(to) ? card : findPlayer(from, card, to)?.id
}

/** The standings (T10.3b): a player's name opens their card, "Share standings" the group's (T8.7). */
export function ShareableStandings({ session, label }: { session: Session; label: string }) {
  // undefined: closed; null: the group card; a player id: that player's card.
  const [card, setCard] = useCarried<string | null | undefined>(session, undefined, carryCard)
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
      {card !== undefined && <ShareCardDialog session={session} playerId={card ?? undefined} onClose={() => setCard(undefined)} />}
    </>
  )
}

/**
 * The places, last games and records. With `onCard` a name opens that player's card; a player's phone has names only (T10.6a).
 * Win % (T12.2) is here twice, under W–L and as a column; stack.css shows the one the table has room for.
 */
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
            <th scope="col">
              {copy.record}
              <span className="st-rate-under" aria-hidden="true">
                {copy.winRate}
              </span>
            </th>
            <th scope="col" className="st-rate-col">
              {copy.winRate}
            </th>
            {points && <th scope="col">{copy.diff}</th>}
          </tr>
        </thead>
        <tbody>
          {standings(session).map((r) => {
            const diff = r.pointsFor - r.pointsAgainst
            const recent = recentResults(session, r.playerId)
            const rate = copy.percent(winPercent(r))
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
                  <span className="st-rate-under">
                    <span className="sr-only">{copy.winRate} </span>
                    {rate}
                  </span>
                </td>
                <td className="st-rate-col">{rate}</td>
                {points && <td>{diff > 0 ? `+${diff}` : diff < 0 ? `−${-diff}` : 0}</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
