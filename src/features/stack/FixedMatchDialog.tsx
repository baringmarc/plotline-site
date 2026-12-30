import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { paddleStack } from '../../config/site'
import { matchCandidates } from './engine'
import { findPlayer } from './live/changes'
import { useCarried } from './live/useCarried'
import type { Session, Team } from './types'

const { board } = paddleStack

interface FixedMatchDialogProps {
  session: Session
  onCreate: (teamA: Team, teamB: Team) => void
  onClose: () => void
}

type Side = 'A' | 'B'

/**
 * The players picked, on a newer board (T12.5). Whoever can't be picked there any more is to be picked again; one who is
 * in a locked pair now stands for the pair, which is a whole team, once.
 */
function carryPicks(picks: Record<Side, [string, string]>, from: Session, to: Session): Record<Side, [string, string]> {
  const sides = matchCandidates(to)
  const taken = new Set<string>()
  const sideOf = (id: string) => {
    const now = findPlayer(from, id, to)?.id
    const side = sides.find((x) => now !== undefined && x.includes(now))
    return side && !taken.has(side[0]) ? side : undefined
  }
  const team = ([a, b]: [string, string]): [string, string] => {
    const first = sideOf(a)
    if (first) taken.add(first[0])
    const second = first?.length === 2 ? undefined : sideOf(b)
    if (second?.length !== 1) return [first?.[0] ?? '', '']
    taken.add(second[0])
    return [first?.[0] ?? '', second[0]]
  }
  return { A: team(picks.A), B: team(picks.B) }
}

/**
 * Set up a fixed match (T9.6; SPEC §4 "Fixed matches"): the organizer picks each team from the waiting sides (a locked
 * pair fills a whole team). Each picker's value is a side's first player id; '' is empty.
 */
export function FixedMatchDialog({ session, onCreate, onClose }: FixedMatchDialogProps) {
  const titleId = useId()
  const baseId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const [picks, setPicks] = useCarried<Record<Side, [string, string]>>(session, { A: ['', ''], B: ['', ''] }, carryPicks)
  const singles = session.play === 'singles'
  const perSide = singles ? 1 : 2
  const nameOf = (id: string) => session.players.find((p) => p.id === id)?.name ?? ''
  const candidates = matchCandidates(session)
  const sideOf = new Map(candidates.map((side) => [side[0], side]))
  const label = (side: string[]) => side.map(nameOf).join(' & ')
  // Enough waiting for two teams: each a locked pair or two solos (singles: one player a side).
  const pairs = candidates.filter((x) => x.length === 2).length
  const solos = candidates.length - pairs
  const canMake = singles ? solos >= 2 : pairs + Math.floor(solos / 2) >= 2

  /** A team's players, in picker order. */
  const teamOf = (t: Side): string[] => picks[t].flatMap((key) => (key ? sideOf.get(key) ?? [] : []))
  const full = (t: Side) => teamOf(t).length === perSide
  const picked = (except: [Side, number]) =>
    new Set((['A', 'B'] as const).flatMap((t) => picks[t].filter((key, i) => key && !(t === except[0] && i === except[1]))))

  const choose = (t: Side, i: number, key: string) => {
    const next = { ...picks, [t]: [...picks[t]] as [string, string] }
    // A locked pair is the whole team: it goes in the first picker and the second is cleared.
    if (key && sideOf.get(key)?.length === 2) next[t] = [key, '']
    else next[t][i] = key
    setPicks(next)
  }

  // Focus moves into the dialog and back to the opener when it closes; Escape closes; Tab stays inside.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    dialogRef.current?.querySelector<HTMLElement>('select, button')?.focus()
    return () => {
      if (opener?.isConnected) opener.focus()
    }
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key !== 'Tab' || !dialogRef.current) return
      const items = [...dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), select')]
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

  const create = () => {
    if (!full('A') || !full('B')) return
    onCreate(teamOf('A') as Team, teamOf('B') as Team)
  }

  const picker = (t: Side, i: number) => {
    const teamName = t === 'A' ? board.matchTeamA : board.matchTeamB
    const id = `${baseId}-${t}${i}`
    const taken = picked([t, i])
    // The second picker of a doubles team shows unless the first holds a locked pair.
    if (i === 1 && (singles || sideOf.get(picks[t][0])?.length === 2)) return null
    return (
      <div className="stack-match-pick" key={id}>
        <label htmlFor={id}>{board.matchPickLabel(teamName, i + 1)}</label>
        <select id={id} value={picks[t][i]} onChange={(e) => choose(t, i, e.target.value)}>
          <option value="">{board.matchPick}</option>
          {candidates
            .filter((side) => !taken.has(side[0]))
            .map((side) => (
              <option key={side[0]} value={side[0]}>
                {label(side)}
              </option>
            ))}
        </select>
      </div>
    )
  }

  // On the body, so the board's styles don't reach the dialog.
  return createPortal(
    <div className="stack-match-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialogRef} className="stack-match-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>{board.matchTitle}</h2>
        <p className="hint">{board.matchWaits}</p>
        {!canMake && (
          <p className="hint" role="status">
            {board.matchShort(perSide * 2)}
          </p>
        )}
        {candidates.length > 0 &&
          (['A', 'B'] as const).map((t) => (
            <fieldset className="stack-match-team" key={t}>
              <legend>{t === 'A' ? board.matchTeamA : board.matchTeamB}</legend>
              {picker(t, 0)}
              {picker(t, 1)}
            </fieldset>
          ))}
        <div className="stack-match-actions">
          {canMake && (
            <button type="button" className="btn main" disabled={!full('A') || !full('B')} onClick={create}>
              {board.matchCreate}
            </button>
          )}
          <button type="button" className="btn ghost" onClick={onClose}>
            {board.cancel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
