import { metersBetween, type Point } from './spots'
import { wayOf, type Part, type Way } from './transport'
import { TRAVEL_KINDS, type Item, type PlaceAt } from './types'
import { pointsOf } from './where'

/** One train, bus or flight of a part, as a line on the map. */
export interface Hop { from: string; to: string; a: Point; b: Point; way: Way | null }
const ridesOf = (part: Part): Item[] => part.items.filter((i) => TRAVEL_KINDS.includes(i.kind))
/**
 * A part of the trip as the trains, buses and flights it takes, one after the other. A stop that isn't on the map yet is
 * passed over, so the line goes on to the next one that is.
 */
export function hopsOf(part: Part, from: Point | null, to: Point | null, places: PlaceAt[]): Hop[] {
  const rides = ridesOf(part)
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

/** Where somebody lives, as one of their flights tells. Without a point it still has to be looked up. */
interface Home { name: string; at: Point | null }
/** Whether this is a flight from or to home. */
export const fliesHome = (part: Part): boolean => (!part.from || !part.to) && (part.way === 'flight' || part.items.some((i) => i.kind === 'flight'))

/** The town at home, from the flight itself or else from the first of the others that tells. */
export function homeOf(part: Part, others: Part[]): Home | null {
  for (const p of [part, ...others]) {
    if (!fliesHome(p)) continue
    const rides = ridesOf(p)
    const ride = p.from ? rides.at(-1) : rides[0]
    const name = (ride && (p.from ? ride.endPlace : ride.place)) || p.leg?.home || ''
    if (!name.trim()) continue
    const [lat, lon] = ride ? (p.from ? [ride.endLat, ride.endLon] : [ride.lat, ride.lon]) : [null, null]
    return { name: name.trim(), at: lat !== null && lon !== null ? { lat, lon } : null }
  }
  return null
}

/** A flight from or to home, all the way. "town" is the place of the trip that it leads to or comes from. */
export function homeHops(part: Part, home: { name: string; at: Point }, town: Point | null, places: PlaceAt[]): Hop[] {
  const whole = { ...part, from: part.from || home.name, to: part.to || home.name }
  const [ride, ...more] = ridesOf(part)
  if (more.length || !ride) return hopsOf(whole, part.from ? town : home.at, part.to ? town : home.at, places)
  // It can land in another town than the one where the trip begins.
  const { start, end } = pointsOf(ride, places)
  const a = part.from ? start ?? town : home.at, b = part.to ? end ?? town : home.at
  return a && b ? [{ from: (part.from && ride.place) || whole.from, to: (part.to && ride.endPlace) || whole.to, a, b, way: wayOf(ride.kind) }] : []
}
