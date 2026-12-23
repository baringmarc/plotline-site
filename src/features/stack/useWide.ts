import { useSyncExternalStore } from 'react'

const QUERY = '(min-width: 900px)'

const media = () => (typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null)

const subscribe = (onChange: () => void) => {
  const query = media()
  query?.addEventListener('change', onChange)
  return () => query?.removeEventListener('change', onChange)
}

/** The board has room for everything at once (T10.3b); true in a browser that can't say. */
export const useWide = () => useSyncExternalStore(subscribe, () => media()?.matches ?? true)
