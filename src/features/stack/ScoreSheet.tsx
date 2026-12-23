import { Fragment, useState, type FormEvent } from 'react'
import { paddleStack } from '../../config/paddleStack'
import { MIN_WINNING_SCORE } from './engine'
import { SCORE_TARGETS, winnerPoints, type ScoreTarget } from './score'
import { Sheet } from './Sheet'

const { board } = paddleStack
const copy = board.score

const SCORE = /^\d{1,2}$/
/** The pad's two pages: a usual game, and one that ran long. */
const PAD = { few: Array.from({ length: 10 }, (_, i) => i), many: Array.from({ length: 15 }, (_, i) => i + 10) }

interface ScoreSheetProps {
  court: number
  /** Each side's names, one a line. */
  names: { A: string[]; B: string[] }
  /** The side that was tapped on the court. */
  tapped: 'A' | 'B'
  target: ScoreTarget
  onTarget: (target: ScoreTarget) => void
  onScore: (scoreA: number, scoreB: number) => void
  onNone: () => void
  onClose: () => void
  fallbackFocus: () => HTMLElement | null
}

/** Who won, and the loser's points: the second tap saves (T10.3a; SPEC §4 "Scoring a game"). */
export function ScoreSheet({ court, names, tapped, target, onTarget, onScore, onNone, onClose, fallbackFocus }: ScoreSheetProps) {
  const [winner, setWinner] = useState(tapped)
  const [long, setLong] = useState(false)
  const [typing, setTyping] = useState(false)
  // Back from typing: focus goes to the button that led there.
  const [back, setBack] = useState(false)
  const loserScored = (points: number) => {
    const won = winnerPoints(target, points)
    if (winner === 'A') onScore(won, points)
    else onScore(points, won)
  }
  return (
    <Sheet title={copy.title(court)} onClose={onClose} fallbackFocus={fallbackFocus}>
      {typing ? (
        <OtherScore names={names} onScore={onScore} onBack={() => {
            setTyping(false)
            setBack(true)
          }} />
      ) : (
        <>
          <div className="sb-score-sides">
            {(['A', 'B'] as const).map((side) => (
              <div key={side} className="sb-score-side">
                <button type="button" aria-pressed={winner === side} aria-label={names[side].join(' & ')} onClick={() => setWinner(side)}>
                  {names[side].map((n, i) => (
                    <Fragment key={n}>
                      {i > 0 && ' '}
                      <span>{n}</span>
                    </Fragment>
                  ))}
                </button>
                {/* Over the button, not in it: its name is the players on it (WCAG 2.5.3). */}
                <span className="sb-score-points" aria-hidden="true">
                  {winner === side ? target : '?'}
                </span>
              </div>
            ))}
          </div>
          <div className="sb-score-target" role="group" aria-label={copy.target}>
            <span aria-hidden="true">{copy.target}</span>
            {SCORE_TARGETS.map((t) => (
              <button key={t} type="button" className="sb-target" aria-pressed={target === t} onClick={() => onTarget(t)}>
                {t}
              </button>
            ))}
          </div>
          <div className="sb-score-pad" role="group" aria-label={copy.loser}>
            <span aria-hidden="true">{copy.loser}</span>
            <div>
              {(long ? PAD.many : PAD.few).map((n) => (
                <button key={n} type="button" className="sb-key" aria-label={copy.points(n)} onClick={() => loserScored(n)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className="sb-score-more">
            <button type="button" className="sb-outline-btn" onClick={() => setLong(!long)}>
              {long ? copy.fewer : copy.more}
            </button>
            <button type="button" className="sb-outline-btn" onClick={onNone}>
              {copy.none}
            </button>
          </div>
          <button type="button" className="sb-text-btn" autoFocus={back} onClick={() => setTyping(true)}>
            {copy.other}
          </button>
        </>
      )}
    </Sheet>
  )
}

/** Any score, typed: a win by one (11–10), a game stopped early (the user's call, 2026-12-23). */
function OtherScore({ names, onScore, onBack }: { names: { A: string[]; B: string[] }; onScore: (a: number, b: number) => void; onBack: () => void }) {
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [error, setError] = useState('')
  const save = (e: FormEvent) => {
    e.preventDefault()
    if (!SCORE.test(a.trim()) || !SCORE.test(b.trim())) return setError(board.badScore)
    const [sa, sb] = [Number(a), Number(b)]
    if (sa === sb) return setError(board.tie)
    if (Math.max(sa, sb) < MIN_WINNING_SCORE) return setError(board.lowScore)
    onScore(sa, sb)
  }
  const box = (team: string[], value: string, set: (v: string) => void, first: boolean) => (
    <label className="sb-other-field">
      <span>{team.join(' & ')}</span>
      <input
        type="text"
        inputMode="numeric"
        autoFocus={first}
        aria-label={`${board.scoreFor} ${team.join(' & ')}`}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  )
  return (
    <form className="sb-other" onSubmit={save} noValidate>
      <div className="sb-other-boxes">
        {box(names.A, a, setA, true)}
        {box(names.B, b, setB, false)}
      </div>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      <div className="sb-other-actions">
        <button type="submit" className="btn main">
          {board.saveScore}
        </button>
        <button type="button" className="btn ghost" onClick={onBack}>
          {copy.back}
        </button>
      </div>
    </form>
  )
}
