import { useEffect, useId, useRef, useState } from 'react'
import type { Point } from '../../../shared/spots'
import type { FoundPlace } from '../../../shared/types'

/** What tells places with the same name apart, such as "town, Slovenia". */
export const aboutPlace = (f: FoundPlace): string => [f.town ?? f.kind?.toLowerCase(), f.detail].filter(Boolean).join(', ')

/**
 * A place that is suggested while it is typed, towns first. Picking a suggestion also says where it is. Anything else can
 * still be typed, such as the name of a hut. With "several" the text is a list, and the last place in it is looked up.
 */
export function PlaceField({ id, value, near, several = false, placeholder, label, onChange, onPick, onDone }: {
  id?: string; value: string; near: Point | null; several?: boolean; placeholder?: string; label?: string
  onChange: (text: string) => void; onPick: (text: string, found: FoundPlace) => void
  /** The person left the field, or pressed Enter without picking a suggestion. */
  onDone?: () => void
}) {
  const [found, setFound] = useState<FoundPlace[]>([])
  const [at, setAt] = useState(-1)
  /** What was typed last. Suggestions only come for that, not for a value that was already there. */
  const [typed, setTyped] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const list = useId()
  const lat = near?.lat, lon = near?.lon
  const words = (several ? value.split(',').at(-1)! : value).trim()

  useEffect(() => {
    setAt(-1)
    if (typed === null || words.length < 3) { setFound([]); return }
    let old = false
    // Waits until the person stops typing, so the free search service isn't asked for every letter.
    const timer = setTimeout(() => void window.planner.call('suggestTowns', words, lat === undefined || lon === undefined ? null : { lat, lon }).then((r) => {
      if (!old) setFound(r.ok ? r.value : [])
    }), 300)
    return () => { old = true; clearTimeout(timer) }
  }, [typed, words, lat, lon])

  const close = (): void => { setTyped(null); setFound([]) }
  const pick = (f: FoundPlace): void => {
    const before = value.split(',').slice(0, -1).map((s) => s.trim()).filter(Boolean)
    close()
    onPick(several ? [...before, f.name].join(', ') : f.name, f)
  }
  const open = typed !== null && found.length > 0
  return (
    <div className="place-field" ref={box} onBlur={(e) => { if (!box.current!.contains(e.relatedTarget)) { close(); onDone?.() } }}>
      <input id={id} aria-label={label} role="combobox" aria-expanded={open} aria-controls={list} aria-autocomplete="list" aria-activedescendant={at >= 0 ? `${list}-${at}` : undefined}
        autoComplete="off" value={value} placeholder={placeholder}
        onChange={(e) => { setTyped(e.target.value); onChange(e.target.value) }}
        onKeyDown={(e) => {
          if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault()
            setAt((i) => (e.key === 'ArrowDown' ? (i + 1) % found.length : (i <= 0 ? found.length : i) - 1))
          } else if (open && e.key === 'Escape') {
            // The window that the field is in stays open.
            e.preventDefault()
            e.stopPropagation()
            close()
          } else if (e.key === 'Enter' && open && at >= 0) {
            e.preventDefault()
            pick(found[at]!)
          } else if (e.key === 'Enter') { close(); onDone?.() }
        }} />
      {open && (
        <ul id={list} role="listbox" aria-label="Places">
          {found.map((f, i) => (
            <li key={i} id={`${list}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(f)}><b>{f.name}</b><small>{aboutPlace(f)}</small></li>
          ))}
        </ul>
      )}
    </div>
  )
}
