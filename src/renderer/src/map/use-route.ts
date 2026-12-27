import { useEffect } from 'react'
import { stretches, type Stretch } from '../../../shared/places'
import { routeOf, sameName, type RouteStop } from '../../../shared/spots'
import type { Trip } from '../../../shared/types'
import { useApp } from '../app-context'

/** Names that were already looked for since the app started, so a name nobody knows is not asked for again and again. */
const asked = new Set<string>()

/** The places a trip goes through, and the ones among them that are on the map. New names are looked up by themselves. */
export function useRoute(trip: Trip): { list: Stretch[]; route: RouteStop[]; missing: string[] } {
  const { data, act } = useApp()
  const list = stretches(trip, data.items.filter((i) => i.tripId === trip.id), data.plans.find((p) => p.tripId === trip.id))
  const places = data.places.filter((p) => p.tripId === trip.id)
  const missing = [...new Set(list.map((s) => s.name))].filter((name) => !places.some((p) => sameName(p.name, name)))
  const names = JSON.stringify(missing)
  useEffect(() => {
    const fresh = (JSON.parse(names) as string[]).filter((name) => !asked.has(trip.id + name))
    if (!fresh.length) return
    for (const name of fresh) asked.add(trip.id + name)
    void act('findPlaces', trip.id, fresh)
  }, [act, trip.id, names])
  // A trip without a list of places goes by its own name, which is not always a place.
  return { list, route: routeOf(list, places), missing: missing.filter((name) => !sameName(name, trip.name)) }
}
