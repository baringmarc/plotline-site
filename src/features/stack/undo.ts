/**
 * The board's undo steps (T10.2; SPEC §4 "Undo"): the sessions before the latest changes, oldest first. They live in
 * memory while the page is open and are never saved.
 */
import { serialize } from './engine'
import type { Session } from './types'

/** How many changes can be undone. */
export const UNDO_STEPS = 20

/** The steps with `before` added, unless the change left the session as it was. The oldest go past `UNDO_STEPS`. */
export function pushStep(steps: Session[], before: Session, after: Session): Session[] {
  if (serialize(before) === serialize(after)) return steps
  return [...steps, before].slice(-UNDO_STEPS)
}
