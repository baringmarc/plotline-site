/**
 * Keeps the organizer's Paddle Stack in this browser's localStorage, so a refresh or a closed tab resumes it.
 * Storage can be missing or throw (private mode, blocked site data): nothing here throws, and a failed save
 * returns false so the page can say so.
 */
import { deserialize, serialize } from './engine'
import { isScoreTarget, type ScoreTarget } from './score'
import type { Session } from './types'

export const STACK_STORAGE_KEY = 'plotline.paddle-stack'

export interface StackState {
  session: Session
  ended: boolean
  /** What the score sheet plays to (T10.3a): next to the session, not in it, so it's no undo step and isn't published. Absent means 11. */
  target?: ScoreTarget
}

export function loadStack(): StackState | null {
  try {
    const raw = localStorage.getItem(STACK_STORAGE_KEY)
    if (!raw) return null
    const data: unknown = JSON.parse(raw)
    if (typeof data !== 'object' || data === null) return null
    const { ended, session, target } = data as Record<string, unknown>
    if (typeof ended !== 'boolean' || typeof session !== 'string') return null
    const restored = deserialize(session)
    return restored ? { session: restored, ended, ...(isScoreTarget(target) ? { target } : {}) } : null
  } catch {
    return null
  }
}

export function saveStack(state: StackState): boolean {
  try {
    localStorage.setItem(STACK_STORAGE_KEY, JSON.stringify({ ended: state.ended, session: serialize(state.session), target: state.target }))
    return true
  } catch {
    return false
  }
}

export function clearStack(): void {
  try {
    localStorage.removeItem(STACK_STORAGE_KEY)
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

/** Whether call-outs are on, per device. Off unless the organizer turned them on. */
export const VOICE_PREF_KEY = 'plotline.paddle-stack.voice'

export function loadVoicePref(): boolean {
  try {
    return localStorage.getItem(VOICE_PREF_KEY) === 'on'
  } catch {
    return false
  }
}

export function saveVoicePref(on: boolean): void {
  try {
    localStorage.setItem(VOICE_PREF_KEY, on ? 'on' : 'off')
  } catch {
    // The switch still works for the visit.
  }
}
