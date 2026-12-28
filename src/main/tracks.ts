import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import { metersBetween, type Point } from '../shared/spots'
import type { PathMode } from '../shared/types'

// Finds a way along the lines of the map itself: the roads, paths, railways, ferries and rivers are all in the tiles that
// the app already draws.

export type LonLat = [lon: number, lat: number]
/** Gives one tile of the map, or null when it can't be had. */
export type Tiles = (z: number, x: number, y: number) => Promise<Uint8Array | null>

const SIZE = 4096
/** Railways are on the map from this zoom level on. */
const ROUGHEST = 8
/** Small roads and paths only show from close by. */
const FINEST: Record<PathMode, number> = { road: 11, rail: 11, water: 11, bike: 13, foot: 13 }
/** Tiles to look at first, and when that finds no way: small lines and many ferries only show from closer by. */
const TILES = [48, 150]
/** How far a station or pier can be from the middle of a place, and how much worse a meter of that is than one on the way. */
const REACH: Record<PathMode, number> = { rail: 9_000, water: 14_000, road: 8_000, bike: 3_000, foot: 1_500 }
const ACCESS = 4
/** Ends of lines this close to another line, in parts of a tile, are joined to it. Lines are drawn a little simpler from far away. */
const JOIN = 26

const lonOf = (x: number, z: number): number => (x / SIZE / 2 ** z) * 360 - 180
const latOf = (y: number, z: number): number => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / SIZE / 2 ** z))) * 180) / Math.PI
const xOf = (lon: number, z: number): number => ((lon + 180) / 360) * 2 ** z
const yOf = (lat: number, z: number): number => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z

interface Area { z: number; tiles: [x: number, y: number][] }

/** The tiles around the straight line between two places, as close by as the limit allows. */
export function tilesAlong(from: Point, to: Point, finest: number, limit = TILES[0]!): Area | null {
  const pad = Math.max(15_000, metersBetween(from, to) * 0.28)
  for (let z = finest; z >= ROUGHEST; z--) {
    const [ax, ay, bx, by] = [xOf(from.lon, z), yOf(from.lat, z), xOf(to.lon, z), yOf(to.lat, z)]
    const tileMeters = (40_075_000 / 2 ** z) * Math.cos((((from.lat + to.lat) / 2) * Math.PI) / 180)
    const room = pad / tileMeters
    const tiles: [number, number][] = []
    for (let x = Math.floor(Math.min(ax, bx) - room); x <= Math.max(ax, bx) + room; x++) {
      for (let y = Math.floor(Math.min(ay, by) - room); y <= Math.max(ay, by) + room; y++) {
        const [cx, cy] = [x + 0.5, y + 0.5]
        const t = Math.min(1, Math.max(0, ((cx - ax) * (bx - ax) + (cy - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)))
        const away = Math.hypot(cx - ax - t * (bx - ax), cy - ay - t * (by - ay))
        if (x >= 0 && y >= 0 && x < 2 ** z && y < 2 ** z && away <= room + 0.75) tiles.push([x, y])
      }
    }
    if (tiles.length <= limit) return { z, tiles }
  }
  return null
}

/** Kilometers an hour on each kind of road, with towns and queues in it. A train or boat takes any line of its own kind. */
const SPEED: Partial<Record<PathMode, Record<string, number>>> = {
  road: { motorway: 105, trunk: 80, primary: 62, secondary: 52, tertiary: 42 },
  bike: { primary: 13, secondary: 15, tertiary: 16, minor: 16, service: 12, track: 11, path: 13 },
  foot: { primary: 3.6, secondary: 4, tertiary: 4.3, minor: 4.5, service: 4.5, track: 4.5, path: 4.5 }
}
const fastest = (speeds: Record<string, number>): number => Math.max(...Object.values(speeds))

interface Line { points: [x: number, y: number][]; weight: number }

/** The lines in a tile that a train or boat can follow, cut off at its edge. Positions count over the whole world. */
function linesIn(data: Uint8Array, mode: PathMode, x: number, y: number): Line[] {
  const { layers } = new VectorTile(new PbfReader(data))
  const out: Line[] = []
  const take = (layer: string, weightOf: (kind: string) => number | null): void => {
    const all = layers[layer]
    for (let i = 0; i < (all?.length ?? 0); i++) {
      const feature = all!.feature(i)
      const weight = weightOf(String(feature.properties.class))
      if (weight === null || feature.type !== 2) continue
      const scale = SIZE / feature.extent
      for (const line of feature.loadGeometry()) {
        let points: [number, number][] = []
        const finish = (): void => { if (points.length > 1) out.push({ points, weight }); points = [] }
        for (let j = 1; j < line.length; j++) {
          const cut = clip(line[j - 1]!.x * scale, line[j - 1]!.y * scale, line[j]!.x * scale, line[j]!.y * scale)
          if (!cut) { finish(); continue }
          const [ax, ay, bx, by, whole] = cut
          if (!points.length) points.push([x * SIZE + ax, y * SIZE + ay])
          points.push([x * SIZE + bx, y * SIZE + by])
          if (!whole) finish()
        }
        finish()
      }
    }
  }
  const speeds = SPEED[mode]
  if (speeds) take('transportation', (kind) => (speeds[kind] ? fastest(speeds) / speeds[kind] : null))
  else if (mode === 'rail') take('transportation', (kind) => (kind === 'rail' ? 1 : null))
  else {
    take('transportation', (kind) => (kind === 'ferry' ? 1 : null))
    take('waterway', (kind) => (kind === 'river' || kind === 'canal' ? 1.2 : null))
  }
  return out
}

/** The part of a line piece inside a tile, and whether its end is still inside. */
function clip(ax: number, ay: number, bx: number, by: number): [number, number, number, number, boolean] | null {
  let from = 0, to = 1
  const dx = bx - ax, dy = by - ay
  for (const [p, q] of [[-dx, ax], [dx, SIZE - ax], [-dy, ay], [dy, SIZE - ay]] as const) {
    if (p === 0) { if (q < 0) return null; continue }
    const r = q / p
    if (p < 0) from = Math.max(from, r)
    else to = Math.min(to, r)
  }
  return from > to ? null : [ax + from * dx, ay + from * dy, ax + to * dx, ay + to * dy, to === 1]
}

interface Found { line: LonLat[]; cost: number }

/** The shortest way along the lines, from near one place to near the other. Null when they don't connect. */
function shortest(lines: Line[], z: number, from: Point, to: Point, reach: number): Found | null {
  const ids = new Map<string, number>()
  const nodes: [x: number, y: number][] = []
  const edges: [to: number, cost: number][][] = []
  const node = (p: [number, number]): number => {
    const key = `${Math.round(p[0])},${Math.round(p[1])}`
    let id = ids.get(key)
    if (id === undefined) { id = nodes.length; ids.set(key, id); nodes.push(p); edges.push([]) }
    return id
  }
  const at = (id: number): Point => ({ lon: lonOf(nodes[id]![0], z), lat: latOf(nodes[id]![1], z) })
  const join = (a: number, b: number, weight: number): void => {
    if (a === b) return
    const cost = metersBetween(at(a), at(b)) * weight
    edges[a]!.push([b, cost])
    edges[b]!.push([a, cost])
  }
  const CELL = 128
  const cells = new Map<string, [a: number, b: number][]>()
  const ends: number[] = []
  for (const { points, weight } of lines) {
    const line = points.map(node)
    ends.push(line[0]!, line.at(-1)!)
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1]!, line[i]!]
      join(a, b, weight)
      const [p, q] = [nodes[a]!, nodes[b]!]
      const steps = Math.ceil(Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) / CELL) + 1
      let last = ''
      for (let s = 0; s <= steps; s++) {
        const key = `${Math.floor((p[0] + ((q[0] - p[0]) * s) / steps) / CELL)},${Math.floor((p[1] + ((q[1] - p[1]) * s) / steps) / CELL)}`
        if (key === last) continue
        last = key
        const cell = cells.get(key)
        if (cell) cell.push([a, b])
        else cells.set(key, [[a, b]])
      }
    }
  }
  // A side line ends on the main one between two of its points, so it has to be tied to both.
  for (const end of new Set(ends)) {
    const [x, y] = nodes[end]!
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) {
      for (const [a, b] of cells.get(`${Math.floor(x / CELL) + i},${Math.floor(y / CELL) + j}`) ?? []) {
        if (a === end || b === end) continue
        const [p, q] = [nodes[a]!, nodes[b]!]
        const [dx, dy] = [q[0] - p[0], q[1] - p[1]]
        const t = Math.min(1, Math.max(0, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1)))
        if (Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy) > JOIN) continue
        join(end, a, 1.3)
        join(end, b, 1.3)
      }
    }
  }

  const cost = new Float64Array(nodes.length).fill(Infinity)
  const before = new Int32Array(nodes.length).fill(-1)
  const last = new Map<number, number>()
  const heap = new Heap()
  nodes.forEach((_, id) => {
    const p = at(id)
    const a = metersBetween(from, p), b = metersBetween(to, p)
    if (a <= reach) { cost[id] = a * ACCESS; heap.push(cost[id]!, id) }
    if (b <= reach) last.set(id, b * ACCESS)
  })
  let best = Infinity, goal = -1
  for (let top = heap.pop(); top; top = heap.pop()) {
    const [now, id] = top
    if (now > cost[id]!) continue
    if (now >= best) break
    const rest = last.get(id)
    // Getting off where you got on is not a trip.
    if (rest !== undefined && before[id] !== -1 && now + rest < best) { best = now + rest; goal = id }
    for (const [next, more] of edges[id]!) {
      if (now + more < cost[next]!) { cost[next] = now + more; before[next] = id; heap.push(now + more, next) }
    }
  }
  if (goal < 0) return null
  const way: LonLat[] = []
  let first = goal
  for (let id = goal; id !== -1; id = before[id]!) {
    const p = at(id)
    way.push([p.lon, p.lat])
    first = id
  }
  return { line: way.reverse(), cost: cost[goal]! - ACCESS * metersBetween(from, at(first)) }
}

class Heap {
  private list: [cost: number, id: number][] = []
  push(cost: number, id: number): void {
    const { list } = this
    let i = list.push([cost, id]) - 1
    while (i > 0) {
      const up = (i - 1) >> 1
      if (list[up]![0] <= list[i]![0]) break
      ;[list[up], list[i]] = [list[i]!, list[up]!]
      i = up
    }
  }
  pop(): [cost: number, id: number] | undefined {
    const { list } = this
    const top = list[0]
    const end = list.pop()
    if (!top || !end || !list.length) return top
    list[0] = end
    for (let i = 0; ;) {
      let low = 2 * i + 1
      if (low >= list.length) break
      if (low + 1 < list.length && list[low + 1]![0] < list[low]![0]) low++
      if (list[i]![0] <= list[low]![0]) break
      ;[list[low], list[i]] = [list[i]!, list[low]!]
      i = low
    }
    return top
  }
}

/** The way between two places. Null when the map shows none, or only a long way around. */
export async function findTrack(mode: PathMode, from: Point, to: Point, tiles: Tiles): Promise<{ line: LonLat[]; minutes: number | null } | null> {
  let tried = 0
  for (const limit of TILES) {
    const area = tilesAlong(from, to, FINEST[mode], limit)
    if (!area || area.z === tried) continue
    tried = area.z
    const way = await search(mode, from, to, area, tiles)
    const speeds = SPEED[mode]
    if (way) return { line: way.line, minutes: speeds ? Math.round((way.cost / 1000 / fastest(speeds)) * 60) : null }
  }
  return null
}

async function search(mode: PathMode, from: Point, to: Point, { z, tiles: queue }: Area, tiles: Tiles): Promise<Found | null> {
  const lines: Line[] = []
  // A few at a time, to be easy on the free map service.
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let tile = queue.shift(); tile; tile = queue.shift()) {
      const data = await tiles(z, tile[0], tile[1])
      if (data) lines.push(...linesIn(data, mode, tile[0], tile[1]))
    }
  }))
  // Neither end may reach past the middle, or two close towns would share one station.
  const direct = metersBetween(from, to)
  const way = shortest(lines, z, from, to, Math.min(REACH[mode], direct * 0.4))
  if (!way || lengthOf(way.line) > direct * 3 + 25_000) return null
  return way
}

export const lengthOf = (line: LonLat[]): number =>
  line.reduce((sum, [lon, lat], i) => (i ? sum + metersBetween({ lon: line[i - 1]![0], lat: line[i - 1]![1] }, { lon, lat }) : 0), 0)
