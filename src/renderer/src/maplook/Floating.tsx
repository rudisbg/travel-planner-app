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

/** How far a card can be from its dot before a line shows which one it belongs to, in pixels. */
const NEAR = 24
/** Where the scale and the button with the credits are, counted from the corner of the free part. */
const SCALE = { w: 115, h: 75 }

/** Cards that lie next to their place on the map and move along with it. Where it gets crowded some show only their name. */
export function Floating({ notes, free, bare = [], way = [] }: { notes: Note[]; free: Area; bare?: Point[]; /** The line of the route, which stays in sight where it can. */ way?: Point[] }) {
  const map = useMap()
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState<string | null>(null)
  const lines = useRef<SVGSVGElement>(null)
  const now = useRef({ notes, free, open, bare, way })
  now.current = { notes, free, open, bare, way }
  const sizes = useRef<{ card: { w: number; h: number } | null; name: { w: number; h: number } }[]>([])
  const away = useRef<{ x: number; y: number }[]>([])
  const elements = (): HTMLElement[] => [...box.current!.children] as HTMLElement[]

  const draw = useCallback(() => {
    const { clientWidth, clientHeight } = map.getContainer()
    elements().forEach((el, i) => {
      const { at } = now.current.notes[i]!, from = away.current[i]
      const dot = map.project([at.lon, at.lat])
      const shows = from !== undefined && dot.x >= 0 && dot.y >= 0 && dot.x <= clientWidth && dot.y <= clientHeight
      el.style.visibility = shows ? '' : 'hidden'
      const line = lines.current!.children[i] as SVGLineElement
      line.style.visibility = 'hidden'
      if (!from) return
      el.style.transform = `translate(${Math.round(dot.x + from.x)}px, ${Math.round(dot.y + from.y)}px)`
      // From the dot to the closest spot of the card.
      const size = el.dataset.small === 'true' ? sizes.current[i]!.name : sizes.current[i]!.card ?? sizes.current[i]!.name
      const to = { x: Math.max(from.x, Math.min(0, from.x + size.w)), y: Math.max(from.y, Math.min(0, from.y + size.h)) }
      const far = Math.hypot(to.x, to.y)
      if (!shows || far < NEAR) return
      line.style.visibility = ''
      for (const [name, value] of [['x1', dot.x + (to.x / far) * 11], ['y1', dot.y + (to.y / far) * 11], ['x2', dot.x + to.x], ['y2', dot.y + to.y]] as const) line.setAttribute(name, String(Math.round(value)))
    })
  }, [map])
  const settle = useCallback(() => {
    const { notes, free, open, bare, way } = now.current
    const { clientWidth: w, clientHeight: h } = map.getContainer()
    const dots = notes.map((n) => map.project([n.at.lon, n.at.lat]))
    const seen = dots.flatMap((d, i) => (d.x >= 0 && d.y >= 0 && d.x <= w && d.y <= h ? [i] : []))
    const line: { x: number; y: number }[] = []
    for (const p of way) {
      const at = map.project([p.lon, p.lat]), last = line.at(-1)
      if (!last || Math.hypot(at.x - last.x, at.y - last.y) >= 10) line.push(at)
    }
    const spots = placeNotes(seen.map((i) => dots[i]!), seen.map((i) => sizes.current[i]!.card), seen.map((i) => sizes.current[i]!.name),
      { left: free.left, top: free.top, right: w - free.right, bottom: h - free.bottom }, seen.findIndex((i) => notes[i]!.key === open), 
      { bare: bare.map((p) => map.project([p.lon, p.lat])), way: line, boxes: [{ x: w - SCALE.w, y: h - free.bottom - SCALE.h, ...SCALE }] })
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

  return <>
    <svg className="note-lines" ref={lines} aria-hidden="true">{notes.map((n) => <line key={n.key} />)}</svg>
    <div className="floating" ref={box}>
      {notes.map((n) => (
        <div key={n.key} className={'note ' + (n.className ?? '')} data-open={n.key === open || undefined}>
          {n.card && <div className="card">{n.card}</div>}
          <button className="note-name" onClick={() => (n.onName ? n.onName() : setOpen(n.key))}>{n.name}</button>
        </div>
      ))}
    </div>
  </>
}
