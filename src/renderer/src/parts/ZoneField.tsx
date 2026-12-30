import { useEffect, useId, useRef, useState } from 'react'
import { findZones, zoneNow, zoneText } from '../../../shared/zones'

/** A time zone, found by typing a city or country. With "none" it can be left open. "near" is where the trip goes, so the time zones of that country come first. */
export function ZoneField({ id, value, near, none, onChange }: { id: string; value: string; near: string; none?: string; onChange: (zone: string) => void }) {
  /** Null while nobody is choosing. */
  const [typed, setTyped] = useState<string | null>(null)
  const [at, setAt] = useState(0)
  const list = useId()
  const box = useRef<HTMLUListElement>(null)
  const text = value ? zoneText(value) : none ?? ''
  const open = typed !== null
  const found = open ? [...(none && !typed ? [{ zone: '', country: '' }] : []), ...findZones(typed, near)] : []
  useEffect(() => { box.current?.children[at]?.scrollIntoView({ block: 'nearest' }) }, [at, open])
  const type = (words: string | null): void => { setTyped(words); setAt(0) }
  const pick = (zone: string): void => { type(null); if (zone !== zoneNow(value)) onChange(zone) }
  return (
    <div className="place-field zone-field" onBlur={() => type(null)}>
      <input id={id} role="combobox" aria-expanded={open} aria-controls={list} aria-autocomplete="list" aria-activedescendant={found.length ? `${list}-${at}` : undefined}
        autoComplete="off" spellCheck={false} value={typed || (open ? '' : text)} placeholder={open ? text : undefined}
        onFocus={() => type('')} onClick={() => { if (!open) type('') }} onChange={(e) => type(e.target.value)}
        // Looking for one is no change yet.
        onInput={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (!open) { if (e.key === 'ArrowDown') { e.preventDefault(); type('') } return }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            if (found.length) setAt((at + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length)
          } else if (e.key === 'Enter') {
            // Without a word there is nothing to choose, and the form is saved as it is.
            if (!typed && !at) return
            e.preventDefault()
            if (found[at]) pick(found[at].zone)
          } else if (e.key === 'Escape') {
            // The window that the field is in stays open.
            e.preventDefault()
            e.stopPropagation()
            type(null)
          }
        }} />
      {open && (
        <ul id={list} ref={box} role="listbox" aria-label="Time zones" onPointerDown={(e) => e.preventDefault()}>
          {found.map((z, i) => <li key={z.zone} id={`${list}-${i}`} role="option" aria-selected={i === at} onClick={() => pick(z.zone)}><b>{z.zone ? zoneText(z.zone) : none}</b>{z.country && <small>{z.country}</small>}</li>)}
          {!found.length && <li className="nothing">No time zone with that name.</li>}
        </ul>
      )}
    </div>
  )
}
