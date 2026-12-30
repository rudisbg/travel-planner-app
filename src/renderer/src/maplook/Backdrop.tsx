import { useEffect, useState } from 'react'
import { ACTIVITY_KINDS } from '../../../shared/categories'
import { today } from '../../../shared/dates'
import type { Area } from '../../../shared/note-places'
import { cornersOf, metersBetween, type Point } from '../../../shared/spots'
import { inWeeks, outsideTrip } from '../../../shared/plan'
import type { Trip } from '../../../shared/types'
import { firstTab, useApp, type Tab } from '../app-context'
import { MapView, Mark, useMap } from '../map/MapView'
import { Route } from '../map/marks'
import { useFoundPlaces, useRoute } from '../map/use-route'
import { OverviewNotes } from './Overview'
import { Floating, type Note } from './Floating'
import type { Lit } from '../parts/Side'
import { useNarrow } from './use-narrow'

type Corners = [[number, number], [number, number]]

/** How much of the window the boxes of a page take on each side. The bottom is a share of the height when it is below 1. */
function boxesAt(at: Tab | 'trips' | 'settings', trip: Trip | undefined): Area {
  const left = 312
  switch (at) {
    case 'trips': return { left: 432, top: 20, right: 84, bottom: 40 }
    case 'settings': return { left: 20, top: 20, right: 20, bottom: 20 }
    case 'overview': return { left, top: 84, right: 84, bottom: trip && inWeeks(trip) ? 262 : 168 }
    case 'calendar': return { left, top: 84, right: 40, bottom: 0.685 }
    case 'transport': return { left, top: 124, right: 40, bottom: 0.52 }
    case 'recap': return { left, top: 20, right: 0, bottom: 40 }
    default: return { left, top: 84, right: 40, bottom: 40 }
  }
}

/** Plans closer to a place of the trip than this are seen as in it, in meters. */
const OUT_OF_TOWN = 15_000

/** The map that fills the window behind every page of the Map look. */
export function Backdrop({ trip, at, lit, covered }: { trip: Trip | undefined; at: Tab | 'trips' | 'settings'; lit: Lit | null; covered: number | null }) {
  return trip ? <TripBackdrop key={trip.id} trip={trip} at={at} lit={lit} covered={covered} /> : <WorldBackdrop at={at} />
}

function TripBackdrop({ trip, at, lit, covered }: { trip: Trip; at: Tab | 'trips' | 'settings'; lit: Lit | null; covered: number | null }) {
  const { data } = useApp()
  const { distance } = data.settings
  const { route, ways, ...found } = useRoute(trip, lit?.away ? lit.part : null)
  // On the calendar, a plan in a town where nobody stays is a place of the trip as well.
  const passing = [...found.passing]
  if (at === 'calendar') for (const i of data.items) {
    if (i.tripId !== trip.id || i.lat === null || i.lon === null || !i.startDate || !ACTIVITY_KINDS.includes(i.kind) || outsideTrip(trip, i)) continue
    const spot = { lat: i.lat, lon: i.lon }
    if ([...route, ...passing].every((p) => metersBetween(p, spot) > OUT_OF_TOWN)) passing.push({ name: i.place || i.title, ...spot, change: true })
  }
  const narrow = useNarrow()
  // Each visit starts with the whole trip in view.
  const [view] = useState(() => `behind ${trip.id} ${Date.now()}`)
  const notes = at === 'overview' && !narrow
  const boxes = narrow ? { left: 20, top: 20, right: 20, bottom: 20 } : { ...boxesAt(at, trip), ...(covered === null ? {} : { bottom: covered }) }
  const room = notes ? { left: 90, top: 90, right: 60, bottom: 90 } : { left: 70, top: 40, right: 70, bottom: 50 }
  const past = at === 'recap' || at === 'memories'
  return (
    <MapView label="Route of the trip" className="backdrop" corners={cornersOf([...route, ...passing])} padding={20} remember={view} led unit={distance}>
      <Fit corners={cornersOf([...route, ...passing])} boxes={boxes} room={room} />
      <Route route={past ? route.map((s) => ({ ...s, booked: true })) : route} passing={passing} ways={past ? ways.map((w) => ({ ...w, gap: false })) : ways} lit={ways.find((w) => w.key === lit?.part && w.lines.length)?.key ?? null} quiet={notes} />
      {notes && <OverviewNotes trip={trip} free={boxes} />}
    </MapView>
  )
}

/** All trips on one map, each with its name. */
function WorldBackdrop({ at }: { at: Tab | 'trips' | 'settings' }) {
  const { data, go } = useApp()
  const narrow = useNarrow()
  useFoundPlaces()
  const boxes = narrow ? { left: 20, top: 20, right: 20, bottom: 20 } : boxesAt(at, undefined)
  const spots = data.trips.flatMap((trip): { trip: Trip; at: Point }[] => {
    const corners = cornersOf(data.places.filter((p) => p.tripId === trip.id))
    return corners ? [{ trip, at: { lat: (corners[0][1] + corners[1][1]) / 2, lon: (corners[0][0] + corners[1][0]) / 2 } }] : []
  })
  const corners = cornersOf(spots.map((s) => s.at))
  const over = (trip: Trip): boolean => trip.endDate < today()
  const nameOf = (trip: Trip): string => trip.name.replace(/ \(sample\)$/, '')
  const open = (trip: Trip): void => go({ at: 'trip', id: trip.id, tab: firstTab(trip) })
  return (
    <MapView label="All trips" className="backdrop" corners={corners} padding={60} remember="all trips" led unit={data.settings.distance}>
      <Fit corners={corners} boxes={boxes} room={{ left: 90, top: 50, right: 90, bottom: 50 }} closest={6} />
      {at === 'trips' && !narrow && <>
        <Floating free={boxes} bare={spots.filter((s) => over(s.trip)).map((s) => s.at)} notes={spots.filter((s) => !over(s.trip)).map(({ trip, at }): Note => ({
          key: trip.id, at, name: nameOf(trip), className: 'trip-name', onName: () => open(trip)
        }))} />
        {/* Trips that are over would fill the map with names in the end, so theirs only shows under the mouse. */}
        {spots.map(({ trip, at }) => (over(trip) ? <PastDot key={trip.id} at={at} name={nameOf(trip)} onOpen={() => open(trip)} /> : <Mark key={trip.id} at={at}><div className="stop-dot booked"><i /></div></Mark>))}
      </>}
    </MapView>
  )
}

function PastDot({ at, name, onOpen }: { at: Point; name: string; onOpen: () => void }) {
  const [named, setNamed] = useState(false)
  return (
    // On top of the dot of a trip still to come, because that one has its name next to it to click on.
    <Mark at={at} front>
      <button className="stop-dot past-trip" aria-label={name} onClick={onOpen} onMouseEnter={() => setNamed(true)} onMouseLeave={() => setNamed(false)} onFocus={() => setNamed(true)} onBlur={() => setNamed(false)}><i />{named && <b>{name}</b>}</button>
    </Mark>
  )
}

/** Moves the map so that everything between the corners shows in the free part of the window. */
function Fit({ corners, boxes, room, closest = 9 }: { corners: Corners | null; boxes: Area; room: Area; closest?: number }) {
  const map = useMap()
  const wanted = JSON.stringify([corners, boxes, room])
  const [first] = useState({ done: false })
  useEffect(() => {
    if (!corners) return
    const fit = (animate: boolean): void => {
      const { clientWidth: w, clientHeight: h } = map.getContainer()
      const bottom = boxes.bottom < 1 ? h * boxes.bottom : boxes.bottom
      const right = boxes.right || Math.max(40, Math.min(720, w - 312 - 300))
      // The room around it gives way first when the window is small.
      const share = (all: number, a: number, b: number, more: number): number => Math.max(0, Math.min(1, (all - a - b - 60) / more))
      const x = share(w, boxes.left, right, room.left + room.right), y = share(h, boxes.top, bottom, room.top + room.bottom)
      const padding = { left: boxes.left + room.left * x, right: right + room.right * x, top: boxes.top + room.top * y, bottom: bottom + room.bottom * y }
      if (padding.left + padding.right < w && padding.top + padding.bottom < h) map.fitBounds(corners, { padding, maxZoom: closest, duration: animate ? 600 : 0 })
    }
    fit(first.done)
    first.done = true
    const again = (): void => fit(false)
    map.on('resize', again)
    return () => { map.off('resize', again) }
    // The text holds everything that matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, wanted])
  return null
}
