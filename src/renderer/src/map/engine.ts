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

/** The credits show for 5 seconds once after the app starts, and then wait behind their button, as OpenStreetMap allows. */
const SHOWN = 5000
let until: number | null = null
function foldCredits(credits: HTMLElement): void {
  // They open by themselves once the map knows what it is made from.
  const watch = new MutationObserver(() => {
    if (!credits.classList.contains('maplibregl-compact-show')) return
    watch.disconnect()
    until ??= Date.now() + SHOWN
    const fold = (): void => { credits.classList.remove('maplibregl-compact-show'); credits.removeAttribute('open') }
    if (until > Date.now()) setTimeout(fold, until - Date.now())
    else fold()
  })
  watch.observe(credits, { attributes: true, attributeFilter: ['class'] })
}

export function draw(container: HTMLElement, look: Look, options: Partial<MapOptions>): Map {
  const map = new Map({ container, style: mapStyle(look, lines), attributionControl: false, dragRotate: false, maxPitch: 0, maxZoom: 18, fadeDuration: 150, ...options })
  map.touchZoomRotate.disableRotation()
  map.keyboard.disableRotation()
  map.addControl(new AttributionControl({ compact: true }), 'bottom-right')
  foldCredits(container.querySelector<HTMLElement>('.maplibregl-ctrl-attrib')!)
  return map
}
export { Marker, ScaleControl }
