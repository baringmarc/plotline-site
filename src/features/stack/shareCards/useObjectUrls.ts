import { useEffect, useMemo, useRef, useState } from 'react'

/** One object URL per image, revoked when other images replace them or the component goes. */
export function useObjectUrls(blobs: Blob[] | null): string[] {
  const [round, setRound] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a new round makes new URLs for the same images
  const urls = useMemo(() => (blobs ?? []).map((b) => URL.createObjectURL(b)), [blobs, round])
  const revoked = useRef<string[] | null>(null)
  useEffect(() => {
    // Only in development: StrictMode runs the cleanup once right after mounting, so these are gone and still shown.
    if (revoked.current === urls) {
      setRound((n) => n + 1)
      return
    }
    return () => {
      for (const u of urls) URL.revokeObjectURL(u)
      revoked.current = urls
    }
  }, [urls])
  return urls
}
