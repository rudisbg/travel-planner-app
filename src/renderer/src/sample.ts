import { addDays, today } from '../../shared/dates'
import type { ItemFields } from '../../shared/types'
import type { AppContext } from './app-context'

/** An invented trip to look around in. */
export async function addSampleTrip(act: AppContext['act']): Promise<string | undefined> {
  const start = addDays(today(), 60)
  const day = (n: number): string => addDays(start, n)
  const trip = await act('addTrip', {
    name: 'Norway by train (sample)', startDate: start, endDate: day(6), destinations: 'Bergen, Flåm, Oslo', people: 4, timeZone: 'Europe/Oslo',
    notes: 'An invented trip to try things on. Remove it under Edit trip.'
  })
  if (!trip) return undefined
  const items: Partial<ItemFields>[] = [
    { kind: 'flight', title: 'Flight to Bergen', booked: true, startDate: day(0), startTime: '10:40', endTime: '12:05', endPlace: 'Bergen', price: 95, reference: 'SAMPLE1', info: 'Bag drop closes 40 minutes before.' },
    { kind: 'stay', title: 'Harbour apartment', place: 'Bergen', booked: true, startDate: day(0), endDate: day(2), price: 520, reference: 'SAMPLE2' },
    { kind: 'activity', title: 'Fish market lunch', place: 'Bergen', startDate: day(1), startTime: '12:30' },
    { kind: 'train', title: 'Train to Flåm', booked: true, startDate: day(2), startTime: '08:35', endTime: '12:10', place: 'Bergen', endPlace: 'Flåm', price: 45 },
    { kind: 'stay', title: 'Fjord cabin', place: 'Flåm', startDate: day(2), endDate: day(4), price: 380, rating: '9.1 / 10', payment: 'online' },
    { kind: 'stay', title: 'Rooms above the bakery', place: 'Flåm', startDate: day(2), endDate: day(4), price: 145, basis: 'night', rating: '8.4 / 10', payment: 'arrival' },
    { kind: 'hike', title: 'Waterfall trail', place: 'Flåm', startDate: day(3), startTime: '10:00', info: 'Good shoes for the wet part.' },
    { kind: 'concert', title: 'Concert', place: 'Oslo', booked: true, startDate: day(5), startTime: '20:00', price: 60 },
    { kind: 'flight', title: 'Flight home', booked: true, startDate: day(6), startTime: '17:20', place: 'Oslo', price: 80 },
    { kind: 'food', title: 'Cinnamon buns somewhere good', place: 'Bergen' }
  ]
  for (const item of items) await act('addItem', trip.value, item)
  return trip.value
}
