import { useState } from 'react'
import { paddleStack } from '../../config/paddleStack'
import { MenuItem } from './MenuItem'
import { Sheet } from './Sheet'
import type { Level } from './types'

const { start } = paddleStack

interface PlayerSheetProps {
  /** The player, or a pair, as listed. */
  names: string[]
  levelOf: (name: string) => Level | undefined
  onLevel: (name: string, level: Level | undefined) => void
  /** Who a solo can pair with; empty when pairs aren't offered. */
  partners: string[]
  onPair: (partner: string) => void
  /** Undefined when this isn't a pair. */
  onUnlock?: () => void
  onClose: () => void
  fallbackFocus: () => HTMLElement | null
}

/** A name on the start screen (T10.4): its level, and its partner. */
export function PlayerSheet({ names, levelOf, onLevel, partners, onPair, onUnlock, onClose, fallbackFocus }: PlayerSheetProps) {
  const [picking, setPicking] = useState(false)
  return (
    <Sheet title={names.join(' & ')} onClose={onClose} fallbackFocus={fallbackFocus}>
      {picking ? (
        <div className="sb-who">
          <p>{start.pairWho}</p>
          {partners.map((p, i) => (
            <button key={p} type="button" className="sb-outline-btn" autoFocus={i === 0} onClick={() => onPair(p)}>
              {p}
            </button>
          ))}
        </div>
      ) : (
        <>
          {names.map((name) => (
            <fieldset key={name} className="st-levels">
              <legend>{start.levelFor(name)}</legend>
              {[{ value: undefined, label: start.noLevel }, ...start.levels].map((l) => (
                <label key={l.label}>
                  <input type="radio" name={`stack-level-${name}`} checked={levelOf(name) === l.value} onChange={() => onLevel(name, l.value)} />
                  <span>{l.label}</span>
                </label>
              ))}
            </fieldset>
          ))}
          {(partners.length > 0 || onUnlock) && (
            <div className="sb-menu">
              {partners.length > 0 && <MenuItem icon="pair" label={start.pair} hint={start.pairHint} onClick={() => setPicking(true)} />}
              {onUnlock && <MenuItem icon="pair" label={start.unlock} hint={start.unlockHint} onClick={onUnlock} />}
            </div>
          )}
        </>
      )}
    </Sheet>
  )
}
