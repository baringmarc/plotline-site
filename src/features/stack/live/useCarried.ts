import { useState } from 'react'
import type { Session } from '../types'

/**
 * State that points at players or games by id, for an open dialog (T12.5). Another host's board may give an id to
 * somebody else, so each new board `carry` says what the value is there: the same player's id, or nothing.
 */
export function useCarried<T>(session: Session, initial: T, carry: (value: T, from: Session, to: Session) => T): [T, (value: T) => void] {
  const [held, setHeld] = useState({ session, value: initial })
  let now = held
  if (held.session !== session) {
    now = { session, value: carry(held.value, held.session, session) }
    setHeld(now)
  }
  return [now.value, (value) => setHeld({ session, value })]
}
