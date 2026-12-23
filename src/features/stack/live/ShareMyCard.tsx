/**
 * "Make my card" on the player view (T6.5, T10.6a): the T8.7 player card, made on the player's phone from the live
 * board's session. It's for the name this phone picked, or asks for one. Enabled once a game is scored.
 */
import { useCallback, useRef, useState } from 'react'
import { paddleStack } from '../../../config/paddleStack'
import { Icon } from '../Icon'
import { ShareCardDialog } from '../shareCards/ShareCardDialog'
import { Sheet } from '../Sheet'
import type { Session } from '../types'
import { NamePicker } from './NamePicker'

const copy = paddleStack.viewer.myCard

export function ShareMyCard({ session, me = null, onPick }: { session: Session; me?: string | null; onPick?: (playerId: string) => void }) {
  const [open, setOpen] = useState<'pick' | { card: string } | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  // The card can follow the name sheet, so focus goes back to the button that started it.
  const close = useCallback(() => {
    setOpen(null)
    button.current?.focus()
  }, [])
  const scored = session.games.some((g) => g.status === 'scored')
  return (
    <>
      <button ref={button} type="button" className="lv-action main" disabled={!scored} onClick={() => setOpen(me ? { card: me } : 'pick')}>
        <Icon name="share" size={18} />
        {copy.button}
      </button>
      {open === 'pick' && (
        <Sheet title={copy.pickTitle} onClose={close}>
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
