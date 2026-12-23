/** The court from above: the kitchen, the service boxes and the net (T10.3a). Decoration behind the names. */
export function CourtLines({ singles }: { singles: boolean }) {
  return (
    <svg className="sb-lines" viewBox="0 0 440 200" preserveAspectRatio="none" aria-hidden="true">
      <rect x="150" y="0" width="140" height="200" />
      {/* In singles the name stands across both boxes, so the line between them is left out. */}
      <path d={singles ? 'M150 0V200M290 0V200' : 'M150 0V200M290 0V200M0 100H150M290 100H440'} />
      <path className="sb-net" d="M220 0V200" />
    </svg>
  )
}
