import { daysBetween } from './dates'
import type { Stretch } from './places'
import { sameName } from './spots'
import { TRAVEL_KINDS, type Item, type Kind, type Memories, type Photo, type PlaceMemory, type Trip } from './types'

export const NO_MEMORIES: Memories = { who: '', best: '', next: '', folder: null, places: [] }
export const blankMemory = (name: string): PlaceMemory => ({ name, rating: 0, story: '', photos: [], main: null, frames: {} })

/** A place of a trip that is over, with what happened there and what is remembered of it. */
export interface Visited {
  name: string
  /** Empty for a place that was only seen on the way. */
  days: { from: string; to: string }[]
  nights: number
  things: { kind: Kind; text: string }[]
  memory: PlaceMemory
}

const nightsText = (n: number): string => (n === 1 ? '1 night' : `${n} nights`)

/** Every place once, also when the trip came back to it. Places without a night are in the list of places of the trip. */
export function visited(trip: Trip, list: Stretch[], items: Item[], memories: Memories): Visited[] {
  const more = trip.destinations.split(',').map((s) => s.trim()).filter((name) => name && !list.some((s) => sameName(s.name, name)))
  const names = [...list.map((s) => s.name), ...more].filter((name, i, all) => all.findIndex((n) => sameName(n, name)) === i)
  const mine = (item: Item): string | undefined => names.find((n) => sameName(n, item.place))
  return names.map((name) => {
    const there = list.filter((s) => sameName(s.name, name))
    const beds = there.flatMap((s) => s.sleeps).flatMap(({ nights, sleep }) => (sleep.state === 'booked' ? [{ kind: 'stay' as Kind, text: `${sleep.stay.title}, ${nightsText(nights)}` }] : []))
    // Something at another place of the trip is told there.
    const done = there.flatMap((s) => s.things).map((e) => e.item).filter((i) => (mine(i) ?? name) === name)
    const visits = more.includes(name) ? items.filter((i) => i.startDate && mine(i) === name) : []
    // By day, so a shortened list holds what came first.
    const things = [...new Set([...done, ...visits])].sort((a, b) => (a.startDate ?? '9').localeCompare(b.startDate ?? '9')).filter((i) => i.kind !== 'stay' && i.kind !== 'car' && !TRAVEL_KINDS.includes(i.kind)).map((i) => ({ kind: i.kind, text: i.title }))
    return {
      name, days: there.map(({ from, to }) => ({ from, to })), nights: there.reduce((sum, s) => sum + daysBetween(s.from, s.to), 0), things: [...beds, ...things],
      memory: memories.places.find((p) => sameName(p.name, name)) ?? blankMemory(name)
    }
  })
}

/** The rating of the whole trip: the average of its places. Null while none is rated. */
export function averageRating(places: Visited[]): number | null {
  const rated = places.map((p) => p.memory.rating).filter((r) => r > 0)
  return rated.length ? Math.round((rated.reduce((a, b) => a + b, 0) / rated.length) * 10) / 10 : null
}

/** The photos of a place, the main one first. */
export const photosOf = ({ main, photos }: PlaceMemory): Photo[] => (main && photos.includes(main) ? [main, ...photos.filter((p) => p !== main)] : photos)
export const linesOf = (text: string): string[] => text.split('\n').map((l) => l.trim()).filter(Boolean)
