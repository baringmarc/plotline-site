import type { IdOf } from './live/changes'
import type { Session } from './types'

/**
 * Runs an engine action on the session (at `now`, epoch ms); with a message, the board shows it with Undo (T10.3a).
 * On a live session it may run again on another host's board (T12.5), so every player and game goes through `id`.
 */
export type Act = (fn: (s: Session, now: number, id: IdOf) => Session, message?: string) => void
