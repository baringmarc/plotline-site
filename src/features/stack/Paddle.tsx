/** A player as a paddle with their initial (T10.3a). Decoration: the name is always beside it as text. */
export function Paddle({ name, tone = 'plain', height = 46 }: { name: string; tone?: 'a' | 'b' | 'plain'; height?: number }) {
  const initial = (Array.from(name.trim())[0] ?? '').toLocaleUpperCase()
  return (
    <svg className={`sb-paddle ${tone}`} viewBox="0 0 40 56" height={height} width={(height * 40) / 56} aria-hidden="true">
      <rect className="sb-paddle-grip" x="15.5" y="36" width="9" height="18" rx="3.5" />
      <rect className="sb-paddle-face" x="3" y="2" width="34" height="38" rx="13" />
      <text x="20" y="27.5" textAnchor="middle">
        {initial}
      </text>
    </svg>
  )
}
