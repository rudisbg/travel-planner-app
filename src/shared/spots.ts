import { plainNumber } from './money'
import type { Stretch } from './places'
import type { PlaceAt, Trail } from './types'

/** What can be saved on the map, with the kinds of each type. The first kind is the one a new place starts with. */
export const SPOT_TYPES = {
  nature: { label: 'Nature', kinds: ['Viewpoint', 'Hike', 'Waterfall', 'Gorge', 'Cave', 'National park', 'Park or garden', 'Zoo or aquarium', 'Other'] },
  adventure: { label: 'Adventure', kinds: ['Climbing or via ferrata', 'Kayak or rafting', 'Cycling', 'Skiing', 'Zipline or ropes course', 'Other'] },
  food: { label: 'Food', kinds: ['Restaurant', 'Café', 'Street food', 'Bakery', 'Dessert or ice cream', 'Other'] },
  drinks: { label: 'Drinks', kinds: ['Bar', 'Pub', 'Brewery', 'Winery or wine bar', 'Other'] },
  cultural: { label: 'Cultural', kinds: ['Museum', 'Gallery', 'Theatre', 'Castle', 'Church or temple', 'Old town', 'Architecture', 'Ruins', 'Other'] },
  entertainment: { label: 'Entertainment', kinds: ['Concert', 'Festival', 'Theme park', 'Arcade', 'Sports event', 'Cinema', 'Nightclub', 'Other'] },
  swimming: { label: 'Swimming', kinds: ['Lake', 'Beach', 'River', 'Natural pool', 'Snorkelling or diving', 'Pool or water park', 'Other'] },
  relax: { label: 'Relax', kinds: ['Spa or sauna', 'Hot spring', 'Other'] },
  shop: { label: 'Shop', kinds: ['Market', 'Groceries', 'Clothes', 'Souvenirs', 'Other'] }
} as const
export type SpotType = keyof typeof SPOT_TYPES
export const SPOT_TYPE_NAMES = Object.keys(SPOT_TYPES) as SpotType[]
export const kindsOf = (type: SpotType): readonly string[] => SPOT_TYPES[type].kinds

/** Kinds that had another name before version 0.5.1, for places saved back then and for an AI that still uses them. */
export function newKind(type: string, kind: string, name: string): { type: string; kind: string } {
  if (type === 'nature' && kind === 'Zoo') return { type, kind: 'Zoo or aquarium' }
  if (type === 'drinks' && kind === 'Wine') return { type, kind: 'Winery or wine bar' }
  if (type === 'drinks' && kind === 'Coffee or tea') return { type: 'food', kind: 'Café' }
  if (type === 'cultural' && kind === 'Architecture or ruins') return { type, kind: /ruin|roman\b|romans\b|ancient/i.test(name) ? 'Ruins' : 'Architecture' }
  return { type, kind }
}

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
  const text = plainNumber(n, n < 10 ? 1 : 0)
  return `${text} ${unit === 'km' ? 'km' : text === '1' ? 'mile' : 'miles'}`
}
/** "640 m" or "2,100 ft" */
export const height = (meters: number, unit: DistanceUnit): string =>
  unit === 'km' ? `${plainNumber(Math.round(meters))} m` : `${plainNumber(Math.round(meters / 0.3048))} ft`

/** Names are compared without capitals and outer spaces, the way people mean them. */
export const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

export interface RouteStop extends Point {
  name: string
  /** Every night there has a booked stay. */
  booked: boolean
}

/** The places of a trip that are on the map, in the order you visit them. */
export function routeOf(list: Stretch[], places: PlaceAt[]): RouteStop[] {
  return list.flatMap((s) => {
    const at = places.find((p) => sameName(p.name, s.name))
    return at ? [{ name: s.name, lat: at.lat, lon: at.lon, booked: s.sleeps.every((b) => b.sleep.state === 'booked') }] : []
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

/**
 * Puts what would lie on top of each other together. "At" is where each one is on the screen, and "apart" how far they have
 * to be from each other. Each group is a list of positions in the given list, and most hold only one.
 */
export function together(at: { x: number; y: number }[], apart: { x: number; y: number }): number[][] {
  const groups: { x: number; y: number; members: number[] }[] = []
  at.forEach((p, i) => {
    const group = groups.find((g) => Math.abs(g.x - p.x) < apart.x && Math.abs(g.y - p.y) < apart.y)
    if (!group) return groups.push({ ...p, members: [i] })
    const n = group.members.push(i)
    group.x += (p.x - group.x) / n
    group.y += (p.y - group.y) / n
  })
  return groups.map((g) => g.members)
}
