import { paddleStack } from '../../../config/paddleStack'
import type { MyGame } from './whereIs'

const copy = paddleStack.viewer.games

/** One player's games: their score, who with, who against, and how it went (T10.6a; the recap's too, T10.6b). */
export function MyGamesList({ games }: { games: MyGame[] }) {
  return (
    <ul className="lv-games">
      {games.map((g) => (
        <li key={g.id}>
          {g.score && <b>{`${g.score[0]}–${g.score[1]}`}</b>}
          <span>
            {g.with.length > 0 && <span>{copy.with(g.with.join(' & '))}</span>}
            <span>{copy.against(g.against.join(' & '))}</span>
          </span>
          <em className={g.won ? 'won' : undefined}>{g.won ? copy.won : copy.lost}</em>
        </li>
      ))}
    </ul>
  )
}
