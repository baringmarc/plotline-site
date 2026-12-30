import { paddleStack } from '../../../config/paddleStack'
import { playerStats, someNames } from '../recapData'
import type { Session } from '../types'

const { myStats: copy, recap } = paddleStack

/** One player's average points, best partner and best win streak (T12.3); one with nothing to say is left out. */
export function MyStats({ session, playerId }: { session: Session; playerId: string }) {
  const { average, partner, streak } = playerStats(session, playerId)
  const stats: [label: string, value: string][] = []
  if (average) stats.push([copy.average, copy.averageOf(average.scored, average.givenUp)])
  if (partner) stats.push([copy.partner, copy.together(someNames(partner.names), partner.wins, partner.losses)])
  if (streak !== null) stats.push([copy.streak, recap.inARow(streak)])
  if (stats.length === 0) return null
  return (
    <dl className="lv-stats">
      {stats.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
