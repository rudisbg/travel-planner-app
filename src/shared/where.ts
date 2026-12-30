import tzLookup from '@photostructure/tz-lookup'
import { zonedInstant } from './dates'
import { sameTown, simple } from './names'
import type { Point } from './spots'
import { zoneNow } from './zones'
import { TRAVEL_KINDS, type Item, type ItemFields, type PlaceAt, type Spot, type Trip } from './types'

const zones = new Map<string, string>()
/** The time zone of a spot on the map. */
function zoneAt(at: Point): string {
  const key = `${at.lat.toFixed(2)},${at.lon.toFixed(2)}`
  const zone = zones.get(key) ?? zoneNow(tzLookup(at.lat, at.lon))
  zones.set(key, zone)
  return zone
}

type Where = Pick<ItemFields, 'kind' | 'place' | 'endPlace' | 'lat' | 'lon' | 'endLat' | 'endLon'>
/** Where a plan is or leaves from, and where it arrives. A place of the trip is known by its name. */
export function pointsOf(item: Where, places: PlaceAt[]): { start: Point | null; end: Point | null } {
  const at = (name: string, lat: number | null, lon: number | null): Point | null => {
    if (lat !== null && lon !== null) return { lat, lon }
    // "Barcelona El Prat" is close enough to Barcelona until the airport itself is found.
    const known = simple(name) ? places.find((p) => sameTown(p.name, name)) ?? (TRAVEL_KINDS.includes(item.kind) ? places.find((p) => simple(name).startsWith(simple(p.name) + ' ')) : undefined) : undefined
    return known ? { lat: known.lat, lon: known.lon } : null
  }
  return { start: at(item.place, item.lat, item.lon), end: at(item.endPlace, item.endLat, item.endLon) }
}

/** The time zones a plan starts and ends in: as chosen by hand, or else where it is, or else that of the trip. */
export function zonesOf(item: Where & Pick<ItemFields, 'startZone' | 'endZone'>, trip: Pick<Trip, 'timeZone'>, places: PlaceAt[]): { start: string; end: string } {
  const { start, end } = pointsOf(item, places)
  const from = item.startZone ?? (start ? zoneAt(start) : trip.timeZone)
  return { start: from, end: item.endZone ?? (end ? zoneAt(end) : TRAVEL_KINDS.includes(item.kind) ? trip.timeZone : from) }
}

/** Whether both time zones are certain, because both ends are on the map or were chosen by hand. */
export function sureZones(item: Where & Pick<ItemFields, 'startZone' | 'endZone'>, places: PlaceAt[]): boolean {
  const { start, end } = pointsOf(item, places)
  return Boolean((item.startZone ?? start) && (item.endZone ?? end))
}

/** How long a flight or train really takes, over the time zones. Null when a time is missing or it would arrive before it left. */
export function minutesUnderway(item: Pick<ItemFields, 'startDate' | 'startTime' | 'endDate' | 'endTime'>, zone: { start: string; end: string }): number | null {
  if (!item.startDate || !item.startTime || !item.endTime) return null
  const minutes = (zonedInstant(item.endDate ?? item.startDate, item.endTime, zone.end).getTime() - zonedInstant(item.startDate, item.startTime, zone.start).getTime()) / 60_000
  return minutes > 0 ? minutes : null
}
/** "3 h 10 min" */
export const spell = (minutes: number): string => [minutes >= 60 && `${Math.floor(minutes / 60)} h`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(' ')

/** The pins of things to do. One that is already saved on the map has its own pin there. */
export function planPins(items: Item[], spots: Spot[]): (Item & Point)[] {
  return items.filter((i): i is Item & Point => i.lat !== null && i.lon !== null && i.pin !== 'none' && !TRAVEL_KINDS.includes(i.kind) && i.kind !== 'stay' && i.kind !== 'car'
    && !spots.some((s) => s.itemId === i.id || (Math.abs(s.lat - i.lat!) < 0.0005 && Math.abs(s.lon - i.lon!) < 0.0007)))
}
