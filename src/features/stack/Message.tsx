import { useEffect, useRef } from 'react'
import { paddleStack } from '../../config/paddleStack'
import { Icon } from './Icon'

/** How long the message stays (T10.3a); undoing stays possible from the session menu after it. */
export const MESSAGE_MS = 10_000

export interface BoardMessage {
  text: string
  /** With an Undo button. */
  undo: boolean
}

/** What the board just did, with Undo (T10.3a). The status region is always there, so each message is read out. */
export function Message({ message, onUndo, onDone }: { message: BoardMessage | null; onUndo: (() => void) | undefined; onDone: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  }, [onDone])
  useEffect(() => {
    if (!message) return
    // It never goes while the keyboard is on its Undo.
    const timer = setInterval(() => {
      if (document.activeElement?.parentElement !== box.current || document.activeElement?.tagName !== 'BUTTON') done.current()
    }, MESSAGE_MS)
    return () => clearInterval(timer)
  }, [message])
  return (
    <div ref={box} className={!message ? 'sb-message empty' : 'sb-message'} role="status" tabIndex={-1}>
      {message && (
        <>
          <span>{message.text}</span>
          {message.undo && onUndo && (
            <button
              type="button"
              onClick={() => {
                box.current?.focus()
                onUndo()
              }}
            >
              <Icon name="undo" size={18} />
              {paddleStack.board.undo}
            </button>
          )}
        </>
      )}
    </div>
  )
}
