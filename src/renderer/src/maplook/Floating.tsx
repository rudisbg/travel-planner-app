import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { placeNotes, type Area } from '../../../shared/note-places'
import type { Point } from '../../../shared/spots'
import { useMap } from '../map/MapView'

export interface Note {
  key: string
  at: Point
  name: string
  /** What is on its card. Without it there is only its name, which does something by itself. */
  card?: ReactNode
  onName?: () => void
  className?: string
}

/** Cards that lie next to their place on the map and move along with it. Where it gets crowded some show only their name. */
export function Floating({ notes, free, bare = [] }: { notes: Note[]; free: Area; bare?: Point[] }) {
  const map = useMap()
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState<string | null>(null)
  const now = useRef({ notes, free, open, bare })
  now.current = { notes, free, open, bare }
  const sizes = useRef<{ card: { w: number; h: number } | null; name: { w: number; h: number } }[]>([])
  const away = useRef<{ x: number; y: number }[]>([])
  const elements = (): HTMLElement[] => [...box.current!.children] as HTMLElement[]

  const draw = useCallback(() => {
    const { clientWidth, clientHeight } = map.getContainer()
    elements().forEach((el, i) => {
      const { at } = now.current.notes[i]!, from = away.current[i]
      const dot = map.project([at.lon, at.lat])
      el.style.visibility = from && dot.x >= 0 && dot.y >= 0 && dot.x <= clientWidth && dot.y <= clientHeight ? '' : 'hidden'
      if (from) el.style.transform = `translate(${Math.round(dot.x + from.x)}px, ${Math.round(dot.y + from.y)}px)`
    })
  }, [map])
  const settle = useCallback(() => {
    const { notes, free, open, bare } = now.current
    const { clientWidth: w, clientHeight: h } = map.getContainer()
    const dots = notes.map((n) => map.project([n.at.lon, n.at.lat]))
    const seen = dots.flatMap((d, i) => (d.x >= 0 && d.y >= 0 && d.x <= w && d.y <= h ? [i] : []))
    const spots = placeNotes(seen.map((i) => dots[i]!), seen.map((i) => sizes.current[i]!.card), seen.map((i) => sizes.current[i]!.name),
      { left: free.left, top: free.top, right: w - free.right, bottom: h - free.bottom }, seen.findIndex((i) => notes[i]!.key === open), bare.map((p) => map.project([p.lon, p.lat])))
    away.current = []
    seen.forEach((i, n) => {
      away.current[i] = { x: spots[n]!.x - dots[i]!.x, y: spots[n]!.y - dots[i]!.y }
      elements()[i]!.dataset.small = String(!spots[n]!.full)
    })
    draw()
  }, [map, draw])

  useLayoutEffect(() => {
    // Everything is measured at its full size first.
    sizes.current = elements().map((el) => {
      const size = (small: boolean): { w: number; h: number } => { el.dataset.small = String(small); return { w: el.offsetWidth, h: el.offsetHeight } }
      return { name: size(true), card: el.querySelector('.card') ? size(false) : null }
    })
    settle()
  })
  // Before the map is moved to its first view, or that move would be missed.
  useLayoutEffect(() => {
    const close = (): void => setOpen(null)
    map.on('move', draw)
    map.on('moveend', settle)
    map.on('click', close)
    return () => { map.off('move', draw); map.off('moveend', settle); map.off('click', close) }
  }, [map, draw, settle])

  return (
    <div className="floating" ref={box}>
      {notes.map((n) => (
        <div key={n.key} className={'note ' + (n.className ?? '')} data-open={n.key === open || undefined}>
          {n.card && <div className="card">{n.card}</div>}
          <button className="note-name" onClick={() => (n.onName ? n.onName() : setOpen(n.key))}>{n.name}</button>
        </div>
      ))}
    </div>
  )
}
