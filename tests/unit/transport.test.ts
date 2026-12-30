import { describe, expect, it } from 'vitest'
import { readQuick } from '../../src/renderer/src/transport/quick'
import { summarise } from '../../src/shared/costs'
import { averageRating, NO_MEMORIES, photosOf, visited } from '../../src/shared/memories'
import { EUROS } from '../../src/shared/money'
import { stretches } from '../../src/shared/places'
import {
  NO_TRANSPORT, SINGLES, arrivalDay, TAP, blankOffer, blankRental, paysOff, daysIn, extrasOf, legItem, offerTotal, otherTravel, partsOf, putOn, rentalItem, rentalSpan, ticketsCost, transportCost,
  type CityTickets, type Leg, type Transport
} from '../../src/shared/transport'
import { item, trip as plain } from './shared.test'

const trip = { ...plain, destinations: 'Ljubljana, Bled, Kranjska Gora' }
const stay = (place: string, startDate: string, endDate: string) => item({ kind: 'stay', title: `${place} rooms`, place, booked: true, startDate, endDate })
const beds = [stay('Ljubljana', '2027-06-12', '2027-06-14'), stay('Bled', '2027-06-14', '2027-06-16'), stay('Kranjska Gora', '2027-06-16', '2027-06-18'), stay('Ljubljana', '2027-06-18', '2027-06-19')]
const flight = item({ kind: 'flight', title: 'Flight', booked: true, startDate: '2027-06-12', startTime: '08:45', endPlace: 'Ljubljana', price: 85 })
const items = [...beds, flight]
const list = stretches(trip, items, undefined)
const leg = (from: string, to: string, day: string, more: Partial<Leg> = {}): Leg => ({
  id: from + to, from, to, day, way: 'train', name: '', needs: true, startTime: null, endTime: null, later: 0, price: null, currency: 'EUR', basis: 'person', company: '', link: '', note: '',
  rentalId: null, itemId: null, ...more
})
const states = (transport: Transport, all = items) => partsOf(trip, list, all, transport).map((p) => p.state)

describe('the parts of a trip', () => {
  it('finds the gaps and what the calendar already holds', () => {
    expect(partsOf(trip, list, items, NO_TRANSPORT).map((p) => [p.from, p.to, p.state])).toEqual([
      ['', 'Ljubljana', 'booked'], ['Ljubljana', 'Bled', 'gap'], ['Bled', 'Kranjska Gora', 'gap'], ['Kranjska Gora', 'Ljubljana', 'gap'], ['Ljubljana', '', 'gap']
    ])
  })
  it('goes from a gap to not booked yet to booked, and needs no booking to walk', () => {
    const picked = leg('Ljubljana', 'Bled', '2027-06-14')
    expect(states({ ...NO_TRANSPORT, legs: [picked, leg('Bled', 'Kranjska Gora', '2027-06-16', { way: 'walk', needs: false })] })).toEqual(['booked', 'picked', 'sorted', 'gap', 'gap'])
    const train = item({ kind: 'train', title: 'Train', booked: true, startDate: '2027-06-14', place: 'Ljubljana', endPlace: 'Bled' })
    expect(states({ ...NO_TRANSPORT, legs: [{ ...picked, itemId: train.id }] }, [...items, train])[1]).toBe('booked')
    // Taken out of the calendar by hand.
    expect(states({ ...NO_TRANSPORT, legs: [{ ...picked, itemId: 'gone' }] })[1]).toBe('picked')
  })
  it('knows a train by its towns when it goes a day before the bed changes, and lists the rest', () => {
    const ride = (id: string, place: string, endPlace: string, startDate: string, price: number) => item({ id, kind: 'train', title: id, booked: true, startDate, place, endPlace, price })
    const early = ride('early', 'Ljubljana central', 'Bled', '2027-06-13', 32), out = ride('out', 'Bled', 'Bohinj', '2027-06-15', 5), home = ride('home', 'Ljubljana', 'Vienna', '2027-06-19', 60)
    const all = [...items, early, out, home]
    const now = partsOf(trip, stretches(trip, all, undefined), all, NO_TRANSPORT)
    expect(now.map((p) => [p.state, p.items.map((i) => i.id).filter((id) => ['early', 'out', 'home'].includes(id))])).toEqual([['booked', []], ['booked', ['early']], ['gap', []], ['gap', []], ['booked', ['home']]])
    const other = otherTravel(all, now)
    expect(other.map((i) => i.id)).toEqual(['out'])
    // The same sum as on the overview.
    expect(transportCost(trip, list, now, NO_TRANSPORT, EUROS, other).perPerson).toBe(85 + 32 + 5 + 60)
    expect(summarise(trip, all, EUROS).perPerson).toBe(85 + 32 + 5 + 60)
  })
  it('needs no booking for a drive that was planned in the calendar', () => {
    const drive = item({ kind: 'drive', title: 'Drive', startDate: '2027-06-14', place: 'Ljubljana', endPlace: 'Bled' })
    const all = [...items, drive]
    expect(partsOf(trip, stretches(trip, all, undefined), all, NO_TRANSPORT)[1]).toMatchObject({ way: 'own', state: 'sorted' })
  })
  it('writes a ride through the night on the day it leaves', () => {
    const part = partsOf(trip, list, items, { ...NO_TRANSPORT, legs: [leg('Ljubljana', 'Bled', '2027-06-14', { startTime: '22:10', endTime: '06:30', later: 1 })] })[1]!
    expect(legItem(part, part.leg!)).toMatchObject({ kind: 'train', title: 'Train to Bled', startDate: '2027-06-13', endDate: '2027-06-14', startTime: '22:10', endTime: '06:30' })
  })
})

describe('rental cars', () => {
  const offer = { ...blankOffer('EUR'), id: 'o', company: 'Blue Lake Rental', price: 38, partial: 14, insurance: 'partial' as const, deposit: 600, abroad: false }
  const rental = { ...blankRental('r'), offers: [offer], pickedId: 'o', startTime: '11:00' }
  const plan: Transport = { legs: [leg('Ljubljana', 'Bled', '2027-06-14', { way: 'car', rentalId: 'r' }), leg('Bled', 'Kranjska Gora', '2027-06-16', { way: 'car', rentalId: 'r' })], rentals: [rental], tickets: [] }
  const parts = partsOf(trip, list, items, plan)
  it('runs from the first part it covers to the last', () => {
    const span = rentalSpan(rental, parts)!
    expect(span).toMatchObject({ from: '2027-06-14', to: '2027-06-16', days: 2 })
    expect(rentalSpan({ ...rental, early: -1, late: 2 }, parts)).toMatchObject({ from: '2027-06-13', to: '2027-06-18', days: 5 })
    expect(offerTotal(offer, span.days)).toBe(104)
    expect(offerTotal(offer, span.days, 'none')).toBe(76)
    expect(offerTotal({ ...offer, per: 'total' }, span.days)).toBe(52)
    expect(rentalItem(rental, offer, span)).toMatchObject({ kind: 'car', title: 'Blue Lake Rental', startDate: '2027-06-14', startTime: '11:00', endDate: '2027-06-16', price: 104, basis: 'total', deposit: 600 })
    expect(rentalItem(rental, offer, span).info).toContain('Not allowed in other countries')
  })
  it('is split over the group and counted once', () => {
    expect(transportCost(trip, list, parts, plan, EUROS)).toEqual({ perPerson: 111, total: 444, unknown: 0 })
  })
})

describe('tickets in a city', () => {
  const t: CityTickets = {
    city: 'Ljubljana', currency: 'EUR', single: 1.3, bought: false, note: '', on: {},
    passes: [{ id: 'day', name: 'Day pass', price: 4.5, days: 1, people: 1 }, { id: 'two', name: 'Group, two days', price: 12, days: 2, people: 4 }]
  }
  const days = daysIn(list, 'ljubljana')
  it('knows every day in the city', () => expect(days).toEqual(['2027-06-12', '2027-06-13', '2027-06-14', '2027-06-18', '2027-06-19']))
  it('says from how many rides a pass pays off', () => {
    expect(paysOff({ ...t, passes: t.passes.slice(0, 1) }, 4)).toMatchObject({ pass: { id: 'day' }, rides: 4 })
    expect(paysOff(t, 4)).toMatchObject({ pass: { id: 'two' }, rides: 2 })
    expect(paysOff({ ...t, single: null }, 4)).toBeNull()
  })
  it('has no price for single tickets and tapping', () => {
    for (const way of [SINGLES, TAP]) expect(ticketsCost({ ...t, on: putOn(t, days, way, '2027-06-13') }, days, 4)).toBe(0)
  })
  it('puts a pass on the days it covers and takes it off as a whole', () => {
    const on = putOn(t, days, 'two', '2027-06-13')
    expect(Object.keys(on)).toEqual(['2027-06-13', '2027-06-14'])
    expect(ticketsCost({ ...t, on }, days, 4)).toBe(12)
    expect(putOn({ ...t, on }, days, 'two', '2027-06-14')).toEqual({})
    expect(Object.keys(putOn({ ...t, on }, days, SINGLES, '2027-06-14'))).toEqual(['2027-06-14'])
  })
  it('counts in the cost of the trip once it is bought', () => {
    const tickets = { ...t, on: putOn(t, days, 'day', '2027-06-12') }
    const plan = { ...NO_TRANSPORT, tickets: [tickets] }
    const parts = partsOf(trip, list, items, plan)
    expect(extrasOf(trip, list, parts, plan)).toEqual([])
    const extras = extrasOf(trip, list, parts, { ...plan, tickets: [{ ...tickets, bought: true }] })
    expect(summarise(trip, items, EUROS, extras).rows).toEqual([{ category: 'Flights', perPerson: 85 }, { category: 'Other transport', perPerson: 4.5 }])
  })
})

describe('the day it arrives', () => {
  const night = { startDate: '2027-06-12', startTime: '22:00', endDate: null, endTime: null }
  it('is the next one past midnight, and goes back when it is not', () => {
    expect(arrivalDay(night, { endTime: '06:30' })).toBe('2027-06-13')
    expect(arrivalDay({ ...night, endDate: '2027-06-13', endTime: '06:30' }, { startTime: '05:00' })).toBeNull()
    expect(arrivalDay(night, { endTime: '23:30' })).toBeNull()
    expect(arrivalDay({ ...night, endDate: '2027-06-14' }, { endTime: '23:30' })).toBe('2027-06-14')
  })
})

describe('one line with times and a price', () => {
  it.each([
    ['bus 10:05 to 11:20 €7', { startTime: '10:05', endTime: '11:20', price: 7, currency: 'EUR' }],
    ['train 9.40 €10.50', { startTime: '09:40', price: 10.5, currency: 'EUR' }],
    ['ferry 1200 JPY together', { price: 1200, currency: 'JPY', basis: 'total' }],
    ['train', {}],
    ['32,50', { price: 32.5 }],
    ['bus 10:05 to 11:20 32,50', { startTime: '10:05', endTime: '11:20', price: 32.5 }],
    ['train 9:40 45.90', { startTime: '09:40', price: 45.9 }],
    ['bus 10:05 to 11:20 €7 Blue Lines', { startTime: '10:05', endTime: '11:20', price: 7, currency: 'EUR', company: 'Blue Lines' }],
    ['train IC 501 9:40 from 12.30 to 14.10', { startTime: '12:30', endTime: '14:10', company: 'IC 501' }],
    ['flight 1005 to 1320 45 euro', { startTime: '10:05', endTime: '13:20', price: 45, currency: 'EUR' }],
    ['flight 1005 1320', { startTime: '10:05', endTime: '13:20' }],
    ['flight 1005', { startTime: '10:05' }],
    ['bus 930-1120 €7', { startTime: '09:30', endTime: '11:20', price: 7, currency: 'EUR' }],
    ['leaves 930 arrives 1120', { startTime: '09:30', endTime: '11:20' }],
    ['flight 1005 euro', { price: 1005, currency: 'EUR' }],
    ['train 120', {}],
    ['flight BT 1005 at 1320', { startTime: '13:20', company: 'BT 1005' }]
  ])('%s', (line, read) => expect(readQuick(line)).toEqual(read))
})

describe('a trip that is over', () => {
  const day = item({ title: 'Palace', place: 'Piran', booked: true, startDate: '2027-06-13' })
  const over = { ...trip, destinations: 'Ljubljana, Bled, Kranjska Gora, Piran' }
  const memories = {
    ...NO_MEMORIES, places: [
      { name: 'bled', rating: 5, story: '', photos: ['file:a.jpg', 'file:b.jpg'], main: 'file:b.jpg', frames: {} }, { name: 'Piran', rating: 4, story: '', photos: [], main: null, frames: {} }
    ]
  }
  const places = visited(over, stretches(over, [...items, day], undefined), [...items, day], memories)
  it('tells about every place once, also one without a night', () => {
    expect(places.map((p) => [p.name, p.nights, p.days.length])).toEqual([['Ljubljana', 3, 2], ['Bled', 2, 1], ['Kranjska Gora', 2, 1], ['Piran', 0, 0]])
    expect(places[0]!.things.map((t) => t.text)).toEqual(['Ljubljana rooms, 2 nights', 'Ljubljana rooms, 1 night'])
    expect(places[3]!.things.map((t) => t.text)).toEqual(['Palace'])
  })
  it('rates the trip by the places that have stars, and shows the main photo first', () => {
    expect(averageRating(places)).toBe(4.5)
    expect(averageRating([])).toBeNull()
    expect(photosOf(places[1]!.memory)).toEqual(['file:b.jpg', 'file:a.jpg'])
  })
})
