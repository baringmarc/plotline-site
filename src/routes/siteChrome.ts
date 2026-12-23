import { createContext, useContext, useLayoutEffect } from 'react'

/** Asks the layout to leave out the site's nav and footer. Outside a layout (a test, an embed) it does nothing. */
export const SiteChromeContext = createContext<(hidden: boolean) => void>(() => {})

/**
 * Hides the site's nav and footer while `hide` is true and this component is mounted (T10.3a: a running Paddle Stack
 * has its own header). Before paint, so a resumed session never shows them for a frame.
 */
export function useHideSiteChrome(hide: boolean): void {
  const setHidden = useContext(SiteChromeContext)
  useLayoutEffect(() => {
    setHidden(hide)
    return () => setHidden(false)
  }, [hide, setHidden])
}
