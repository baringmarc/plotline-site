import { useId } from 'react'
import { Icon, type IconName } from './Icon'

/** One row of a sheet's menu (T10.3a): an icon, what it does, and a line about it. */
export function MenuItem({
  icon,
  label,
  hint,
  disabled,
  warn,
  onClick,
}: {
  icon: IconName
  label: string
  hint?: string
  disabled?: boolean
  /** Ends or removes something. */
  warn?: boolean
  onClick: () => void
}) {
  const id = useId()
  return (
    <div className={warn ? 'sb-menu-item warn' : 'sb-menu-item'}>
      <button type="button" aria-describedby={hint ? `${id}-hint` : undefined} disabled={disabled} onClick={onClick}>
        <Icon name={icon} />
        <b>{label}</b>
      </button>
      {/* Over the button, not in it: the button's name is its label (WCAG 2.5.3), and a tap here still reaches it. */}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  )
}
