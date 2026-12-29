import { metersBetween, type Point } from './spots'
import { wayOf, type Part, type Way } from './transport'
import { TRAVEL_KINDS, type PlaceAt } from './types'
import { pointsOf } from './where'

/** One train, bus or flight of a part, as a line on the map. */
export interface Hop { from: string; to: string; a: Point; b: Point; way: Way | null }
/**
 * A part of the trip as the trains, buses and flights it takes, one after the other. A stop that isn't on the map yet is
 * passed over, so the line goes on to the next one that is.
 */
export function hopsOf(part: Part, from: Point | null, to: Point | null, places: PlaceAt[]): Hop[] {
  const rides = part.items.filter((i) => TRAVEL_KINDS.includes(i.kind))
  if (rides.length < 2) return from && to ? [{ from: part.from, to: part.to, a: from, b: to, way: part.way }] : []
  const out: Hop[] = []
  let at = from && { name: part.from, p: from }
  rides.forEach((ride, i) => {
    const last = i === rides.length - 1
    const end = last ? to && { name: part.to, p: to } : ((): { name: string; p: Point } | null => {
      const here = pointsOf(ride, places).end, next = rides[i + 1]!
      const there = pointsOf(next, places).start
      return here ? { name: ride.endPlace, p: here } : there ? { name: next.place, p: there } : null
    })()
    if (!end) return
    if (at && metersBetween(at.p, end.p) > 300) out.push({ from: at.name, to: end.name, a: at.p, b: end.p, way: wayOf(ride.kind) })
    at = end
  })
  return out
}
