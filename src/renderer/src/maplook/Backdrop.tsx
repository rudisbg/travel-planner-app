import { useEffect, useState } from 'react'
import { today } from '../../../shared/dates'
import type { Area } from '../../../shared/note-places'
import { cornersOf, type Point } from '../../../shared/spots'
import { inWeeks } from '../../../shared/plan'
import type { Trip } from '../../../shared/types'
import { firstTab, useApp, type Tab } from '../app-context'
import { MapView, Mark, useMap } from '../map/MapView'
import { Route } from '../map/marks'
import { useFoundPlaces, useRoute } from '../map/use-route'
import { OverviewNotes } from './Overview'
import { Floating, type Note } from './Floating'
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

/** The map that fills the window behind every page of the Map look. */
export function Backdrop({ trip, at, lit }: { trip: Trip | undefined; at: Tab | 'trips' | 'settings'; lit: string | null }) {
  return trip ? <TripBackdrop key={trip.id} trip={trip} at={at} lit={lit} /> : <WorldBackdrop at={at} />
}

function TripBackdrop({ trip, at, lit }: { trip: Trip; at: Tab | 'trips' | 'settings'; lit: string | null }) {
  const { distance } = useApp().data.settings
  const { route, passing, ways } = useRoute(trip)
  const narrow = useNarrow()
  // Each visit starts with the whole trip in view.
  const [view] = useState(() => `behind ${trip.id} ${Date.now()}`)
  const notes = at === 'overview' && !narrow
  const boxes = narrow ? { left: 20, top: 20, right: 20, bottom: 20 } : boxesAt(at, trip)
  const room = notes ? { left: 90, top: 90, right: 60, bottom: 90 } : { left: 70, top: 40, right: 70, bottom: 50 }
  const past = at === 'recap' || at === 'memories'
  return (
    <MapView label="Route of the trip" className="backdrop" corners={cornersOf([...route, ...passing])} padding={20} remember={view} led unit={distance}>
      <Fit corners={cornersOf([...route, ...passing])} boxes={boxes} room={room} />
      <Route route={past ? route.map((s) => ({ ...s, booked: true })) : route} passing={passing} ways={past ? ways.map((w) => ({ ...w, gap: false })) : ways} lit={ways.some((w) => w.key === lit && w.lines.length) ? lit : null} quiet={notes} />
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
  return (
    <MapView label="All trips" className="backdrop" corners={corners} padding={60} remember="all trips" led unit={data.settings.distance}>
      <Fit corners={corners} boxes={boxes} room={{ left: 90, top: 50, right: 90, bottom: 50 }} closest={6} />
      {at === 'trips' && !narrow && <>
        <Floating free={boxes} notes={spots.map(({ trip, at }): Note => ({
          key: trip.id, at, name: trip.name.replace(/ \(sample\)$/, ''), className: 'trip-name' + (trip.endDate < today() ? ' past' : ''), onName: () => go({ at: 'trip', id: trip.id, tab: firstTab(trip) })
        }))} />
        <Dots spots={spots.map((s) => ({ key: s.trip.id, at: s.at, past: s.trip.endDate < today() }))} />
      </>}
    </MapView>
  )
}

const Dots = ({ spots }: { spots: { key: string; at: Point; past: boolean }[] }) => <>
  {spots.map((s) => <Mark key={s.key} at={s.at}><div className={'stop-dot' + (s.past ? '' : ' booked')}><i /></div></Mark>)}
</>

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
