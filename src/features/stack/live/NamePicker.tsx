import { useId, useState } from 'react'
import { paddleStack } from '../../../config/paddleStack'
import type { Session } from '../types'

const copy = paddleStack.viewer.me

/** A player finds their own name (T10.6a): a list, so nothing is typed. Players who left aren't in it. */
export function NamePicker({ session, submit, onPick }: { session: Session; submit: string; onPick: (playerId: string) => void }) {
  const id = useId()
  const [picked, setPicked] = useState('')
  const players = session.players.filter((p) => p.status !== 'removed').sort((a, b) => a.name.localeCompare(b.name, 'en'))
  const valid = players.some((p) => p.id === picked)
  return (
    <form
      className="lv-pick"
      onSubmit={(e) => {
        e.preventDefault()
        if (valid) onPick(picked)
      }}
    >
      <label htmlFor={id}>{copy.pickLabel}</label>
      <div>
        <select id={id} value={valid ? picked : ''} onChange={(e) => setPicked(e.target.value)}>
          <option value="">{copy.pickPrompt}</option>
          {players.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button type="submit" className="btn main" disabled={!valid}>
          {submit}
        </button>
      </div>
    </form>
  )
}
