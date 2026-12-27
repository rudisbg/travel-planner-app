import type { Stretch } from './places'
import type { PlaceAt, Trail } from './types'

/** What can be saved on the map, with the kinds of each type. The first kind is the one a new place starts with. */
export const SPOT_TYPES = {
  nature: { label: 'Nature', kinds: ['Viewpoint', 'Hike', 'Waterfall', 'Zoo', 'Other'] },
  food: { label: 'Food', kinds: ['Restaurant', 'Café', 'Street food', 'Other'] },
  drinks: { label: 'Drinks', kinds: ['Bar', 'Pub', 'Wine', 'Coffee or tea', 'Other'] },
  cultural: { label: 'Cultural', kinds: ['Museum', 'Theatre', 'Architecture or ruins', 'Other'] },
  swimming: { label: 'Swimming', kinds: ['Lake', 'Beach', 'River', 'Other'] },
  shop: { label: 'Shop', kinds: ['Market', 'Groceries', 'Clothes', 'Souvenirs', 'Other'] }
} as const
export type SpotType = keyof typeof SPOT_TYPES
export const SPOT_TYPE_NAMES = Object.keys(SPOT_TYPES) as SpotType[]
export const kindsOf = (type: SpotType): readonly string[] => SPOT_TYPES[type].kinds

/** Fields of a saved place that can be edited. */
export interface SpotFields {
  name: string
  type: SpotType
  kind: string
  lat: number
  lon: number
  note: string
  link: string
}

export interface Point { lat: number; lon: number }

const EARTH = 6_371_000
const rad = (degrees: number): number => (degrees * Math.PI) / 180
/** Meters between two points, over the ground. */
export function metersBetween(a: Point, b: Point): number {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(h)))
}

export type DistanceUnit = 'km' | 'miles'
/** "850 m", "4.2 km", "27 km" or "0.4 miles" */
export function distance(meters: number, unit: DistanceUnit): string {
  if (unit === 'km' && meters < 995) return `${Math.round(meters / 10) * 10} m`
  const n = meters / (unit === 'km' ? 1000 : 1609.344)
  const text = n.toLocaleString('en-GB', { maximumFractionDigits: n < 10 ? 1 : 0 })
  return `${text} ${unit === 'km' ? 'km' : text === '1' ? 'mile' : 'miles'}`
}
/** "640 m" or "2,100 ft" */
export const height = (meters: number, unit: DistanceUnit): string =>
  unit === 'km' ? `${Math.round(meters).toLocaleString('en-GB')} m` : `${Math.round(meters / 0.3048).toLocaleString('en-GB')} ft`

/** Names are compared without capitals and outer spaces, the way people mean them. */
export const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

export interface RouteStop extends Point {
  name: string
  /** Every night there has a booked stay. */
  booked: boolean
  /** Something brings you here from the place before. */
  reached: boolean
}

/** The places of a trip that are on the map, in the order you visit them. */
export function routeOf(list: Stretch[], places: PlaceAt[]): RouteStop[] {
  return list.flatMap((s) => {
    const at = places.find((p) => sameName(p.name, s.name))
    return at ? [{ name: s.name, lat: at.lat, lon: at.lon, booked: s.sleeps.every((b) => b.sleep.state === 'booked'), reached: s.noWayFrom === null }] : []
  })
}

export const nearest = (route: RouteStop[], at: Point): RouteStop | undefined =>
  route.reduce<RouteStop | undefined>((best, stop) => (!best || metersBetween(stop, at) < metersBetween(best, at) ? stop : best), undefined)

export const googleMapsLink = (at: Point): string => `https://www.google.com/maps/search/?api=1&query=${at.lat.toFixed(6)},${at.lon.toFixed(6)}`

/** Every corner of what should be in view. */
export const cornersOf = (points: Point[]): [[number, number], [number, number]] | null => points.length
  ? [[Math.min(...points.map((p) => p.lon)), Math.min(...points.map((p) => p.lat))], [Math.max(...points.map((p) => p.lon)), Math.max(...points.map((p) => p.lat))]]
  : null

const MAX_POINTS = 1500

/** Measures a route and drops points that make no visible difference, so a long recording stays light. */
export function makeTrail(lines: (Point & { up: number | null })[][]): Trail | null {
  const real = lines.filter((l) => l.length > 1)
  if (!real.length) return null
  let meters = 0, climb = 0, heights = false
  for (const line of real) {
    // Heights jump around in a recording. Only a rise of 5 meters or more counts as going up.
    let low = line.find((p) => p.up !== null)?.up ?? null
    line.forEach((p, i) => {
      if (i) meters += metersBetween(line[i - 1]!, p)
      if (p.up === null || low === null) return
      heights = true
      if (p.up >= low + 5) { climb += p.up - low; low = p.up } else if (p.up < low) low = p.up
    })
  }
  const total = real.reduce((n, l) => n + l.length, 0)
  const every = Math.ceil(total / MAX_POINTS)
  const place = (n: number): number => Math.round(n * 1e5) / 1e5
  return {
    lines: real.map((l) => l.filter((_, i) => i % every === 0 || i === l.length - 1).map((p) => [place(p.lon), place(p.lat)])),
    meters: Math.round(meters), climb: heights ? Math.round(climb) : null
  }
}
