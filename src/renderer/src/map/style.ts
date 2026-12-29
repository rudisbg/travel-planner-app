import type { ExpressionSpecification, Map, StyleSpecification } from 'maplibre-gl'
import bold from '@fontsource/national-park/files/national-park-latin-700-normal.woff2?url'
import boldExt from '@fontsource/national-park/files/national-park-latin-ext-700-normal.woff2?url'
import regular from '@fontsource/national-park/files/national-park-latin-400-normal.woff2?url'
import regularExt from '@fontsource/national-park/files/national-park-latin-ext-400-normal.woff2?url'
import figBold from '@fontsource/figtree/files/figtree-latin-700-normal.woff2?url'
import figBoldExt from '@fontsource/figtree/files/figtree-latin-ext-700-normal.woff2?url'
import figRegular from '@fontsource/figtree/files/figtree-latin-400-normal.woff2?url'
import figRegularExt from '@fontsource/figtree/files/figtree-latin-ext-400-normal.woff2?url'
import type { Look } from '../../../shared/types'
import { themed } from '../look'

// What the map looks like: a walking map with height lines in the Classic look, and one with coloured, shaded mountains
// in the Map look. The streets, water and names come from OpenFreeMap, which serves OpenStreetMap data without an
// account. The heights come from the open Terrain Tiles on AWS. The colours are in theme.css.

export const TILES = 'https://tiles.openfreemap.org/planet'
export const HEIGHTS = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
const CREDITS = '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> <a href="https://www.openmaptiles.org" target="_blank">© OpenMapTiles</a> '
  + '<a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap</a>'
const HEIGHT_CREDITS = '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank">Heights: Terrain Tiles</a>'

const NAMES = ['land', 'town', 'wood', 'sand', 'ice', 'water', 'shore', 'heights', 'border', 'road', 'road-edge', 'main', 'main-edge', 'path', 'rail', 'building', 'ink', 'soft', 'sea', 'halo'] as const
const colours = (): Record<(typeof NAMES)[number], string> => Object.fromEntries(NAMES.map((n) => [n, themed('map-' + n)])) as Record<(typeof NAMES)[number], string>
/** Meters above the sea where one colour of the mountains turns into the next. */
const STEPS = [0, 300, 700, 1100, 1500, 1900]
const LATIN = ['U+0-FF', 'U+131', 'U+152-153', 'U+2BC', 'U+2013-2014', 'U+2018-201E', 'U+2022', 'U+2026']
const EXTENDED = ['U+100-130', 'U+132-151', 'U+154-24F', 'U+1E80-1E9E', 'U+1EF2-1EF9']
const face = (latin: string, extended: string) => [{ url: latin, 'unicode-range': LATIN }, { url: extended, 'unicode-range': EXTENDED }].map((f) => ({ ...f, url: new URL(f.url, document.baseURI).href }))
const BOLD = ['Map Bold', 'Segoe UI']
const REGULAR = ['Map Regular', 'Segoe UI']

const name: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name:latin'], ['get', 'name']]
const is = (...classes: string[]): ExpressionSpecification => ['match', ['get', 'class'], classes, true, false]
const grow = (...stops: [zoom: number, size: number][]): ExpressionSpecification => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops.flat()] as unknown as ExpressionSpecification

const TOWNS = { village: is('village', 'hamlet', 'suburb', 'island'), towns: is('town'), city: is('city') }
/** The stops of a trip carry their own names, so the map leaves those out. */
export function withoutNames(map: Map, names: string[]): void {
  const taken: ExpressionSpecification = ['any', ['in', ['get', 'name'], ['literal', names]], ['in', name, ['literal', names]]]
  for (const [layer, kind] of Object.entries(TOWNS)) map.setFilter(layer, ['all', kind, ['!', taken]])
}

export function mapStyle(look: Look, heightLines: string): StyleSpecification {
  const C = colours()
  const halo = { 'text-halo-color': C.halo, 'text-halo-width': 1.6 }
  const lined = look === 'classic'
  const roads: ExpressionSpecification = ['all', ['!=', ['get', 'brunnel'], 'tunnel'], is('secondary', 'tertiary', 'minor', 'service', 'track')]
  const mains: ExpressionSpecification = is('motorway', 'trunk', 'primary')
  return {
    version: 8,
    'font-faces': lined ? { 'Map Bold': face(bold, boldExt), 'Map Regular': face(regular, regularExt) } : { 'Map Bold': face(figBold, figBoldExt), 'Map Regular': face(figRegular, figRegularExt) },
    sources: {
      map: { type: 'vector', url: TILES, attribution: CREDITS },
      heights: lined ? { type: 'vector', tiles: [heightLines], maxzoom: 15, attribution: HEIGHT_CREDITS }
        : { type: 'raster-dem', tiles: [HEIGHTS], encoding: 'terrarium', tileSize: 256, maxzoom: 12, attribution: HEIGHT_CREDITS }
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': C.land } },
      ...(lined ? [] : [
        { id: 'relief', type: 'color-relief' as const, source: 'heights', paint: { 'color-relief-color': ['interpolate', ['linear'], ['elevation'], ...STEPS.flatMap((m, i) => [m, themed('map-height-' + i)])] as unknown as ExpressionSpecification } },
        { id: 'shade', type: 'hillshade' as const, source: 'heights', paint: { 'hillshade-exaggeration': Number(themed('map-steep')), 'hillshade-shadow-color': themed('map-shade'), 'hillshade-highlight-color': themed('map-light'), 'hillshade-accent-color': themed('map-slope') } }
      ]),
      { id: 'cover', type: 'fill', source: 'map', 'source-layer': 'landcover', filter: is('wood', 'sand', 'ice'),
        paint: { 'fill-color': ['match', ['get', 'class'], 'wood', C.wood, 'sand', C.sand, C.ice], 'fill-opacity': ['interpolate', ['linear'], ['zoom'], ...(lined ? [5, .5, 10, 1] : [9, 0, 13, .7])] as unknown as ExpressionSpecification } },
      { id: 'town', type: 'fill', source: 'map', 'source-layer': 'landuse', filter: is('residential', 'suburb', 'neighbourhood', 'commercial', 'retail', 'industrial'), paint: { 'fill-color': C.town, 'fill-opacity': lined ? .8 : ['interpolate', ['linear'], ['zoom'], 8, 0, 12, .7] } },
      ...(lined ? [
        { id: 'heights', type: 'line' as const, source: 'heights', 'source-layer': 'contours', paint: { 'line-color': C.heights, 'line-width': ['match', ['get', 'level'], 1, 1.6, .8] as ExpressionSpecification } }
      ] : []),
      { id: 'river', type: 'line', source: 'map', 'source-layer': 'waterway', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'line-color': C.shore, 'line-opacity': .8, 'line-width': grow([6, .5], [12, 1.4], [16, 4]) } },
      { id: 'water', type: 'fill', source: 'map', 'source-layer': 'water', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': C.water } },
      { id: 'shore', type: 'line', source: 'map', 'source-layer': 'water', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'line-color': C.shore, 'line-width': 1 } },
      { id: 'building', type: 'fill', source: 'map', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': C.building, 'fill-outline-color': C['road-edge'] } },
      // Pavements and steps would cover a whole city, so they only show from close by.
      ...([['path', ['path', 'bridleway', 'cycleway'], 12, .75], ['footway', ['footway', 'steps', 'pedestrian', 'platform'], 15, .4]] as const).map(([id, kinds, minzoom, opacity]) => ({
        id, type: 'line' as const, source: 'map', 'source-layer': 'transportation', minzoom, filter: ['all', is('path'), ['match', ['get', 'subclass'], [...kinds], true, false]] as ExpressionSpecification,
        paint: { 'line-color': C.path, 'line-opacity': opacity, 'line-width': grow([12, .8], [16, 2]), 'line-dasharray': [3, 1.6] }
      })),
      { id: 'road-edge', type: 'line', source: 'map', 'source-layer': 'transportation', minzoom: 9, filter: roads, layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': C['road-edge'], 'line-width': grow([9, .6], [13, ['match', ['get', 'class'], ['secondary', 'tertiary'], 4.5, 2.2] as unknown as number], [17, ['match', ['get', 'class'], ['secondary', 'tertiary'], 17, 11] as unknown as number]) } },
      { id: 'main-edge', type: 'line', source: 'map', 'source-layer': 'transportation', minzoom: 5, filter: mains, layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': C['main-edge'], 'line-width': grow([5, .7], [9, 1.8], [13, 6.5], [17, 22]), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 5, .5, 8, 1] } },
      { id: 'road', type: 'line', source: 'map', 'source-layer': 'transportation', minzoom: 12, filter: roads, layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': C.road, 'line-width': grow([12, .5], [13, ['match', ['get', 'class'], ['secondary', 'tertiary'], 3, 1] as unknown as number], [17, ['match', ['get', 'class'], ['secondary', 'tertiary'], 14, 9] as unknown as number]) } },
      { id: 'main', type: 'line', source: 'map', 'source-layer': 'transportation', minzoom: 8, filter: mains, layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': C.main, 'line-width': grow([8, .5], [13, 4.6], [17, 18]) } },
      { id: 'rail', type: 'line', source: 'map', 'source-layer': 'transportation', minzoom: 9, filter: ['all', is('rail'), ['!=', ['get', 'brunnel'], 'tunnel']], paint: { 'line-color': C.rail, 'line-width': grow([9, .6], [14, 1.6]), 'line-dasharray': [5, 2] } },
      { id: 'region', type: 'line', source: 'map', 'source-layer': 'boundary', minzoom: 5, filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': C.border, 'line-opacity': .45, 'line-width': .8, 'line-dasharray': [2, 3] } },
      { id: 'border', type: 'line', source: 'map', 'source-layer': 'boundary', filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': C.border, 'line-width': grow([2, .8], [8, 1.8]), 'line-dasharray': [3, 2.5] } },

      ...(lined ? [
        { id: 'height-text', type: 'symbol' as const, source: 'heights', 'source-layer': 'contours', minzoom: 12, filter: ['==', ['get', 'level'], 1] as ExpressionSpecification,
          layout: { 'symbol-placement': 'line' as const, 'text-field': ['to-string', ['get', 'ele']] as ExpressionSpecification, 'text-font': REGULAR, 'text-size': 11, 'symbol-spacing': 400 }, paint: { 'text-color': C.border, ...halo } }
      ] : []),
      { id: 'road-name', type: 'symbol', source: 'map', 'source-layer': 'transportation_name', minzoom: 13, filter: ['has', 'name'],
        layout: { 'symbol-placement': 'line', 'text-field': name, 'text-font': REGULAR, 'text-size': 12.5 }, paint: { 'text-color': C.soft, 'text-halo-color': C.road, 'text-halo-width': 1.6 } },
      ...(['Point', 'LineString'] as const).map((shape) => ({
        id: 'water-name-' + shape, type: 'symbol' as const, source: 'map', 'source-layer': 'water_name', filter: ['==', ['geometry-type'], shape] as ExpressionSpecification,
        layout: { 'text-field': name, 'text-font': REGULAR, 'text-size': 13, 'text-max-width': 6, 'symbol-placement': shape === 'Point' ? 'point' as const : 'line' as const },
        paint: { 'text-color': C.sea, 'text-halo-color': C.water, 'text-halo-width': 1.4 }
      })),
      { id: 'peak', type: 'symbol', source: 'map', 'source-layer': 'mountain_peak', minzoom: 10, filter: ['<=', ['get', 'rank'], ['step', ['zoom'], 1, 12, 2, 13, 6]] as unknown as ExpressionSpecification,
        layout: { 'text-field': ['concat', '▲\n', name, ['case', ['has', 'ele'], ['concat', '\n', ['to-string', ['get', 'ele']], ' m'], '']], 'text-font': REGULAR, 'text-size': 12 }, paint: { 'text-color': C.path, ...halo } },
      { id: 'village', type: 'symbol', source: 'map', 'source-layer': 'place', minzoom: 9, filter: TOWNS.village,
        layout: { 'text-field': name, 'text-font': REGULAR, 'text-size': grow([9, 11.5], [14, 15]), 'text-max-width': 8, 'symbol-sort-key': ['get', 'rank'] }, paint: { 'text-color': C.soft, ...halo } },
      { id: 'towns', type: 'symbol', source: 'map', 'source-layer': 'place', minzoom: 6, filter: TOWNS.towns,
        layout: { 'text-field': name, 'text-font': REGULAR, 'text-size': grow([6, 11.5], [12, 17]), 'symbol-sort-key': ['get', 'rank'] }, paint: { 'text-color': C.ink, ...halo } },
      { id: 'city', type: 'symbol', source: 'map', 'source-layer': 'place', minzoom: 4, filter: TOWNS.city,
        layout: { 'text-field': name, 'text-font': BOLD, 'text-size': grow([4, 12], [11, 20]), 'symbol-sort-key': ['get', 'rank'] }, paint: { 'text-color': C.ink, ...halo } },
      { id: 'state', type: 'symbol', source: 'map', 'source-layer': 'place', minzoom: 5, maxzoom: 8, filter: is('state'),
        layout: { 'text-field': name, 'text-font': REGULAR, 'text-size': 12, 'text-transform': 'uppercase', 'text-letter-spacing': .1, 'text-max-width': 7 }, paint: { 'text-color': C.border, ...halo } },
      { id: 'country', type: 'symbol', source: 'map', 'source-layer': 'place', maxzoom: 7, filter: is('country'),
        layout: { 'text-field': name, 'text-font': BOLD, 'text-size': grow([1, 11], [6, 19]), 'text-max-width': 7, 'symbol-sort-key': ['get', 'rank'] }, paint: { 'text-color': C.soft, ...halo } }
    ]
  }
}
