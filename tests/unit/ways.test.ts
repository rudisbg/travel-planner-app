import { PbfWriter } from 'pbf'
import { describe, expect, it, vi } from 'vitest'
import { findTrack, lengthOf, type LonLat, type Tiles } from '../../src/main/tracks'
import { tidy, Ways } from '../../src/main/ways'
import { metersBetween, type Point } from '../../src/shared/spots'
import type { Path } from '../../src/shared/types'

const EXTENT = 4096
const world = ({ lat, lon }: Point, z: number): [number, number] => [((lon + 180) / 360) * 2 ** z, ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z]

/** A map tile with lines in it, in the format that the map service sends. */
function tile(z: number, x: number, y: number, lines: { kind: string; layer: string; points: Point[] }[]): Uint8Array {
  const pbf = new PbfWriter()
  for (const layer of new Set(lines.map((l) => l.layer))) {
    const mine = lines.filter((l) => l.layer === layer)
    pbf.writeMessage(3, (_, out) => {
      out.writeVarintField(15, 2)
      out.writeStringField(1, layer)
      mine.forEach((line, i) => out.writeMessage(2, (__, feature) => {
        feature.writePackedVarint(2, [0, i])
        feature.writeVarintField(3, 2)
        let px = 0, py = 0
        const zigzag = (n: number): number => (n << 1) ^ (n >> 31)
        feature.writePackedVarint(4, line.points.flatMap((p, j) => {
          const [wx, wy] = world(p, z)
          const cx = Math.round((wx - x) * EXTENT), cy = Math.round((wy - y) * EXTENT)
          const step = [zigzag(cx - px), zigzag(cy - py)]
          px = cx; py = cy
          return j === 0 ? [9, ...step] : [...(j === 1 ? [((line.points.length - 1) << 3) | 2] : []), ...step]
        }))
      }, null))
      out.writeStringField(3, 'class')
      for (const { kind } of mine) out.writeMessage(4, (__, value) => value.writeStringField(1, kind), null)
      out.writeVarintField(5, EXTENT)
    }, null)
  }
  return pbf.finish()
}

const A = { lat: 46.0, lon: 14.0 }, B = { lat: 46.0, lon: 14.4 }
/** A river that makes a bend to the north on its way from A to B, and a road that goes straight. */
const BEND: Point[] = [A, { lat: 46.1, lon: 14.1 }, { lat: 46.1, lon: 14.3 }, B]
const tiles: Tiles = async (z, x, y) => tile(z, x, y, [{ layer: 'waterway', kind: 'river', points: BEND }, { layer: 'transportation', kind: 'primary', points: [A, B] }])

describe('ways over the map', () => {
  it('takes a boat along the river and a car along the road', async () => {
    const boat = (await findTrack('water', A, B, tiles))!
    expect(Math.max(...boat.line.map(([, lat]) => lat))).toBeCloseTo(46.1, 2)
    expect(lengthOf(boat.line) / 1000).toBeCloseTo(BEND.slice(1).reduce((sum, p, i) => sum + metersBetween(BEND[i]!, p), 0) / 1000, 0)
    const car = (await findTrack('road', A, B, tiles))!
    expect(lengthOf(car.line)).toBeCloseTo(metersBetween(A, B), -3)
    expect(car.minutes).toBeGreaterThan(25)
    expect(car.minutes).toBeLessThan(35)
  })
  it('finds nothing where there is no railway', async () => {
    expect(await findTrack('rail', A, B, tiles)).toBeNull()
  })
  it('asks once, remembers the way, and needs no tiles for places next to each other', async () => {
    const kept = new Map<string, Path>()
    const fetch = vi.fn(async (url: string) => {
      const [z, x, y] = url.split('/').slice(-3).map(Number)
      const data = Number.isFinite(y) ? await tiles(z!, x!, y!) : null
      return { ok: true, status: 200, json: async () => ({ tiles: ['https://map.test/{z}/{x}/{y}'] }), arrayBuffer: async () => data!.slice().buffer as ArrayBuffer }
    })
    const ways = new Ways(fetch, () => ({ path: (key) => kept.get(key), keepPath: (key, path) => void kept.set(key, path) }))
    const first = await ways.find('road', A, B)
    expect(first!.points[0]).toEqual([14, 46])
    const asked = fetch.mock.calls.length
    expect(await ways.find('road', A, B)).toEqual(first)
    expect(await ways.find('road', A, { lat: 46.0005, lon: 14 })).toBeNull()
    expect(fetch.mock.calls.length).toBe(asked)
  })
  it('keeps a long way light', () => {
    const line = Array.from({ length: 9000 }, (_, i): LonLat => [14 + i * 1e-4, 46 + Math.sin(i / 40) * 0.02])
    const light = tidy(line)
    expect(light.length).toBeLessThanOrEqual(500)
    expect(light[0]).toEqual([14, 46])
    expect(tidy([[14, 46], [14.1, 46.1], [14.2, 46.2]])).toEqual([[14, 46], [14.2, 46.2]])
  })
})
