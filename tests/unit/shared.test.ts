import { describe, expect, it } from 'vitest'
import { euros, split, summarise } from '../../src/shared/costs'
import { isDay, rangeLabel, zonedInstant } from '../../src/shared/dates'
import { calendarRows, entriesOn, nightBlocks, todos } from '../../src/shared/plan'
import type { Item, Trip } from '../../src/shared/types'

export const trip: Trip = {
  id: 't1', name: 'Sample trip', startDate: '2027-06-12', endDate: '2027-06-19', destinations: '', people: 4,
  timeZone: 'Europe/Vienna', notes: '', cover: 'preset:hills', source: 'you', batchId: null,
  createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z'
}
let n = 0
export const item = (over: Partial<Item>): Item => ({
  id: 'i' + ++n, tripId: 't1', kind: 'activity', title: 'Thing', booked: false, startDate: null, startTime: null,
  endDate: null, endTime: null, startZone: null, endZone: null, place: '', endPlace: '', info: '', reference: '',
  link: '', price: null, basis: 'total', people: null, count: 1, deposit: null, tickets: [], source: 'you', batchId: null,
  createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z', ...over
})

describe('group costs', () => {
  it('splits a stay total by nights and people', () => {
    expect(split(item({ kind: 'stay', startDate: '2027-06-12', endDate: '2027-06-15', price: 480 }), 8)).toMatchObject({
      total: 480, nights: 3, perNight: 160, perPerson: 60, perPersonNight: 20
    })
  })
  it('works back from a price per person or per night', () => {
    const stay = { kind: 'stay', startDate: '2027-06-12', endDate: '2027-06-15' } as const
    expect(split(item({ ...stay, price: 20, basis: 'person' }), 8)!.total).toBe(160)
    expect(split(item({ ...stay, price: 100, basis: 'night' }), 8)!.total).toBe(300)
  })
  it('multiplies a car by days and number of cars, and leaves the deposit out', () => {
    const car = item({ kind: 'car', startDate: '2027-06-12', endDate: '2027-06-16', price: 50, basis: 'day', count: 2, deposit: 200 })
    expect(split(car, 8)).toMatchObject({ total: 400, days: 4, perPerson: 50 })
    expect(split({ ...car, startTime: '10:00', endTime: '12:00' }, 8)!.days).toBe(5)
    expect(split({ ...car, basis: 'total' }, 8)!.total).toBe(50)
  })
  it('lets one cost have fewer people than the trip', () => {
    expect(split(item({ price: 60, people: 3 }), 8)!.perPerson).toBe(20)
  })
  it('adds up booked costs and keeps planned ones apart', () => {
    const items = [
      item({ kind: 'stay', booked: true, price: 400, startDate: '2027-06-12', endDate: '2027-06-14' }),
      item({ kind: 'flight', booked: true, price: 90, basis: 'person' }),
      item({ price: 30 })
    ]
    expect(summarise(trip, items)).toEqual({
      rows: [{ category: 'Stays', total: 400 }, { category: 'Flights', total: 360 }], total: 760, perPerson: 190, planned: 30
    })
  })
  it('writes euros', () => {
    expect(euros(1960)).toBe('€1,960')
    expect(euros(60.625)).toBe('€60.63')
    expect(euros(12.5)).toBe('€12.50')
  })
})

describe('dates', () => {
  it('knows real days', () => {
    expect(isDay('2027-02-29')).toBe(false)
    expect(isDay('2028-02-29')).toBe(true)
  })
  it('writes ranges', () => {
    expect(rangeLabel('2027-06-12', '2027-06-19')).toBe('12 to 19 June 2027')
    expect(rangeLabel('2027-06-28', '2027-07-03')).toBe('28 June to 3 July 2027')
    expect(rangeLabel('2026-12-28', '2027-01-03')).toBe('28 December 2026 to 3 January 2027')
  })
  it('follows summer time', () => {
    expect(zonedInstant('2027-06-12', '10:40', 'Europe/Vienna').toISOString()).toBe('2027-06-12T08:40:00.000Z')
    expect(zonedInstant('2027-12-12', '10:40', 'Europe/Vienna').toISOString()).toBe('2027-12-12T09:40:00.000Z')
    expect(zonedInstant('2027-03-28', '03:30', 'Europe/Riga').toISOString()).toBe('2027-03-28T01:30:00.000Z')
  })
})

describe('trip plan', () => {
  const bled = item({ kind: 'stay', title: 'Guesthouse', place: 'Bled', booked: true, startDate: '2027-06-12', endDate: '2027-06-15' })
  it('finds nights without a stay', () => {
    expect(nightBlocks(trip, [bled]).map((b) => [b.from, b.to, b.stay?.place ?? null])).toEqual([
      ['2027-06-12', '2027-06-15', 'Bled'], ['2027-06-15', '2027-06-19', null]
    ])
    expect(todos(trip, [bled])[0]).toMatchObject({ title: 'Four nights without a stay', detail: '15 to 18 June, after Bled' })
  })
  it('reminds about missing tickets and items outside the trip', () => {
    const flight = item({ kind: 'flight', title: 'Flight home', booked: true, startDate: '2027-06-19' })
    const late = item({ title: 'Museum', startDate: '2027-06-21' })
    expect(todos(trip, [flight, late]).map((t) => t.title)).toEqual(expect.arrayContaining(['Flight home has no ticket file', 'Museum is outside the trip dates']))
  })
  it('shows a car on the day it goes back', () => {
    const car = item({ kind: 'car', title: 'Pick up the car', startDate: '2027-06-12', startTime: '12:00', endDate: '2027-06-19', endTime: '15:00' })
    expect(entriesOn([car], '2027-06-19')).toMatchObject([{ part: 'end', time: '15:00', title: 'Return the car' }])
  })
  it('wraps long trips into rows', () => {
    expect(calendarRows(trip)).toHaveLength(1)
    expect(calendarRows({ startDate: '2027-06-01', endDate: '2027-06-15' }).map((r) => r.length)).toEqual([7, 7, 1])
  })
})
