import { makeTrail, type Point } from '../../../shared/spots'
import type { Trail } from '../../../shared/types'

/** Reads the route from a trail file (GPX), as hiking sites and watches give them. Null when there is no route in it. */
export function readTrail(file: string): { name: string; trail: Trail; start: Point } | null {
  const xml = new DOMParser().parseFromString(file, 'application/xml')
  if (xml.querySelector('parsererror')) return null
  const all = (parent: Document | Element, tag: string): Element[] => [...parent.getElementsByTagNameNS('*', tag)]
  // A recorded track comes in segments. A planned route is one list of points.
  const track = all(xml, 'trkseg').map((s) => all(s, 'trkpt'))
  const lines = (track.length ? track : all(xml, 'rte').map((r) => all(r, 'rtept'))).map((points) => points.flatMap((p) => {
    const lat = Number(p.getAttribute('lat') ?? NaN), lon = Number(p.getAttribute('lon') ?? NaN)
    const up = parseFloat(all(p, 'ele')[0]?.textContent ?? '')
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [{ lat, lon, up: Number.isFinite(up) ? up : null }] : []
  }))
  const trail = makeTrail(lines)
  if (!trail) return null
  const [lon, lat] = trail.lines[0]![0]!
  const named = [...all(xml, 'trk'), ...all(xml, 'rte'), ...all(xml, 'metadata')].flatMap((e) => [...e.children].filter((c) => c.localName === 'name'))
  return { name: named[0]?.textContent?.trim() ?? '', trail, start: { lat, lon } }
}
