import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { paddleStack } from '../../config/site'
import { nextIn, replaceCandidates } from './engine'
import { findPlayer } from './live/changes'
import { useCarried } from './live/useCarried'
import type { Session } from './types'

const { board } = paddleStack

interface ReplaceDialogProps {
  session: Session
  gameId: string
  /** The player (or one partner of a locked pair) going off. */
  outId: string
  /** The names going off: one, or a locked pair's two. */
  outNames: string[]
  /** `inId` undefined means the next in line. */
  onReplace: (inId: string | undefined, to: 'front' | 'out') => void
  onClose: () => void
  /** Where focus goes when the name that opened the dialog has left the court (after a replacement). */
  fallbackFocus?: () => HTMLElement | null
}

/**
 * Replace a player on court (T9.5; SPEC §4 "Players"): who comes in (the next in line by default) and where the
 * player goes, Front of the line or On a break, picked each time.
 */
export function ReplaceDialog({ session, gameId, outId, outNames, onReplace, onClose, fallbackFocus }: ReplaceDialogProps) {
  const titleId = useId()
  const selectId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const [pick, setPick] = useCarried(session, '', (id, from, to) => findPlayer(from, id, to)?.id ?? '')
  const nameOf = (id: string) => session.players.find((p) => p.id === id)?.name ?? ''
  const label = (side: string[]) => side.map(nameOf).join(' & ')
  const candidates = replaceCandidates(session, gameId, outId)
  const next = nextIn(session, gameId, outId)
  const picked = candidates.some((side) => side[0] === pick) ? pick : ''

  // Focus moves into the dialog and returns to the name that opened it (or, once replaced, the court's heading);
  // Escape closes; Tab stays inside.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    dialogRef.current?.querySelector<HTMLElement>('select, button')?.focus()
    return () => {
      if (opener?.isConnected) opener.focus()
      else fallbackFocus?.()?.focus()
    }
    // Once, on open: the opener and the fallback are read when the dialog opens and closes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key !== 'Tab' || !dialogRef.current) return
      const items = [...dialogRef.current.querySelectorAll<HTMLElement>('button, select')]
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Whoever was picked may have gone on court since, on another host's board (T12.5): then it's the next in line.
  const replace = (to: 'front' | 'out') => onReplace(picked || undefined, to)

  // On the body, so the court card's styles (its heading band, overflow) don't reach the dialog.
  return createPortal(
    <div className="stack-replace-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialogRef} className="stack-replace-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>{board.replaceTitle(outNames)}</h2>
        {next ? (
          <>
            <label htmlFor={selectId}>{board.replaceIn}</label>
            <select id={selectId} value={picked} onChange={(e) => setPick(e.target.value)}>
              <option value="">{board.replaceNext(next.map(nameOf))}</option>
              {candidates.map((side) => (
                <option key={side[0]} value={side[0]}>
                  {label(side)}
                </option>
              ))}
            </select>
            <p className="stack-replace-where">{board.replaceWhere(outNames)}</p>
            <div className="stack-replace-actions">
              <button type="button" className="btn main" onClick={() => replace('front')}>
                {board.replaceFront}
              </button>
              <button type="button" className="btn main" onClick={() => replace('out')}>
                {board.replaceTimeOut}
              </button>
              <button type="button" className="btn ghost" onClick={onClose}>
                {board.cancel}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="hint">{board.replaceNobody}</p>
            <div className="stack-replace-actions">
              <button type="button" className="btn ghost" onClick={onClose}>
                {board.cancel}
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}
