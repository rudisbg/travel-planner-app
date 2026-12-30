import { useEffect, useId, useRef, useState } from 'react'
import { googleLinkIn } from '../../../shared/google-link'
import { simple } from '../../../shared/names'
import type { Point } from '../../../shared/spots'
import type { FoundPlace, Result, Spot } from '../../../shared/types'
import { askAgain } from './ask-again'

/** What tells places with the same name apart, such as "town, Slovenia". */
export const aboutPlace = (f: FoundPlace): string => [f.town ?? f.kind?.toLowerCase(), f.detail].filter(Boolean).join(', ')

/** A place that is saved for the trip already. It can be one of the spots on the map. */
export type Known = FoundPlace & { spot?: Spot }

/**
 * A place that is suggested while it is typed, towns first. Picking a suggestion also says where it is. Anything else can
 * still be typed, such as the name of a hut. With "several" the text is a list, and the last place in it is looked up.
 */
export function PlaceField({ id, value, near = null, several = false, placeholder, label, known = NOTHING, search, openLink, onChange, onPick, onDone }: {
  id?: string; value: string; near?: Point | null; several?: boolean; placeholder?: string; label?: string
  /** What the trip has already. These come before anything that is found on the internet. */
  known?: Known[]
  /** Looks for something else than a place to stay. */
  search?: (words: string) => Promise<Result<FoundPlace[]>>
  /** Opens a Google Maps link that is pasted here. */
  openLink?: (text: string) => Promise<Result<FoundPlace>>
  onChange: (text: string) => void; onPick: (text: string, found: Known) => void
  /** The person left the field, or pressed Enter without picking a suggestion. */
  onDone?: () => void
}) {
  const [online, setOnline] = useState<FoundPlace[]>([])
  const [error, setError] = useState('')
  const [at, setAt] = useState(-1)
  /** What was typed last. Suggestions only come for that, not for a value that was already there. */
  const [typed, setTyped] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const list = useId()
  const lat = near?.lat, lon = near?.lon
  const words = (several ? value.split(',').at(-1)! : value).trim()
  const link = openLink && typed !== null ? googleLinkIn(words) : null
  const ask = useRef(search)
  ask.current = search
  const latest = useRef({ openLink, pick: (_: Known): void => {} })

  useEffect(() => {
    setAt(-1)
    setError('')
    if (typed === null) { setOnline([]); return }
    let old = false
    if (link) {
      setOnline([])
      void latest.current.openLink!(words).then((r) => {
        if (old) return
        if (r.ok) latest.current.pick(r.value)
        else setError(r.error)
      })
      return () => { old = true }
    }
    if (words.length < 3) { setOnline([]); return }
    // Waits until the person stops typing, so the free search service isn't asked for every letter.
    return askAgain(() => (ask.current ? ask.current(words) : window.planner.call('suggestTowns', words, lat === undefined || lon === undefined ? null : { lat, lon })), (r) => {
      setOnline(r.ok ? r.value : [])
      setError(r.ok ? '' : `${r.error} You can also just type the place.`)
    }, 300)
  }, [typed, words, link, lat, lon])

  const mine = typed === null || link || !words ? [] : known.filter((k) => (' ' + simple(k.name)).includes(' ' + simple(words))).slice(0, 4)
  const found: Known[] = [...mine, ...online.filter((f) => !mine.some((m) => simple(m.name) === simple(f.name) && Math.abs(m.lat - f.lat) < 0.05 && Math.abs(m.lon - f.lon) < 0.05))].slice(0, 8)

  const close = (): void => { setTyped(null); setOnline([]) }
  const pick = (f: Known): void => {
    const before = value.split(',').slice(0, -1).map((s) => s.trim()).filter(Boolean)
    close()
    onPick(several ? [...before, f.name].join(', ') : f.name, f)
  }
  latest.current = { openLink, pick }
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
            <li key={i} id={`${list}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(f)}><b>{f.name}</b><small>{i < mine.length ? ['Saved for this trip', f.kind?.toLowerCase()].filter(Boolean).join(', ') : aboutPlace(f)}</small></li>
          ))}
        </ul>
      )}
      {link && !error && <p className="hint" role="status">Opening the link…</p>}
      {error && <p className="hint warn" role="alert">{error}</p>}
    </div>
  )
}
const NOTHING: Known[] = []
