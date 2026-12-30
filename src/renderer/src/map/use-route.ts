import { useEffect, useState } from 'react'
import { stretches, type Stretch } from '../../../shared/places'
import { metersBetween, routeOf, sameName, type Point, type RouteStop } from '../../../shared/spots'
import { sameTown } from '../../../shared/names'
import { NO_TRANSPORT, extrasOf, partsOf, type Extra, type Part, type Transport, type Way } from '../../../shared/transport'
import type { Path, PathMode, Snapshot, Trip } from '../../../shared/types'
import { fliesHome, homeHops, homeOf, hopsOf, type Hop } from '../../../shared/hops'
import { useApp } from '../app-context'
import { askAgain } from '../parts/ask-again'

/** Names that were already looked for since the app started, so a name nobody knows is not asked for again and again. */
const asked = new Set<string>()

/** A part of the trip as it is drawn on the map. */
export interface MapWay {
  key: string
  /** One line for each train, bus or flight it takes. One that isn't known yet is left out. */
  lines: [lon: number, lat: number][][]
  /** On the way there or back home, of which only what lies between changes is drawn. */
  home: boolean
  /** Nothing takes you along here yet. */
  gap: boolean
  /** How far it is and about how long it takes, when that is known. */
  meters: number | null
  minutes: number | null
}

export interface TripRoute {
  list: Stretch[]
  route: RouteStop[]
  /** Places of the trip without a night there, and where you change on the way. */
  passing: Passing[]
  missing: string[]
  transport: Transport
  parts: Part[]
  ways: MapWay[]
  extras: Extra[]
}

/** A place on the way without a night. A change is only a small dot. */
export interface Passing extends Point { name: string; change: boolean }

type Around = Pick<TripRoute, 'list' | 'transport' | 'parts' | 'extras'>
/** The places a trip goes through and how it gets there. */
export function aroundTrip(data: Snapshot, trip: Trip): Around {
  const items = data.items.filter((i) => i.tripId === trip.id)
  const list = stretches(trip, items, data.plans.find((p) => p.tripId === trip.id))
  const transport = data.transport[trip.id] ?? NO_TRANSPORT
  const parts = partsOf(trip, list, items, transport)
  return { list, transport, parts, extras: extrasOf(trip, list, parts, transport) }
}

/** The places a trip goes through and how it gets there, with what of it is on the map. New names are looked up by themselves. */
export function useRoute(trip: Trip, /** A flight from or to home that is drawn all the way, by its key. */ away: string | null = null): TripRoute {
  const { data } = useApp()
  const around = aroundTrip(data, trip)
  const { list, parts } = around
  const places = data.places.filter((p) => p.tripId === trip.id)
  const missing = [...new Set(list.map((s) => s.name))].filter((name) => !places.some((p) => sameName(p.name, name)))
  const seen = trip.destinations.split(',').map((n) => n.trim()).filter((n, i, all) => n && !list.some((s) => sameName(s.name, n)) && all.findIndex((o) => sameName(o, n)) === i)
  const names = JSON.stringify([...missing, ...seen.filter((name) => !places.some((p) => sameName(p.name, name)))])
  useEffect(() => lookFor([[trip.id, JSON.parse(names) as string[]]]), [trip.id, names])

  const at = (name: string): Point | undefined => places.find((p) => sameName(p.name, name))
  const flight = parts.find((p) => p.key === away && fliesHome(p))
  const home = useHome(data, trip, flight)
  const hops = parts.map((part) => home && part === flight ? homeHops(part, home, at(part.from || part.to) ?? null, places) : hopsOf(part, at(part.from) ?? null, at(part.to) ?? null, places))
  const ways = usePaths(parts.flatMap((part, i) => (hops[i]!.length ? [{ part, hops: hops[i]! }] : [])))
  const passing: Passing[] = seen.flatMap((name) => { const p = at(name); return p ? [{ name, lat: p.lat, lon: p.lon, change: false }] : [] })
  for (const [i, part] of parts.entries()) for (const hop of hops[i]!) {
    // Where the part itself begins and ends there is a dot already.
    for (const [name, p] of [[hop.from, hop.a], [hop.to, hop.b]] as const) {
      if (!name || sameTown(name, part.from) || sameTown(name, part.to) || [...passing, ...list].some((o) => sameTown(o.name, name)) || passing.some((o) => metersBetween(o, p) < 1_000)) continue
      passing.push({ name, lat: p.lat, lon: p.lon, change: name !== home?.name })
    }
  }
  const route = routeOf(list, places)
  // A trip without a list of places goes by its own name, which is not always a place.
  return { ...around, route, passing, missing: missing.filter((name) => !sameName(name, trip.name)), ways }
}

/** Towns of flights that were looked up since the app started. Null when nothing has that name. */
const stops = new Map<string, Point | null>()
/** The parts of all trips, to see from their flights where home is. This trip comes first, then the latest ones. */
const everyPart = (data: Snapshot, trip: Trip): Part[] =>
  [trip, ...data.trips.filter((t) => t.id !== trip.id).sort((a, b) => b.startDate.localeCompare(a.startDate))].flatMap((t) => aroundTrip(data, t).parts)
/** The town at home as far as the flights tell, to fill in for the next one. */
export const knownHome = (data: Snapshot, trip: Trip, part: Part): string => homeOf(part, everyPart(data, trip))?.name ?? ''
/** Where a flight from or to home begins or ends. When it doesn't say so itself, the other flights do. */
function useHome(data: Snapshot, trip: Trip, flight: Part | undefined): { name: string; at: Point } | null {
  const [, found] = useState(0)
  const home = flight ? homeOf(flight, everyPart(data, trip)) : null
  const name = home && !home.at && !stops.has(home.name) ? home.name : null
  useEffect(() => {
    if (!name) return
    let gone = false
    void window.planner.call('findStop', name).then((r) => { if (r.ok) stops.set(name, r.value); if (!gone) found((n) => n + 1) })
    return () => { gone = true }
  }, [name])
  const at = home && (home.at ?? stops.get(home.name))
  return home && at ? { name: home.name, at } : null
}

/** Has the app find these names. The ones that the search service gave no answer for are asked again later. */
function lookFor(wanted: [tripId: string, names: string[]][]): () => void {
  return askAgain(async () => {
    let silent = false
    for (const [tripId, names] of wanted) {
      const fresh = names.filter((name) => !asked.has(tripId + name))
      for (const name of fresh) asked.add(tripId + name)
      const r = fresh.length ? await window.planner.call('findPlaces', tripId, fresh) : null
      if (r?.ok) for (const name of r.value) { asked.delete(tripId + name); silent = true }
    }
    return silent ? { ok: false, error: '' } : { ok: true, value: null }
  }, () => {})
}

/** Quietly looks up where the places of all trips are, for the map that shows every trip. */
export function useFoundPlaces(): void {
  const { data } = useApp()
  const unknown = JSON.stringify(data.trips.flatMap((trip) => {
    const at = data.places.filter((p) => p.tripId === trip.id)
    const names = [...new Set([...aroundTrip(data, trip).list.map((s) => s.name), ...trip.destinations.split(',').map((n) => n.trim())])]
    const fresh = names.filter((n) => n && !at.some((p) => sameName(p.name, n)))
    return fresh.length ? [[trip.id, fresh]] : []
  }))
  useEffect(() => lookFor(JSON.parse(unknown) as [string, string[]][]), [unknown])
}

function modeOf(way: Way | null): PathMode | 'air' {
  return way === 'flight' ? 'air' : way === 'train' ? 'rail' : way === 'boat' ? 'water' : way === 'bike' ? 'bike' : way === 'walk' ? 'foot' : 'road'
}

/** Ways that were found or looked for since the app started. Null when there is none. */
const known = new Map<string, Path | null>()
const looking = new Map<string, Promise<void>>()
window.addEventListener('online', () => { for (const [key, path] of known) if (!path) known.delete(key) })

/** A straight line over land looks wrong between two places close by, and fine across a country. */
const FAR = 150_000

function usePaths(list: { part: Part; hops: Hop[] }[]): MapWay[] {
  const [, found] = useState(0)
  const spot = (p: Point): string => `${p.lat},${p.lon}`
  const wanted = list.flatMap(({ hops }) => hops).map(({ a, b, way }) => ({ from: a, to: b, mode: modeOf(way), key: `${modeOf(way)} ${spot(a)} ${spot(b)}` }))
  const keys = JSON.stringify(wanted.map((w) => w.key))
  useEffect(() => {
    let gone = false
    for (const { mode, key, from, to } of wanted) {
      if (mode === 'air' || known.has(key)) continue
      const search = looking.get(key) ?? window.planner.call('findPath', mode, { lat: from.lat, lon: from.lon }, { lat: to.lat, lon: to.lon })
        .then((r) => { known.set(key, r.ok ? r.value : null); looking.delete(key) })
      looking.set(key, search)
      void search.then(() => { if (!gone) found((n) => n + 1) })
    }
    return () => { gone = true }
    // The keys say everything that matters about the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys])
  const drawn = ({ from, to, mode, key }: typeof wanted[number]): { points: [number, number][] | null; meters: number | null; minutes: number | null } => {
    const path = known.get(key)
    const direct = metersBetween(from, to)
    if (mode === 'air') return { points: arc(from, to), meters: Math.round(direct), minutes: null }
    if (path) return path
    return { points: path === null && direct > FAR ? [[from.lon, from.lat], [to.lon, to.lat]] : null, meters: null, minutes: null }
  }
  let next = 0
  return list.map(({ part, hops }): MapWay => {
    const lines = hops.map(() => drawn(wanted[next++]!))
    const home = !part.from || !part.to
    const sum = (key: 'meters' | 'minutes'): number | null => (home || lines.some((l) => l[key] === null) ? null : lines.reduce((n, l) => n + l[key]!, 0))
    return { key: part.key, home, gap: part.state === 'gap', lines: lines.flatMap((l) => (l.points ? [l.points] : [])), meters: sum('meters'), minutes: lines.length > 1 ? null : sum('minutes') }
  })
}

/** The shortest way over the globe, which is what a plane more or less follows. */
function arc(from: Point, to: Point): [number, number][] {
  const rad = Math.PI / 180
  const vector = (p: Point): [number, number, number] => [Math.cos(p.lat * rad) * Math.cos(p.lon * rad), Math.cos(p.lat * rad) * Math.sin(p.lon * rad), Math.sin(p.lat * rad)]
  const a = vector(from), b = vector(to)
  const angle = metersBetween(from, to) / 6_371_000
  if (angle < 1e-6) return [[from.lon, from.lat], [to.lon, to.lat]]
  let last = from.lon
  return Array.from({ length: 33 }, (_, i): [number, number] => {
    const s = Math.sin((1 - i / 32) * angle), e = Math.sin((i / 32) * angle)
    const [x, y, z] = a.map((v, j) => (v * s + b[j]! * e) / Math.sin(angle)) as [number, number, number]
    let lon = Math.atan2(y, x) / rad
    // Keeps the line in one piece where the map begins and ends.
    lon += Math.round((last - lon) / 360) * 360
    last = lon
    return [lon, Math.atan2(z, Math.hypot(x, y)) / rad]
  })
}

/** "about 35 min", "about 1 h 40 min" */
export function howLong(minutes: number): string {
  const m = minutes < 10 ? Math.max(1, Math.round(minutes)) : Math.round(minutes / 5) * 5
  return `about ${m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`}`
}
