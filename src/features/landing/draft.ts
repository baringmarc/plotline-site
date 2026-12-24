import { createContext, useContext } from 'react'
import { MAX_COURTS, type ContactPayload } from '../../lib/siteForms'

/** What the owner has typed. `courts` is the text in its box. */
export type VenueFields = Omit<ContactPayload, 'started' | 'turnstileToken' | 'courts'> & { courts: string }

/** The form shows twice on the homepage: in the hero's card and in the closing band. */
export type FormPlace = 'hero' | 'close'

export type VenueDraft = {
  fields: VenueFields
  set: <K extends keyof VenueFields>(key: K, value: VenueFields[K]) => void
  step: 1 | 2
  /** The form in use: the one last touched. Only it runs the human check. */
  place: FormPlace
  touch: (place: FormPlace) => void
  /** Checks step 1 and moves on, or sets `error`. */
  next: () => void
  back: () => void
  token: string
  setToken: (token: string) => void
  checkFailed: boolean
  setCheckFailed: (failed: boolean) => void
  /** Bumped after a failed send: each token works once. */
  resetSignal: number
  /** Checks everything and hands it to `post`. `siteKey` empty: no human check is asked for. */
  send: (siteKey: string, post: (body: ContactPayload) => Promise<unknown>) => void
  error: string | null
  sending: boolean
  sent: boolean
}

export const VenueDraftContext = createContext<VenueDraft | null>(null)

/** The venue the visitor is typing in, shared by both forms and every section that shows its name. */
export function useVenueDraft(): VenueDraft {
  const draft = useContext(VenueDraftContext)
  if (!draft) throw new Error('useVenueDraft needs a VenueDraftProvider above it')
  return draft
}

/** The address the venue would get, in the form court-booking-system uses; "yourvenue" until there's something to go by. */
export function venueSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f’']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 41)
    .replace(/^-+/, '')
    .slice(0, 40)
    .replace(/-+$/, '')
  return slug || 'yourvenue'
}

/** The number of courts typed, at most what the form takes; 0 while it's empty. */
export function courtCount(typed: string): number {
  return Math.min(MAX_COURTS, Math.max(0, Number.parseInt(typed, 10) || 0))
}
