import { describe, expect, it } from 'vitest'
import { blocksOf, spanOf } from '../../src/shared/hours'
import { lineOf } from '../../src/shared/line'
import { placeNotes } from '../../src/shared/note-places'

const timed = (start: string, end: string | null = null) => ({ start, end }), loose = (about: string | null = null) => ({ start: null, end: null, about })
const blocks = (...list: Parameters<typeof blocksOf>[0]) => blocksOf(list, 7, 22, 1, 1)

describe('a day by the hour', () => {
  it('shows 7 to 22, and more when something is earlier or later', () => {
    expect(spanOf([timed('10:00', '12:00'), loose()])).toEqual({ from: 7, to: 22 })
    expect(spanOf([timed('05:40', '07:10'), timed('21:15', '')])).toEqual({ from: 5, to: 24 })
  })
  it('puts what has a time at its hour, as long as it takes', () => {
    expect(blocks(timed('08:00', '10:30'), timed('20:00'))).toEqual([{ top: 1, height: 2.5 }, { top: 13, height: 1 }])
  })
  it('puts what has no time between the ones around it, and a meal near its hour', () => {
    const [walk, tour, dinner, show] = blocks(loose(), timed('10:00', '12:00'), loose('19:00'), timed('20:00'))
    expect(walk!.top).toBe(0)
    expect(tour!.top).toBe(3)
    expect(dinner!.top).toBe(12)
    expect(show!.top).toBe(13)
  })
  it('keeps what was dragged to an hour there, and makes room around it', () => {
    const dropped = { start: null, end: null, near: '10:30' }
    expect(spanOf([{ ...dropped, near: '05:15' }, { ...dropped, near: '22:30' }])).toEqual({ from: 5, to: 24 })
    const [flight, cards, tour] = blocks(timed('09:00', '13:00'), dropped, timed('15:00'))
    expect([flight, cards, tour]).toEqual([{ top: 2, height: 1.5 }, { top: 3.5, height: 1 }, { top: 8, height: 1 }])
    expect(blocks({ ...dropped, near: '14:45' }, timed('15:00')).map((b) => b.top)).toEqual([7, 8])
  })
  it('puts what could be anywhere in a gap before a late one, so the day stays as long as it is', () => {
    const any = { start: null, end: null, free: true }
    expect(blocks(timed('10:00', '12:00'), timed('21:00'), any).map((b) => b.top)).toEqual([3, 14, 13])
    expect(blocks(timed('10:00', '12:00'), any).map((b) => b.top)).toEqual([3, 5])
  })
  it('keeps the order without one covering another when there is little room', () => {
    const list = blocks(timed('09:00', '13:00'), timed('10:00'), loose(), loose(), timed('10:30'), loose('08:00'))
    list.slice(1).forEach((b, i) => expect(b.top).toBeGreaterThanOrEqual(list[i]!.top + list[i]!.height - 1e-9))
  })
})

describe('cards next to their place on the map', () => {
  const area = { left: 300, top: 80, right: 1200, bottom: 700 }, card = { w: 230, h: 180 }, name = { w: 90, h: 32 }
  const apart = (a: { x: number; y: number }, b: { x: number; y: number }, { w, h }: { w: number; h: number }) => a.x + w <= b.x || b.x + w <= a.x || a.y + h <= b.y || b.y + h <= a.y
  it('keeps them in the free part and off each other', () => {
    const dots = [{ x: 400, y: 380 }, { x: 640, y: 250 }, { x: 1150, y: 520 }]
    const placed = placeNotes(dots, dots.map(() => card), dots.map(() => name), area)
    expect(placed.map((p) => p.full)).toEqual([true, true, true])
    placed.forEach((p, i) => {
      expect(p.x).toBeGreaterThanOrEqual(area.left)
      expect(p.x + card.w).toBeLessThanOrEqual(area.right)
      expect(p.y).toBeGreaterThanOrEqual(area.top)
      expect(p.y + card.h).toBeLessThanOrEqual(area.bottom)
      placed.slice(i + 1).forEach((q) => expect(apart(p, q, card)).toBe(true))
    })
  })
  it('shows only some names when it is crowded, but always the card that was opened', () => {
    const dots = Array.from({ length: 14 }, (_, i) => ({ x: 700 + (i % 4) * 12, y: 400 + i * 4 }))
    const placed = placeNotes(dots, dots.map(() => card), dots.map(() => name), area, 6)
    expect(placed.some((p) => !p.full)).toBe(true)
    expect(placed[6]!.full).toBe(true)
  })
  it('leaves a dot without a name in sight', () => {
    const at = { x: 500, y: 300 }
    for (const [x, y] of [[500, 270], [500, 330], [560, 300], [440, 300], [530, 280]] as const) {
      const [spot] = placeNotes([at], [null], [name], area, -1, { bare: [{ x, y }] })
      const covers = x + 9 > spot!.x && x - 9 < spot!.x + name.w && y + 9 > spot!.y && y - 9 < spot!.y + name.h
      expect(covers, `the dot at ${x}, ${y}`).toBe(false)
    }
  })
  it('shows only the name rather than lie on another dot, and leaves the route in sight', () => {
    const small = { left: 0, top: 0, right: 260, bottom: 220 }
    expect(placeNotes([{ x: 60, y: 110 }, { x: 200, y: 110 }], [{ w: 240, h: 180 }, null], [name, name], small)[0]!.full).toBe(false)
    // The line leaves to the right of the dot, so the card goes elsewhere.
    const way = Array.from({ length: 40 }, (_, i) => ({ x: 500 + i * 10, y: 300 }))
    const [spot] = placeNotes([{ x: 500, y: 300 }], [card], [name], area, -1, { way })
    expect(way.filter((p) => p.x > spot!.x && p.x < spot!.x + card.w && p.y > spot!.y && p.y < spot!.y + card.h)).toEqual([])
  })
  it('has nothing to do without places', () => expect(placeNotes([], [], [], area)).toEqual([]))
})

it('ends a stay at the train out of its town, also when it goes by the name of the hotel', () => {
  const days = ['2027-03-05', '2027-03-06', '2027-03-07', '2027-03-08']
  const train = { key: 't', day: days[1]!, start: '12:00', endDay: days[1]!, end: '14:00', from: 'Lisbon', to: 'Porto', name: '' }
  const [week] = lineOf({ startDate: days[0]!, endDate: days[3]! }, [days], { across: 4, width: 1180 }, [train], [
    { key: 'a', name: 'Tiled flat', place: 'Lisbon', from: days[0]!, to: days[1]! }, { key: 'b', name: 'River room', place: 'Porto', from: days[1]!, to: days[3]! }
  ])
  const [square] = week!.squares
  expect(week!.pieces.find((p) => p.bed?.key === 'a')!.to).toBeCloseTo(square!.from, 5)
  expect(week!.pieces.find((p) => p.bed?.key === 'b')!.from).toBeCloseTo(square!.to, 5)
})
