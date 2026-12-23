import { createContext, useContext } from 'react'
import type { ContactPayload } from '../../lib/siteForms'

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
