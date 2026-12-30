import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { AddLayerObject, GeoJSONSource, Map as Drawn, PositionAnchor, VectorTileSource } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { DistanceUnit, Point } from '../../../shared/spots'
import { useApp } from '../app-context'
import type * as Engine from './engine'

type Corners = [[number, number], [number, number]]
const Current = createContext<{ map: Drawn; engine: typeof Engine } | null>(null)
const useDrawn = (): { map: Drawn; engine: typeof Engine } => useContext(Current)!
export const useMap = (): Drawn => useDrawn().map

/** Whether a click was on a mark. That one can be gone from the page by now, so this looks at the way the click took. */
export const onMark = (e: MouseEvent): boolean => e.composedPath().some((el) => el instanceof Element && el.classList.contains('mark'))

/** Where each map was last looked at, so it is still there after a visit to another tab. */
const lastView = new Map<string, { center: [number, number]; zoom: number }>()

/** What each of those maps shows now, for a search that starts with what is in view. */
const inView = new Map<string, Point & { zoom: number }>()
export const viewOf = (remember: string): (Point & { zoom: number }) | null => inView.get(remember) ?? null

/**
 * A map of the world. What goes on it are its children: Mark, Lines and anything that uses useMap. Without "remember" it
 * is a picture that always shows everything between the corners.
 */
export function MapView({ label, corners, padding, remember, led = false, unit, className = '', onClick, children, over }: {
  label: string; corners: Corners | null; padding: number | { top: number; bottom: number; left: number; right: number }; remember?: string; unit: DistanceUnit
  /** Something inside the map decides what is in view. */
  led?: boolean
  className?: string; onClick?: (at: Point) => void; children?: ReactNode
  /** Buttons and boxes that lie on the map without moving with it. */
  over?: ReactNode
}) {
  const { look, colour } = useApp().data.settings
  const box = useRef<HTMLDivElement>(null)
  const [drawn, setDrawn] = useState<{ map: Drawn; engine: typeof Engine } | null>(null)
  const [state, setState] = useState<'fine' | 'offline' | 'impossible'>('fine')
  const [attempt, setAttempt] = useState(0)
  const click = useRef(onClick)
  click.current = onClick
  const moving = remember !== undefined
  const shown = JSON.stringify(corners)

  useEffect(() => {
    let map: Drawn | undefined
    let gone = false
    void import('./engine').then((engine) => {
      if (gone) return
      const old = remember === undefined ? undefined : lastView.get(remember)
      try {
        map = engine.draw(box.current!, look, {
          interactive: moving, ...(old ?? (corners ? { bounds: corners, fitBoundsOptions: { padding, maxZoom: 11 } } : { center: [12, 47], zoom: 3 }))
        })
      } catch {
        setState('impossible')
        return
      }
      const drawing = map
      const seeing = (): void => { if (remember !== undefined) inView.set(remember, { lat: drawing.getCenter().lat, lon: drawing.getCenter().wrap().lng, zoom: drawing.getZoom() }) }
      seeing()
      drawing.on('moveend', seeing)
      drawing.on('style.load', () => { if (!gone) setDrawn({ map: drawing, engine }) })
      // On a small picture the full credits would cover the route, so they wait behind their button.
      if (!moving) drawing.once('idle', () => {
        const credits = drawing.getContainer().querySelector('.maplibregl-ctrl-attrib')
        credits?.classList.remove('maplibregl-compact-show')
        credits?.removeAttribute('open')
      })
      drawing.on('click', (e) => {
        // A click on a mark is meant for the mark.
        if (!onMark(e.originalEvent)) click.current?.({ lat: e.lngLat.lat, lon: e.lngLat.wrap().lng })
      })
      drawing.on('moveend', () => {
        const { lng, lat } = drawing.getCenter()
        if (remember !== undefined) lastView.set(remember, { center: [lng, lat], zoom: drawing.getZoom() })
      })
      drawing.on('error', (e) => {
        if (!('sourceId' in e)) console.error('The map has a problem.', e.error)
        // Height lines are a nice extra. Without the map itself there is nothing to see.
        else if (e.sourceId === 'map') setState('offline')
      })
      drawing.on('sourcedata', (e) => { if (e.sourceId === 'map' && e.tile) setState('fine') })
    }).catch(() => setState('impossible'))
    return () => {
      gone = true
      setDrawn(null)
      map?.remove()
    }
    // The map is drawn once for each look. Later changes go through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, look, colour])

  const first = useRef(shown)
  useEffect(() => {
    // A map that the person moves only jumps when it gets its first places.
    if (!drawn || led || !corners || first.current === shown || (moving && first.current !== 'null')) return
    first.current = shown
    drawn.map.fitBounds(corners, { padding, maxZoom: 11, animate: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawn, shown])

  useEffect(() => {
    if (!drawn || !moving) return
    const scale = new drawn.engine.ScaleControl({ unit: unit === 'km' ? 'metric' : 'imperial', maxWidth: 110 })
    drawn.map.addControl(scale, 'bottom-right')
    // Removing the whole map has already taken the scale with it.
    return () => { if (drawn.map.hasControl(scale)) drawn.map.removeControl(scale) }
  }, [drawn, moving, unit])

  useEffect(() => {
    if (state !== 'offline') return
    // Asks again for what is missing. A map that never got its first answer starts over.
    const again = (): void => {
      if (drawn?.map.getSource<VectorTileSource>('map')?.tiles?.length) drawn.map.refreshTiles('map')
      else { setState('fine'); setAttempt((n) => n + 1) }
    }
    const timer = setInterval(again, 20_000)
    window.addEventListener('online', again)
    return () => { clearInterval(timer); window.removeEventListener('online', again) }
  }, [state, drawn])

  return (
    <div className={'map-box ' + className} role="group" aria-label={label}>
      <div className="map-canvas" ref={box} />
      {drawn && <Current value={drawn}>{children}{moving && <Zoom />}</Current>}
      {over}
      {state === 'impossible' && <p className="map-note">This computer can’t draw the map. Your places are still in the list.</p>}
      {state === 'offline' && <p className="map-note">The map needs the internet. {moving && <>Your places are still here. <button className="link-button" onClick={() => { setState('fine'); setAttempt((n) => n + 1) }}>Try again</button></>}</p>}
    </div>
  )
}

function Zoom() {
  const map = useMap()
  return (
    <div className="zoom">
      <button className="plain-button" aria-label="Closer" onClick={() => map.zoomIn()}>+</button>
      <button className="plain-button" aria-label="Further away" onClick={() => map.zoomOut()}>−</button>
    </div>
  )
}

/** Keeps its children at one point of the map. With "onDrop" they can be dragged to another one. */
export function Mark({ at, anchor = 'center', shift, front = false, onDrop, children }: {
  at: Point; anchor?: PositionAnchor; front?: boolean
  /** Moves it on the screen, away from where it really is. */
  shift?: { x: number; y: number }; onDrop?: (at: Point) => void; children: ReactNode
}) {
  const { map, engine } = useDrawn()
  const [element] = useState(() => {
    const made = document.createElement('div')
    made.className = 'mark'
    return made
  })
  const drop = useRef(onDrop)
  drop.current = onDrop
  const draggable = onDrop !== undefined
  const x = shift?.x ?? 0, y = shift?.y ?? 0
  useLayoutEffect(() => {
    const marker = new engine.Marker({ element, anchor, draggable, offset: [x, y] }).setLngLat([at.lon, at.lat]).addTo(map)
    let dragged = false
    marker.on('dragstart', () => { dragged = true })
    marker.on('dragend', () => {
      const { lng, lat } = marker.getLngLat().wrap()
      drop.current?.({ lat, lon: lng })
    })
    // Letting go of a mark is not a click on it.
    const press = (): void => { dragged = false }
    const click = (e: MouseEvent): void => { if (dragged) e.stopPropagation() }
    element.addEventListener('pointerdown', press, true)
    element.addEventListener('click', click, true)
    return () => {
      element.removeEventListener('pointerdown', press, true)
      element.removeEventListener('click', click, true)
      marker.remove()
    }
  }, [map, engine, element, anchor, draggable, x, y, at.lon, at.lat])
  useLayoutEffect(() => { element.style.zIndex = front ? '3' : '' }, [element, front])
  return createPortal(children, element)
}

export interface Line { points: [lon: number, lat: number][]; dashed?: boolean }

/** Draws lines on the map, under the marks. Dashed ones are drawn with gaps. */
export function Lines({ id, lines, color, width, opacity = 1, solid = false }: { id: string; lines: Line[]; color: string; width: number; opacity?: number; solid?: boolean }) {
  const map = useMap()
  const data = JSON.stringify({
    type: 'FeatureCollection',
    features: lines.map((l) => ({ type: 'Feature', properties: { dashed: Boolean(l.dashed) }, geometry: { type: 'LineString', coordinates: l.points } }))
  })
  useEffect(() => {
    const layer = (dashed: boolean): AddLayerObject => ({
      id: id + (dashed ? '-dashed' : ''), type: 'line', source: id, filter: ['==', ['get', 'dashed'], dashed], layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': color, 'line-width': width, 'line-opacity': opacity, ...(dashed && !solid ? { 'line-dasharray': [1.6, 2.4] } : {}) }
    })
    map.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
    map.addLayer(layer(false))
    map.addLayer(layer(true))
    return () => {
      // Nothing is left to clean up when the whole map is gone.
      if (!map.style?.getSource(id)) return
      for (const l of [id, id + '-dashed']) if (map.getLayer(l)) map.removeLayer(l)
      map.removeSource(id)
    }
  }, [map, id, color, width, opacity, solid])
  useEffect(() => { map.getSource<GeoJSONSource>(id)?.setData(JSON.parse(data)) }, [map, id, data, color, width, opacity, solid])
  return null
}
