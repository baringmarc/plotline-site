import type { Session } from './types'

/** Runs an engine action on the session (at `now`, epoch ms); with a message, the board shows it with Undo (T10.3a). */
export type Act = (fn: (s: Session, now: number) => Session, message?: string) => void
