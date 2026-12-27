import { height, distance, SPOT_TYPES, SPOT_TYPE_NAMES, type RouteStop } from './spots'
import type { Spot, Trip } from './types'

const escape = (s: string): string => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** Colours are written as opacity, blue, green, red. These are the same as on the app's own map. */
export const SPOT_COLORS: Record<keyof typeof SPOT_TYPES | 'route', string> = {
  nature: '#2f6b3a', food: '#b0400c', drinks: '#8f2142', cultural: '#6b3f87', swimming: '#1c6f92', shop: '#6b5414', route: '#26371a'
}
const kmlColor = (hex: string): string => 'ff' + hex.slice(5, 7) + hex.slice(3, 5) + hex.slice(1, 3)
const at = (lon: number, lat: number): string => `${lon.toFixed(6)},${lat.toFixed(6)},0`

function spotMark(spot: Spot): string[] {
  const facts = [
    `${SPOT_TYPES[spot.type].label}, ${spot.kind.toLowerCase()}`,
    spot.trail && `Trail: ${distance(spot.trail.meters, 'km')}${spot.trail.climb === null ? '' : `, ${height(spot.trail.climb, 'km')} up`}`,
    spot.note, spot.link
  ].filter(Boolean).join('\n')
  const mark = `<Placemark><name>${escape(spot.name)}</name><description>${escape(facts)}</description><styleUrl>#${spot.type}</styleUrl><Point><coordinates>${at(spot.lon, spot.lat)}</coordinates></Point></Placemark>`
  const lines = (spot.trail?.lines ?? []).map((line) => `<LineString><tessellate>1</tessellate><coordinates>${line.map(([lon, lat]) => at(lon, lat)).join(' ')}</coordinates></LineString>`)
  return lines.length ? [mark, `<Placemark><name>${escape(spot.name)}, trail</name><styleUrl>#${spot.type}</styleUrl><MultiGeometry>${lines.join('')}</MultiGeometry></Placemark>`] : [mark]
}

/** The saved places and trails of a trip as a file that Google My Maps can import. */
export function toMapFile(trip: Trip, spots: Spot[], route: RouteStop[]): string {
  const styles = Object.entries(SPOT_COLORS).map(([name, color]) =>
    `<Style id="${name}"><IconStyle><color>${kmlColor(color)}</color><Icon><href>https://maps.google.com/mapfiles/kml/paddle/wht-blank.png</href></Icon></IconStyle><LineStyle><color>${kmlColor(color)}</color><width>4</width></LineStyle></Style>`)
  const folder = (name: string, marks: string[]): string[] => (marks.length ? [`<Folder><name>${escape(name)}</name>`, ...marks, '</Folder>'] : [])
  return [
    '<?xml version="1.0" encoding="UTF-8"?>', '<kml xmlns="http://www.opengis.net/kml/2.2"><Document>', `<name>${escape(trip.name)}</name>`, ...styles,
    ...folder('Places you stay', route.map((s) => `<Placemark><name>${escape(s.name)}</name><styleUrl>#route</styleUrl><Point><coordinates>${at(s.lon, s.lat)}</coordinates></Point></Placemark>`)),
    ...SPOT_TYPE_NAMES.flatMap((type) => folder(SPOT_TYPES[type].label, spots.filter((s) => s.type === type).flatMap(spotMark))),
    '</Document></kml>', ''
  ].join('\n')
}
