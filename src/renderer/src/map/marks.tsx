import { useEffect, useState, type ReactNode } from 'react'
import type { MapMouseEvent } from 'maplibre-gl'
import { SPOT_COLORS } from '../../../shared/kml'
import { cornersOf, together, type Point, type RouteStop, type SpotType } from '../../../shared/spots'
import type { Spot } from '../../../shared/types'
import { themed } from '../look'
import { Lines, Mark, onMark, useMap, type Line } from './MapView'
import { withoutNames } from './style'
import type { MapWay, Passing } from './use-route'

const PICTURES: Record<SpotType, string> = {
  nature: 'M1.5 13 L6 4.5 L9 9.5 L11 6.5 L14.5 13Z',
  adventure: 'M3.5 13.5 L8 3 L12.5 13.5 M5.600 8.700 H10.400 M8 3 V1.5',
  food: 'M3 5H11V9A3 3 0 0 1 8 12H6A3 3 0 0 1 3 9Z M11 6H13V9H11',
  drinks: 'M4 2.5H12L8 8Z M8 8V13 M5 13.5H11',
  cultural: 'M2 6 L8 2.5 L14 6Z M4 6V12 M8 6V12 M12 6V12 M2 13H14',
  entertainment: 'M8 2 L9.700 6.100 L14 6.400 L10.700 9.200 L11.700 13.500 L8 11.200 L4.300 13.500 L5.300 9.200 L2 6.400 L6.300 6.100Z',
  swimming: 'M1.5 6 q1.6-2 3.2 0 t3.2 0 3.2 0 3.2 0 M1.5 10.5 q1.6-2 3.2 0 t3.2 0 3.2 0 3.2 0',
  relax: 'M2.5 12.5H13.5 M5 9.500q-1.400-1.500 0-3t0-3 M8 9.500q-1.400-1.500 0-3t0-3 M11 9.500q-1.400-1.500 0-3t0-3',
  shop: 'M3 5.5H13L12 13.5H4Z M5.5 5.5V4.5A2.5 2.5 0 0 1 10.5 4.5V5.5'
}
/** What has no type is in the colour of what is booked. */
const paint = (type: SpotType | ''): string => (type ? SPOT_COLORS[type] : 'var(--booked-fill)')
const ink = (type: SpotType | ''): string => (type ? '#fff' : 'var(--booked-text)')
const LINE = { fill: 'none', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

/** The round sign of a type of place, as in the list. */
export const TypeDot = ({ type }: { type: SpotType | '' }) => (
  <span className="dot" style={{ background: paint(type) }}><svg viewBox="0 0 16 16" width="17" height="17" {...LINE} stroke={ink(type)} aria-hidden="true"><path d={type ? PICTURES[type] : PLAIN} /></svg></span>
)

/** What a pin shows: a saved place, or a thing to do from the calendar. */
export interface Pinned extends Point { name: string; type: SpotType | ''; kind: string }
/** A plan without a category gets a ticket. */
const PLAIN = 'M2 5.5H14V7.200a1 1 0 0 0 0 1.800V11H2V9a1 1 0 0 0 0-1.800Z M9.500 5.500V11'

const Pin = ({ spot, picked, shift, onPick, onDrop }: { spot: Pinned; picked: boolean; shift?: { x: number; y: number }; onPick: () => void; onDrop?: (at: Point) => void }) => (
  <Mark at={spot} anchor="bottom" shift={shift} front={picked || shift !== undefined} onDrop={onDrop}>
    <button className="pin" aria-label={[spot.name, spot.kind].filter(Boolean).join(', ')} aria-pressed={picked} onClick={onPick}>
      <svg viewBox="0 0 34 44" width="34" height="44" aria-hidden="true">
        <path d="M17 43C9 32 2 25 2 16.500a15 15 0 0 1 30 0C32 25 25 32 17 43z" fill={paint(spot.type)} stroke="#fff" strokeWidth="2" />
        <g transform="translate(8.500 8) scale(1.060)" {...LINE} stroke={ink(spot.type)}><path d={spot.type ? PICTURES[spot.type] : PLAIN} /></g>
      </svg>
      <span>{spot.name}</span>
    </button>
  </Mark>
)

/** Pins closer together than this would cover each other. */
const APART = { x: 28, y: 34 }
/** From here on zooming in further helps little. */
const CLOSEST = 17

/**
 * All pins. The ones that would cover each other are one round sign with their number. A click on it zooms in until they
 * come apart, and what lies in the same spot is spread out around it. The picked one always has its own pin.
 */
export function Pins<T extends Pinned & { id: string }>({ spots, picked, onPick, onDrop }: { spots: T[]; picked: string | null; onPick: (spot: T) => void; onDrop: (spot: T, at: Point) => void }) {
  const map = useMap()
  const [, redraw] = useState(0)
  const [spread, setSpread] = useState<string | null>(null)
  useEffect(() => {
    let zoom = map.getZoom()
    const again = (): void => {
      if (Math.abs(map.getZoom() - zoom) < 0.01) return
      zoom = map.getZoom()
      setSpread(null)
      redraw((n) => n + 1)
    }
    const close = (e: MapMouseEvent): void => { if (!onMark(e.originalEvent)) setSpread(null) }
    map.on('zoomend', again)
    map.on('click', close)
    return () => { map.off('zoomend', again); map.off('click', close) }
  }, [map])
  const dots = spots.map((s) => map.project([s.lon, s.lat]))
  const groups = together(dots, APART).map((g) => ({ key: g.map((i) => spots[i]!.id).join(), all: g.map((i) => spots[i]!), dots: g.map((i) => dots[i]!) }))
  const pin = (s: T, shift?: { x: number; y: number }): ReactNode => <Pin key={s.id} spot={s} shift={shift} picked={s.id === picked} onPick={() => onPick(s)} onDrop={(at) => onDrop(s, at)} />
  return <>{groups.map(({ key, all, dots }) => {
    if (all.length === 1) return pin(all[0]!)
    const reach = Math.max(38, all.length * 8)
    if (key === spread) return all.map((s, i) => pin(s, { x: Math.round(reach * Math.sin((2 * Math.PI * i) / all.length)), y: Math.round(-reach * Math.cos((2 * Math.PI * i) / all.length)) }))
    const chosen = all.find((s) => s.id === picked), rest = all.filter((s) => s !== chosen)
    const middle = { lat: rest.reduce((n, s) => n + s.lat, 0) / rest.length, lon: rest.reduce((n, s) => n + s.lon, 0) / rest.length }
    const open = (): void => {
      // How far apart they are when the map is as close as is useful.
      const wide = (of: (d: { x: number; y: number }) => number): number => (Math.max(...dots.map(of)) - Math.min(...dots.map(of))) * 2 ** (CLOSEST - map.getZoom())
      if (wide((d) => d.x) < APART.x && wide((d) => d.y) < APART.y) return setSpread(key)
      const { clientWidth: w, clientHeight: h } = map.getContainer()
      const side = Math.min(w, h) * 0.22
      map.fitBounds(cornersOf(all)!, { padding: { top: side + 40, bottom: side, left: side + (w > 900 ? w * 0.15 : 0), right: side }, maxZoom: CLOSEST, duration: 500 })
    }
    return [chosen && pin(chosen), (
      <Mark key={key} at={middle} anchor="bottom" shift={chosen && { x: 26, y: 0 }}>
        <button className="pin-group" aria-label={`${rest.length} places close together: ${rest.map((s) => s.name).join(', ')}`} title={rest.map((s) => s.name).join('\n')} onClick={open}>{rest.length}</button>
      </Mark>
    )]
  })}</>
}

export const Trails = ({ spots }: { spots: Spot[] }) => (
  <Lines id="trails" color={SPOT_COLORS.food} width={3.5} lines={spots.flatMap((s) => (s.trail?.lines ?? []).map((points): Line => ({ points })))} />
)

const lines = (ways: MapWay[]): Line[] => ways.flatMap((w) => w.lines.map((points) => ({ points, dashed: w.gap })))

/**
 * The way from place to place, along the roads, rails and water it takes. A part that has no transport yet is drawn with
 * gaps. With "lit" one part stands out from the others.
 */
export function Route({ route, passing = [], ways, lit = null, quiet = false, onPick, onDrop }: {
  route: RouteStop[]; passing?: Passing[]; ways: MapWay[]; lit?: string | null; onPick?: (name: string) => void; onDrop?: (name: string, at: Point) => void
  /** Leaves out the names of the stops, when something else on the map tells them. */
  quiet?: boolean
}) {
  const map = useMap()
  const color = themed('route'), edge = themed('route-case')
  const [, redraw] = useState(0)
  useEffect(() => {
    const again = (): void => redraw((n) => n + 1)
    map.on('zoomend', again)
    return () => { map.off('zoomend', again) }
  }, [map])
  const names = JSON.stringify([...route, ...passing].map((s) => s.name))
  useEffect(() => withoutNames(map, JSON.parse(names)), [map, names])
  const flat = [...route, ...passing].map((s) => map.project([s.lon, s.lat]))
  // A name moves above its dot when the place right below would cover it.
  const above = (i: number): boolean => flat.some((p, j) => j !== i && Math.abs(p.x - flat[i]!.x) < 130 && p.y > flat[i]!.y && p.y - flat[i]!.y < 48)
  // A place that the trip comes back to gets one dot.
  const once = route.filter((s, i) => route.findIndex((o) => o.lat === s.lat && o.lon === s.lon) === i)
  return <>
    {edge !== 'none' && <Lines id="route-edge" color={edge} width={8} opacity={0.85} solid lines={lines(ways.filter((w) => lit === null || w.key === lit))} />}
    <Lines id="route-rest" color={color} width={3.5} opacity={0.35} lines={lit === null ? [] : lines(ways.filter((w) => w.key !== lit))} />
    <Lines id="route" color={color} width={edge === 'none' ? 4 : 4.5} lines={lines(ways.filter((w) => lit === null || w.key === lit))} />
    {passing.map((s, i) => (
      <Mark key={'by ' + s.name} at={s} onDrop={onDrop && !s.change ? (at) => onDrop(s.name, at) : undefined}>
        <div className={'stop-dot' + (s.change ? ' change' : ' booked') + (above(route.length + i) ? ' above' : '')}><i /><b>{s.name}</b></div>
      </Mark>
    ))}
    {once.map((s) => {
      const look = 'stop-dot' + (s.booked ? ' booked' : '') + (above(route.indexOf(s)) ? ' above' : '')
      const inside = <><i />{!quiet && <b>{s.name}</b>}</>
      return <Mark key={s.name} at={s} onDrop={onDrop && ((at) => onDrop(s.name, at))}>{onPick ? <button className={look} onClick={() => onPick(s.name)}>{inside}</button> : <div className={look}>{inside}</div>}</Mark>
    })}
  </>
}
