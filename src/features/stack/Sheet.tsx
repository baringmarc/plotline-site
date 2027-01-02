import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { paddleStack } from '../../config/paddleStack'
import { Icon } from './Icon'

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]'

/** The controls Tab stops at: in a group of radios only the picked one (or, with none picked, any of them). */
const tabStops = (panel: HTMLElement) => {
  const items = [...panel.querySelectorAll<HTMLElement>('*')].filter((el) => el.matches(FOCUSABLE) && el.tabIndex >= 0 && !el.closest('[hidden]'))
  const picked = new Set(items.flatMap((el) => (el instanceof HTMLInputElement && el.type === 'radio' && el.checked ? [el.name] : [])))
  return items.filter((el) => !(el instanceof HTMLInputElement && el.type === 'radio' && !el.checked && picked.has(el.name)))
}

interface SheetProps {
  title: string
  onClose: () => void
  children: ReactNode
  /** `alertdialog` for a question that needs an answer; it has no Close button of its own. */
  role?: 'dialog' | 'alertdialog'
  /** Where focus goes on closing when the control that opened the sheet is gone. */
  fallbackFocus?: () => HTMLElement | null
  /** Beside the title (a player's paddle). */
  lead?: ReactNode
  /** A line under the title. */
  note?: string
  /** Beside Close. */
  actions?: ReactNode
  className?: string
}

/**
 * The board's dialog (T10.3a): a sheet from the bottom of a phone, a centred card on a wide screen. Focus moves in and
 * stays in, Escape and the backdrop close it, and focus goes back to the control that opened it. With one over another
 * (a share card seen full screen, T13.1) only the one on top takes the keys.
 */
export function Sheet({ title, onClose, children, role = 'dialog', fallbackFocus, lead, note, actions, className }: SheetProps) {
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    panel.current?.focus()
    return () => {
      if (opener?.isConnected && opener !== document.body) opener.focus()
      // The fallback may be well down the page: focus it without moving what's on screen.
      else fallbackFocus?.()?.focus({ preventScroll: true })
    }
    // Once, on open: the opener and the fallback are read when the sheet opens and closes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!panel.current || panel.current.parentElement !== [...document.querySelectorAll('.stack-sheet')].at(-1)) return
      if (e.key === 'Escape') {
        // React can take this sheet away before the one under it hears the same press, and it would be on top by then.
        e.stopImmediatePropagation()
        onClose()
      }
      if (e.key !== 'Tab') return
      const items = tabStops(panel.current)
      if (items.length === 0) return
      const [first, last] = [items[0], items[items.length - 1]]
      const at = document.activeElement
      if (e.shiftKey && (at === first || at === panel.current)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && at === last) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // On the body, so the page's own styles for sections and headings don't reach it.
  return createPortal(
    <div className="sb-backdrop stack-sheet" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panel} className={className ? `sb-sheet ${className}` : 'sb-sheet'} role={role} aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="sb-sheet-head">
          {lead}
          <div className="sb-sheet-title">
            <h2 id={titleId}>{title}</h2>
            {note && <p>{note}</p>}
          </div>
          {actions}
          {role === 'dialog' && (
            <button type="button" className="sb-icon-btn" aria-label={paddleStack.board.score.close} onClick={onClose}>
              <Icon name="close" />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}
