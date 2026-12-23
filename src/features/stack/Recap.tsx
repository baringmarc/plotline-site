import { useId, useState, type CSSProperties, type ReactNode } from 'react'
import { paddleStack } from '../../config/paddleStack'
import { openCourts, recentResults, standings } from './engine'
import { Icon } from './Icon'
import { gamesOf } from './live/whereIs'
import { MyGamesList } from './live/MyGamesList'
import { highlights, playedGames, podium } from './recapData'
import { ShareCardDialog } from './shareCards/ShareCardDialog'
import { Sheet } from './Sheet'
import { StandingsTable } from './StandingsPanel'
import { nameFit } from './tvInfo'
import type { Session } from './types'

const { recap: copy, share } = paddleStack
/** More tied names than this are counted, not listed. */
const MAX_NAMES = 3

type Open = 'standings' | 'games' | { player: string } | { card: string | null }

const dateOf = (d: Date) => d.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' })

/** For finding a name: capitals and accents don't matter, so "nino" finds "Niño". */
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()

/** "Bea, Carlo and 2 more" for a highlight several share. */
const some = (names: string[]) =>
  names.length <= MAX_NAMES ? names.join(', ') : `${names.slice(0, MAX_NAMES - 1).join(', ')} ${copy.andMore(names.length - MAX_NAMES + 1)}`

/**
 * A finished session (T10.6b), the same on the organizer's page and on the players' live link: the podium, highlights,
 * a player's own day, the standings, every game, and Share.
 */
export function Recap({ session, date, children }: { session: Session; date: Date; children?: ReactNode }) {
  const id = useId()
  const [open, setOpen] = useState<Open | null>(null)
  const close = () => setOpen(null)
  const rows = standings(session)
  const top = podium(session)
  const games = playedGames(session)
  const { streak, pair, closest } = highlights(session)
  const player = open !== null && typeof open === 'object' && 'player' in open ? rows.find((r) => r.playerId === open.player) : undefined
  return (
    <section className="rc" aria-labelledby={`${id}-title`}>
      <div className="rc-hero">
        <h2 id={`${id}-title`}>{paddleStack.ended.title}</h2>
        <p>{copy.summary(dateOf(date), rows.length, games.length, openCourts(session).length)}</p>
        {top.length > 0 ? (
          <ol className={top.length === 3 ? 'rc-podium steps' : 'rc-podium'}>
            {top.map((r) => (
              <li key={r.playerId} className={`place-${r.place}`} style={{ '--w': nameFit(r.name).longest } as CSSProperties}>
                <b>{r.name}</b>
                <span className="rc-paddle">
                  <strong>{`${r.wins}–${r.losses}`}</strong>
                  <span>{copy.place(r.place)}</span>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="rc-none">{copy.noGames}</p>
        )}
      </div>

      {rows.length > 0 && <FindName players={rows.map((r) => ({ id: r.playerId, name: r.name }))} onPick={(p) => setOpen({ player: p })} />}

      {(streak || pair || closest) && (
        <section className="rc-panel" aria-labelledby={`${id}-high`}>
          <h3 id={`${id}-high`}>{copy.highlights}</h3>
          <dl>
            {streak && <Highlight label={copy.streak} who={some(streak.names)} value={copy.inARow(streak.wins)} />}
            {pair && <Highlight label={copy.pair} who={some(pair.pairs.map((p) => p.join(' & ')))} value={`${pair.wins}–${pair.losses}`} />}
            {closest?.score && (
              <Highlight label={copy.closest} who={copy.beat(closest.winners.join(' & '), closest.losers.join(' & '))} value={closest.score.join('–')} />
            )}
          </dl>
        </section>
      )}

      <div className="rc-panel rc-links">
        {/* The counts stand beside the buttons, not in them, so what a button says is what it is called. */}
        <div>
          <button type="button" aria-describedby={`${id}-players`} onClick={() => setOpen('standings')}>
            {copy.standings}
            <Icon name="next" size={18} />
          </button>
          <span id={`${id}-players`}>{copy.players(rows.length)}</span>
        </div>
        <div>
          <button type="button" aria-describedby={`${id}-count`} onClick={() => setOpen('games')}>
            {copy.games}
            <Icon name="next" size={18} />
          </button>
          <span id={`${id}-count`}>{copy.gameCount(games.length)}</span>
        </div>
      </div>

      <div className="rc-actions">
        <button type="button" className="lv-action main" disabled={games.length === 0} onClick={() => setOpen({ card: null })}>
          <Icon name="share" size={18} />
          {share.button}
        </button>
        {children}
      </div>

      {open === 'standings' && (
        <Sheet title={copy.standings} onClose={close}>
          {games.length === 0 ? (
            <p>{paddleStack.standings.empty}</p>
          ) : (
            <>
              <p>{paddleStack.standings.tip}</p>
              <StandingsTable session={session} label={copy.standings} onCard={(p) => setOpen({ card: p })} />
            </>
          )}
        </Sheet>
      )}
      {open === 'games' && (
        <Sheet title={copy.games} onClose={close}>
          {games.length === 0 ? (
            <p>{copy.noGames}</p>
          ) : (
            <ol className="rc-games">
              {games.map((g) => (
                <li key={g.id}>
                  <span>
                    <b>{g.winners.join(' & ')}</b>
                    <span>{copy.beatThem(g.losers.join(' & '))}</span>
                  </span>
                  {g.score && <strong>{g.score.join('–')}</strong>}
                  <small>{copy.court(g.court)}</small>
                </li>
              ))}
            </ol>
          )}
        </Sheet>
      )}
      {player && (
        <Sheet title={player.name} onClose={close} note={player.games > 0 ? copy.playerNote(player.place, player.wins, player.losses) : copy.noGamesFor}>
          {player.games > 0 && (
            <>
              <p className="sr-only">{paddleStack.standings.recent(recentResults(session, player.playerId))}</p>
              <MyGamesList games={gamesOf(session, player.playerId)} />
            </>
          )}
          {games.length > 0 && (
            <button type="button" className="lv-action main" onClick={() => setOpen({ card: player.playerId })}>
              <Icon name="share" size={18} />
              {copy.card}
            </button>
          )}
        </Sheet>
      )}
      {open !== null && typeof open === 'object' && 'card' in open && (
        <ShareCardDialog session={session} playerId={open.card ?? undefined} onClose={close} />
      )}
    </section>
  )
}

function Highlight({ label, who, value }: { label: string; who: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <b>{who}</b>
        <strong>{value}</strong>
      </dd>
    </div>
  )
}

/** Typing part of a name lists the players it fits; one opens their day. */
function FindName({ players, onPick }: { players: { id: string; name: string }[]; onPick: (playerId: string) => void }) {
  const id = useId()
  const [typed, setTyped] = useState('')
  const wanted = plain(typed.trim())
  const found = wanted ? players.filter((p) => plain(p.name).includes(wanted)) : []
  return (
    <form
      className="rc-find"
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        if (found.length === 1) onPick(found[0].id)
      }}
    >
      <label className="sr-only" htmlFor={id}>
        {copy.find}
      </label>
      <Icon name="search" size={20} />
      <input id={id} type="search" placeholder={copy.find} autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
      <p className="sr-only" role="status">
        {wanted ? copy.found(found.length) : ''}
      </p>
      {wanted && (
        <ul>
          {found.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onPick(p.id)}>
                {p.name}
              </button>
            </li>
          ))}
          {found.length === 0 && <li>{copy.found(0)}</li>}
        </ul>
      )}
    </form>
  )
}
