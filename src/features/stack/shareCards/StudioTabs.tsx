/** What's in the card studio's tabs (T10.7b). Every choice shows what it does: a font in itself, a court in its colours. */
import { useId, type ReactNode } from 'react'
import { paddleStack } from '../../../config/paddleStack'
import { Icon } from '../Icon'
import { BACKGROUNDS, CARD_THEMES } from './backgrounds'
import { CARD_FONT_IDS, CARD_FONTS, fontAt } from './cardFonts'
import type { CardSize } from './cardData'
import {
  CARD_LOOKS,
  LOOK_PARTS,
  MAX_SCALE,
  MIN_SCALE,
  OPACITY_STEP,
  cardScale,
  hasPanel,
  isMovable,
  resetCard,
  resizeCard,
  setFont,
  setLook,
  setOpacity,
  showPart,
  type CardLayout,
  type CardLook,
} from './layout'

const { share } = paddleStack
const L = share.layout
/** The background choice that is the organizer's own photo. */
export const PHOTO = 'photo'

/** One of several choices: a radio that looks like what it picks. */
function Choice({ name, checked, onPick, label, children }: { name: string; checked: boolean; onPick: () => void; label: string; children: ReactNode }) {
  return (
    <label className="sc-choice">
      <input type="radio" name={name} checked={checked} onChange={onPick} />
      <span className="sc-sample" aria-hidden="true">
        {children}
      </span>
      {label}
    </label>
  )
}

interface LayoutProps {
  layout: CardLayout
  onChange: (l: CardLayout) => void
}

export function FontTab({ layout, onChange }: LayoutProps) {
  const name = useId()
  return (
    <div role="radiogroup" aria-label={share.fontLabel} className="sc-choices">
      {CARD_FONT_IDS.map((id) => {
        const f = CARD_FONTS[id]
        return (
          <Choice key={id} name={name} checked={layout.font === id} onPick={() => onChange(setFont(layout, id))} label={f.label}>
            <span style={{ font: fontAt(f, f.stat * 0.92), letterSpacing: `${f.track}em` }}>{share.fontSample}</span>
          </Choice>
        )
      })}
    </div>
  )
}

interface CourtProps {
  choice: string
  onChoice: (id: string) => void
  /** Whether the card can have a photo behind it. */
  photos: boolean
  hasPhoto: boolean
  onPhoto: (file: File) => void
  darkness: number
  onDarkness: (n: number) => void
}

export function CourtTab({ choice, onChoice, photos, hasPhoto, onPhoto, darkness, onDarkness }: CourtProps) {
  const name = useId()
  const file = (label: string, className: string, children?: ReactNode) => (
    <label className={className}>
      <input
        type="file"
        accept="image/*"
        onChange={(e) => {
          const picked = e.target.files?.[0]
          if (picked) onPhoto(picked)
        }}
      />
      {children}
      {label}
    </label>
  )
  const picture = (
    <span className="sc-sample sc-photo" aria-hidden="true">
      <Icon name="photo" />
    </span>
  )
  return (
    <>
      <div role="radiogroup" aria-label={share.backgroundLabel} className="sc-choices sc-courts">
        {BACKGROUNDS.map((b) => (
          <Choice key={b.id} name={name} checked={choice === b.id} onPick={() => onChoice(b.id)} label={b.label}>
            <svg viewBox="0 0 60 60" preserveAspectRatio="xMidYMid slice">
              <rect width="60" height="60" fill={CARD_THEMES[b.id].bg} />
              <g transform="rotate(-24 30 30)" fill={CARD_THEMES[b.id].court} stroke={CARD_THEMES[b.id].line} strokeWidth="2">
                <rect x="6" y="-20" width="44" height="100" />
                <path d="M6 14H50M6 44H50M28 -20V14M28 44V80" />
              </g>
            </svg>
          </Choice>
        ))}
        {!photos ? null : hasPhoto ? (
          <label className="sc-choice">
            <input type="radio" name={name} checked={choice === PHOTO} onChange={() => onChoice(PHOTO)} />
            {picture}
            {share.photoChoice}
          </label>
        ) : (
          file(share.photoLabel, 'sc-choice sc-file', picture)
        )}
      </div>
      {choice === PHOTO && (
        <label className="sc-range">
          {share.darknessLabel}
          <input type="range" min={0} max={100} step={5} value={darkness} onChange={(e) => onDarkness(Number(e.target.value))} />
        </label>
      )}
      {photos && (
        <div className="sc-foot">
          <p className="hint">{share.photoNote}</p>
          {hasPhoto && file(share.photoChange, 'sc-link sc-file')}
        </div>
      )}
    </>
  )
}

/** The layouts as small pictures: where the big number, the panel and the band go. */
const PICTURES: Record<CardLook, ReactNode> = {
  big: (
    <>
      <path d="M4 14h12v3H4zM4 20h16v16H4zM24 20h12v16H24z" />
      <path className="sc-band" d="M0 42h40v18H0z" />
    </>
  ),
  tiles: (
    <>
      <rect className="sc-band" x="4" y="17" width="32" height="28" rx="4" />
      <path d="M7 21h12v3H7zM7 27h12v7H7zM21 27h12v7H21zM7 36h12v6H7zM21 36h12v6H21z" />
    </>
  ),
  strip: (
    <>
      <path className="sc-band" d="M0 38h40v14H0z" />
      <path d="M4 42h12v3H4zM24 41h12v8H24z" />
    </>
  ),
  sticker: (
    <g transform="rotate(-6 20 30)">
      <rect className="sc-band" x="4" y="18" width="32" height="25" rx="5" />
      <path d="M8 22h10v3H8zM8 28h18v10H8z" />
    </g>
  ),
}

export function LayoutTab({ layout, size, onChange }: LayoutProps & { size: CardSize }) {
  const name = useId()
  return (
    <>
      <div role="radiogroup" aria-label={L.lookLabel} className="sc-choices">
        {CARD_LOOKS.map((look) => (
          <Choice key={look} name={name} checked={layout.look === look} onPick={() => onChange(setLook(layout, look))} label={L.looks[look]}>
            <svg className={`sc-picture${look === 'sticker' ? ' clear' : ''}`} viewBox="0 0 40 60">
              {PICTURES[look]}
            </svg>
          </Choice>
        ))}
      </div>
      {layout.look === 'sticker' && <p className="hint">{L.stickerHint}</p>}
      {hasPanel(layout.look) && (
        <div className="sc-sliders">
          {isMovable(layout.look) && (
            <label className="sc-range">
              {L.size}
              <input
                type="range"
                min={MIN_SCALE}
                max={MAX_SCALE[layout.look]}
                step={0.05}
                value={cardScale(layout, layout.look, size)}
                onChange={(e) => onChange(resizeCard(layout, size, Number(e.target.value)))}
              />
            </label>
          )}
          <label className="sc-range">
            {L.opacity}
            <input
              type="range"
              min={0}
              max={100}
              step={OPACITY_STEP}
              value={layout.opacity}
              aria-valuetext={L.opacityValue(layout.opacity)}
              onChange={(e) => onChange(setOpacity(layout, Number(e.target.value)))}
            />
          </label>
        </div>
      )}
      {isMovable(layout.look) && (
        <div className="sc-foot">
          <p className="hint">{L.hint}</p>
          <button type="button" className="sc-link" onClick={() => onChange(resetCard(layout, size))}>
            {L.reset}
          </button>
        </div>
      )}
    </>
  )
}

export function ShowTab({ layout, onChange, hasTitle, hasPoints }: LayoutProps & { hasTitle: boolean; hasPoints: boolean }) {
  // A session without a title has no title to show, and a Winner only one no +/−.
  const parts = LOOK_PARTS[layout.look].filter((p) => (p !== 'title' || hasTitle) && (p !== 'diff' || hasPoints))
  return (
    <div role="group" aria-label={L.showLabel} className="sc-parts">
      {parts.map((p) => (
        <label key={p}>
          <input type="checkbox" checked={!layout.hidden.includes(p)} onChange={(e) => onChange(showPart(layout, p, e.target.checked))} />
          {L.parts[p]}
        </label>
      ))}
    </div>
  )
}
