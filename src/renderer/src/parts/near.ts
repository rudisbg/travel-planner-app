import { metersBetween, nearest, routeOf, type Point, type RouteStop } from '../../../shared/spots'
import { stretches } from '../../../shared/places'
import type { Snapshot, Trip } from '../../../shared/types'
import type { Known } from './PlaceField'

/** The places a trip stays in that are on the map. With a day, the one where you are then comes first. */
export function staysOf(data: Snapshot, trip: Trip, day?: string | null): RouteStop[] {
  const list = stretches(trip, data.items.filter((i) => i.tripId === trip.id), data.plans.find((p) => p.tripId === trip.id))
  const places = data.places.filter((p) => p.tripId === trip.id)
  const there = day ? list.find((s) => s.from <= day && day < s.to) ?? list.at(-1) : undefined
  return routeOf(there ? [there, ...list.filter((s) => s !== there)] : list, places)
}

/** Where a search for a place leans towards: where you stay, and what is saved on the map. */
export const nearTrip = (data: Snapshot, trip: Trip, day?: string | null): Point[] =>
  [...staysOf(data, trip, day), ...data.spots.filter((s) => s.tripId === trip.id)].map(({ lat, lon }) => ({ lat, lon }))

/** What is saved for a trip, to suggest before anything else. */
export function knownPlaces(data: Snapshot, trip: Trip, travel: boolean): Known[] {
  const towns = data.places.filter((p) => p.tripId === trip.id).map((p): Known => ({ name: p.name, detail: '', lat: p.lat, lon: p.lon, type: null, kind: null, town: 'town' }))
  if (!travel) return [...data.spots.filter((s) => s.tripId === trip.id).map((s): Known => ({ name: s.name, detail: '', lat: s.lat, lon: s.lon, type: s.type, kind: s.kind, town: null, spot: s })), ...towns]
  // A station that another train of this trip uses.
  const stops = data.items.filter((i) => i.tripId === trip.id && i.kind !== 'stay').flatMap((i): Known[] => [
    ...(i.endPlace && i.endLat !== null && i.endLon !== null ? [{ name: i.endPlace, detail: '', lat: i.endLat, lon: i.endLon, type: null, kind: null, town: null }] : []),
    ...(i.endPlace && i.place && i.lat !== null && i.lon !== null ? [{ name: i.place, detail: '', lat: i.lat, lon: i.lon, type: null, kind: null, town: null }] : [])
  ])
  return [...towns, ...stops.filter((s, i) => stops.findIndex((o) => o.name === s.name) === i && !towns.some((t) => t.name === s.name))]
}

/** "Vintgar Gorge, Bled": the name with the place of the trip that it is close to. */
export function placeText(name: string, at: Point, stays: RouteStop[]): string {
  const stop = nearest(stays, at)
  return !stop || metersBetween(stop, at) > 30_000 || name.toLowerCase().includes(stop.name.toLowerCase()) ? name : `${name}, ${stop.name}`
}
