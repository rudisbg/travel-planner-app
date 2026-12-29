import { AttributionControl, Map, Marker, ScaleControl, addProtocol, setWorkerUrl, type MapOptions } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import contours from 'maplibre-contour'
import type { Look } from '../../../shared/types'
import { HEIGHTS, mapStyle } from './style'

// Everything that draws the map. It is large, so it is only loaded once a map is shown.
setWorkerUrl(workerUrl)

const heights = new contours.DemSource({ url: HEIGHTS, encoding: 'terrarium', maxzoom: 12, worker: true, cacheSize: 60, timeoutMs: 15_000 })
heights.setupMaplibre({ addProtocol } as Parameters<typeof heights.setupMaplibre>[0])
/** Meters between the lines, closer together the closer you look. The second number is for the thicker ones. */
const lines = heights.contourProtocolUrl({
  multiplier: 1, thresholds: { 5: [500, 1000], 7: [400, 2000], 9: [200, 1000], 11: [100, 500], 13: [50, 200], 14: [20, 100] },
  contourLayer: 'contours', elevationKey: 'ele', levelKey: 'level', extent: 4096, buffer: 1
})

export function draw(container: HTMLElement, look: Look, options: Partial<MapOptions>): Map {
  const map = new Map({ container, style: mapStyle(look, lines), attributionControl: false, dragRotate: false, maxPitch: 0, maxZoom: 18, fadeDuration: 150, ...options })
  map.touchZoomRotate.disableRotation()
  map.keyboard.disableRotation()
  map.addControl(new AttributionControl({ compact: true }), 'bottom-right')
  return map
}
export { Marker, ScaleControl }
