import { metersBetween, type Point } from '../shared/spots'
import type { Path, PathMode } from '../shared/types'
import { findTrack, lengthOf, type LonLat, type Tiles } from './tracks'

// Finds how a way between two places lies on the map, how long it is and about how much time it takes. It is worked out
// on this computer from the map the app draws, so no route service has to know about the trips.

type Fetch = (url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; arrayBuffer(): Promise<ArrayBuffer> }>
interface Kept { path(key: string): Path | undefined; keepPath(key: string, path: Path): void }

/** Nobody walks or cycles further than this in one go. */
const FURTHEST: Record<PathMode, number> = { road: 3_000_000, bike: 400_000, foot: 100_000, rail: 2_500_000, water: 2_500_000 }
const MOST_POINTS = 500

const round = (n: number): number => Math.round(n * 1e5) / 1e5
const spot = (p: Point): string => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`

export class Ways {
  private busy: Promise<unknown> = Promise.resolve()
  private tileUrl: string | null = null
  /** Ways that nobody could find since the app started. */
  private lost = new Set<string>()

  constructor(private fetch: Fetch, private kept: () => Kept, private track: typeof findTrack = findTrack) {}

  /** The way there. Null when there is none. Throws when the internet can't be reached. */
  find(mode: PathMode, from: Point, to: Point): Promise<Path | null> {
    const direct = metersBetween(from, to)
    if (direct < 200 || direct > FURTHEST[mode]) return Promise.resolve(null)
    const key = `${mode} ${spot(from)} ${spot(to)}`
    const old = this.kept().path(key)
    if (old) return Promise.resolve(old)
    if (this.lost.has(key)) return Promise.resolve(null)
    // One at a time, so a trip with many parts stays easy on the free map service.
    const next = this.busy.then(async () => {
      const again = this.kept().path(key)
      if (again) return again
      const found = await this.look(mode, from, to)
      if (found) this.kept().keepPath(key, found)
      else this.lost.add(key)
      return found
    })
    this.busy = next.catch(() => null)
    return next
  }

  private async look(mode: PathMode, from: Point, to: Point): Promise<Path | null> {
    const track = await this.track(mode, from, to, await this.tiles())
    if (!track) return null
    return { points: tidy([[from.lon, from.lat], ...track.line, [to.lon, to.lat]]), meters: Math.round(lengthOf(track.line)), minutes: track.minutes }
  }

  private async tiles(): Promise<Tiles> {
    if (!this.tileUrl) {
      const response = await this.fetch('https://tiles.openfreemap.org/planet', { signal: AbortSignal.timeout(15_000) })
      const url = ((await response.json()) as { tiles?: string[] }).tiles?.[0]
      if (!response.ok || !url) throw new Error('The map did not answer.')
      this.tileUrl = url
    }
    const url = this.tileUrl
    return async (z, x, y) => {
      const response = await this.fetch(url.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)), { signal: AbortSignal.timeout(20_000) })
      // The sea has no tiles in some places.
      if (response.status === 404 || response.status === 204) return null
      if (!response.ok) throw new Error('The map did not answer.')
      return new Uint8Array(await response.arrayBuffer())
    }
  }
}

/** Leaves out points that make no visible difference, so a long way stays light. */
export function tidy(points: LonLat[]): LonLat[] {
  let slack = 1e-5
  let out = thin(points, slack)
  while (out.length > MOST_POINTS) out = thin(points, slack *= 2)
  return out.map(([lon, lat]) => [round(lon), round(lat)])
}
function thin(points: LonLat[], slack: number): LonLat[] {
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const todo: [number, number][] = [[0, points.length - 1]]
  for (let part = todo.pop(); part; part = todo.pop()) {
    const [a, b] = part
    const [ax, ay] = points[a]!, [bx, by] = points[b]!
    const dx = bx - ax, dy = by - ay, long = dx * dx + dy * dy
    let most = slack, at = 0
    for (let i = a + 1; i < b; i++) {
      const [x, y] = points[i]!
      const t = long ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / long)) : 0
      const off = Math.hypot(x - ax - t * dx, y - ay - t * dy)
      if (off > most) { most = off; at = i }
    }
    if (at) { keep[at] = 1; todo.push([a, at], [at, b]) }
  }
  return points.filter((_, i) => keep[i])
}
