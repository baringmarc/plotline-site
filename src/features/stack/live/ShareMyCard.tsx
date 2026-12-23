/**
 * "Make my card" on the player view (T6.5, T10.6a): the T8.7 player card, made on the player's phone from the live
 * board's session. It's for the name this phone picked, or asks for one. Enabled once a game is scored; once
 * ended, the recap makes the cards (T10.6b).
 */
import { useCallback, useRef, useState, type RefObject } from 'react'
import { paddleStack } from '../../../config/paddleStack'
import { Icon } from '../Icon'
import { ShareCardDialog } from '../shareCards/ShareCardDialog'
import { Sheet } from '../Sheet'
import type { Session } from '../types'
import { NamePicker } from './NamePicker'

const copy = paddleStack.viewer.myCard

interface ShareMyCardProps {
  session: Session
  me?: string | null
  onPick?: (playerId: string) => void
  /** The recap has every player's card (T10.6b), so there's no button; a card already open stays until it's closed. */
  ended?: boolean
  /** Where focus goes when that card closes, with the button gone. */
  endedFocus: RefObject<HTMLElement | null>
}

export function ShareMyCard({ session, me = null, onPick, ended = false, endedFocus }: ShareMyCardProps) {
  const [open, setOpen] = useState<'pick' | { card: string } | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  // The card can follow the name sheet, so focus goes back to the button that started it.
  const close = useCallback(() => {
    setOpen(null)
    const back = button.current ?? endedFocus.current
    back?.focus()
  }, [endedFocus])
  const scored = session.games.some((g) => g.status === 'scored')
  return (
    <>
      {!ended && (
        <button ref={button} type="button" className="lv-action main" disabled={!scored} onClick={() => setOpen(me ? { card: me } : 'pick')}>
          <Icon name="share" size={18} />
          {copy.button}
        </button>
      )}
      {open === 'pick' && !ended && (
        <Sheet title={copy.pickTitle} onClose={close} fallbackFocus={() => endedFocus.current}>
          <NamePicker
            session={session}
            submit={copy.make}
            onPick={(id) => {
              onPick?.(id)
              setOpen({ card: id })
            }}
          />
        </Sheet>
      )}
      {open !== null && open !== 'pick' && <ShareCardDialog session={session} playerId={open.card} onClose={close} />}
    </>
  )
}
