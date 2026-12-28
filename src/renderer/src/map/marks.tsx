import { useEffect, useState } from 'react'
import { SPOT_COLORS } from '../../../shared/kml'
import type { Point, RouteStop, SpotType } from '../../../shared/spots'
import type { Spot } from '../../../shared/types'
import { Lines, Mark, useMap, type Line } from './MapView'
import { withoutNames } from './style'
import type { MapWay } from './use-route'

const PICTURES: Record<SpotType, string> = {
  nature: 'M1.5 13 L6 4.5 L9 9.5 L11 6.5 L14.5 13Z',
  food: 'M3 5H11V9A3 3 0 0 1 8 12H6A3 3 0 0 1 3 9Z M11 6H13V9H11',
  drinks: 'M4 2.5H12L8 8Z M8 8V13 M5 13.5H11',
  cultural: 'M2 6 L8 2.5 L14 6Z M4 6V12 M8 6V12 M12 6V12 M2 13H14',
  swimming: 'M1.5 6 q1.6-2 3.2 0 t3.2 0 3.2 0 3.2 0 M1.5 10.5 q1.6-2 3.2 0 t3.2 0 3.2 0 3.2 0',
  shop: 'M3 5.5H13L12 13.5H4Z M5.5 5.5V4.5A2.5 2.5 0 0 1 10.5 4.5V5.5'
}
const LINE = { fill: 'none', stroke: '#fff', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

/** The round sign of a type of place, as in the list. */
export const TypeDot = ({ type }: { type: SpotType }) => (
  <span className="dot" style={{ background: SPOT_COLORS[type] }}><svg viewBox="0 0 16 16" width="17" height="17" {...LINE} aria-hidden="true"><path d={PICTURES[type]} /></svg></span>
)

export const Pin = ({ spot, picked, onPick, onDrop }: { spot: Spot; picked: boolean; onPick: () => void; onDrop?: (at: Point) => void }) => (
  <Mark at={spot} anchor="bottom" front={picked} onDrop={onDrop}>
    <button className="pin" aria-label={`${spot.name}, ${spot.kind}`} aria-pressed={picked} onClick={onPick}>
      <svg viewBox="0 0 34 44" width="34" height="44" aria-hidden="true">
        <path d="M17 43C9 32 2 25 2 16.500a15 15 0 0 1 30 0C32 25 25 32 17 43z" fill={SPOT_COLORS[spot.type]} stroke="#fff" strokeWidth="2" />
        <g transform="translate(8.500 8) scale(1.060)" {...LINE}><path d={PICTURES[spot.type]} /></g>
      </svg>
      <span>{spot.name}</span>
    </button>
  </Mark>
)

export const Trails = ({ spots }: { spots: Spot[] }) => (
  <Lines id="trails" color={SPOT_COLORS.food} width={3.5} lines={spots.flatMap((s) => (s.trail?.lines ?? []).map((points): Line => ({ points })))} />
)

const lines = (ways: MapWay[]): Line[] => ways.flatMap((w) => (w.points ? [{ points: w.points, dashed: w.gap }] : []))

/**
 * The way from place to place, along the roads, rails and water it takes. A part that has no transport yet is drawn with
 * gaps. With "lit" one part stands out from the others.
 */
export function Route({ route, ways, lit = null, onPick, onDrop }: {
  route: RouteStop[]; ways: MapWay[]; lit?: string | null; onPick?: (name: string) => void; onDrop?: (name: string, at: Point) => void
}) {
  const map = useMap()
  const [, redraw] = useState(0)
  useEffect(() => {
    const again = (): void => redraw((n) => n + 1)
    map.on('zoomend', again)
    return () => { map.off('zoomend', again) }
  }, [map])
  const names = JSON.stringify(route.map((s) => s.name))
  useEffect(() => withoutNames(map, JSON.parse(names)), [map, names])
  const flat = route.map((s) => map.project([s.lon, s.lat]))
  // A name moves above its dot when the place right below would cover it.
  const above = (i: number): boolean => flat.some((p, j) => j !== i && Math.abs(p.x - flat[i]!.x) < 130 && p.y > flat[i]!.y && p.y - flat[i]!.y < 48)
  // A place that the trip comes back to gets one dot.
  const once = route.filter((s, i) => route.findIndex((o) => o.lat === s.lat && o.lon === s.lon) === i)
  return <>
    <Lines id="route-rest" color={SPOT_COLORS.route} width={3.5} opacity={0.35} lines={lit === null ? [] : lines(ways.filter((w) => w.key !== lit))} />
    <Lines id="route" color={SPOT_COLORS.route} width={4} lines={lines(ways.filter((w) => lit === null || w.key === lit))} />
    {once.map((s) => {
      const look = 'stop-dot' + (s.booked ? ' booked' : '') + (above(route.indexOf(s)) ? ' above' : '')
      const inside = <><i /><b>{s.name}</b></>
      return <Mark key={s.name} at={s} onDrop={onDrop && ((at) => onDrop(s.name, at))}>{onPick ? <button className={look} onClick={() => onPick(s.name)}>{inside}</button> : <div className={look}>{inside}</div>}</Mark>
    })}
  </>
}
