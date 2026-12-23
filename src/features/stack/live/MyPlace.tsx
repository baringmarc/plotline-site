import { useEffect, useRef } from 'react'
import { paddleStack } from '../../../config/paddleStack'
import { Paddle } from '../Paddle'
import type { Session } from '../types'
import { NamePicker } from './NamePicker'
import type { Where } from './whereIs'

const copy = paddleStack.viewer.me
/** The row of places is a picture of a short wait; past this many the words say enough. */
const MAX_PLACES = 14

interface MyPlaceProps {
  session: Session
  /** The picked player, or null when this phone hasn't said who it is. */
  me: { id: string; name: string; where: Where } | null
  onPick: (playerId: string) => void
  onChange: () => void
}

/** "Joy, you're 5th in line": where the player holding this phone stands (T10.6a). Their name is asked once. */
export function MyPlace({ session, me, onPick, onChange }: MyPlaceProps) {
  const section = useRef<HTMLElement>(null)
  const moved = useRef(false)
  // Picking or changing the name swaps the card's content, so focus stays on the card.
  useEffect(() => {
    if (moved.current) section.current?.focus()
    moved.current = false
  }, [me?.id])
  const swap = (fn: () => void) => {
    moved.current = true
    fn()
  }

  return (
    <section ref={section} className="lv-me" tabIndex={-1} aria-label={copy.label}>
      {me ? (
        <>
          <div className="lv-me-now">
            <Paddle name={me.name} tone="a" height={84} />
            {/* Said again when it changes: the player may be looking at the court, not the phone. */}
            <div aria-live="polite">
              <Place name={me.name} where={me.where} />
            </div>
          </div>
          {me.where.kind === 'line' && me.where.ahead !== null && <Places place={me.where.place} session={session} />}
          <button type="button" className="lv-link" onClick={() => swap(onChange)}>
            {copy.change(me.name)}
          </button>
        </>
      ) : (
        <>
          <h2>{copy.ask}</h2>
          <p>{copy.askHint}</p>
          <NamePicker session={session} submit={copy.show} onPick={(id) => swap(() => onPick(id))} />
        </>
      )}
    </section>
  )
}

function Place({ name, where }: { name: string; where: Where }) {
  const [big, small] =
    where.kind === 'court'
      ? [copy.onCourt(where.court), copy.teams(where.with, where.against)]
      : where.kind === 'line'
        ? [copy.inLine(where.place), where.ahead === null ? copy.lineOnly : copy.ahead(where.ahead)]
        : where.kind === 'break'
          ? [copy.onBreak, copy.onBreakHint]
          : [copy.waiting, copy.waitingHint]
  return (
    <>
      <p>{copy.you(name)}</p>
      <p className="lv-me-big">{big}</p>
      <p>{small}</p>
    </>
  )
}

/** The line as a row of places, a gap after each courtful, with the player's own lit. */
function Places({ place, session }: { place: number; session: Session }) {
  const perCourt = session.play === 'singles' ? 2 : 4
  if (place > MAX_PLACES) return null
  const shown = Math.min(session.line.length, MAX_PLACES)
  return (
    <div className="lv-places" aria-hidden="true">
      {Array.from({ length: shown }, (_, i) => (
        <span key={i} className={`${i + 1 === place ? 'me' : i + 1 < place ? 'ahead' : 'behind'}${i > 0 && i % perCourt === 0 ? ' next' : ''}`} />
      ))}
    </div>
  )
}
