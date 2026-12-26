import { daysBetween } from './dates'
import type { Item, ItemFields, Kind, Trip } from './types'

export interface Split {
  total: number
  people: number
  perPerson: number
  /** Null when the item has no nights or days to divide by. */
  nights: number | null
  perNight: number | null
  perPersonNight: number | null
  days: number | null
}

type Priced = Pick<ItemFields, 'kind' | 'startDate' | 'endDate' | 'startTime' | 'endTime' | 'price' | 'basis' | 'people' | 'count'>

const round = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100

/** Nights always come from the dates, so they are never typed in. */
export function nightsOf(item: Pick<ItemFields, 'startDate' | 'endDate'>): number {
  return item.startDate && item.endDate ? Math.max(0, daysBetween(item.startDate, item.endDate)) : 0
}

/** Rental days are counted in blocks of 24 hours, and a started block counts. */
export function rentalDays(item: Pick<ItemFields, 'startDate' | 'endDate' | 'startTime' | 'endTime'>): number {
  const days = nightsOf(item)
  const late = item.startTime && item.endTime && item.endTime > item.startTime ? 1 : 0
  return Math.max(1, days + late)
}

/** Works out the whole split from the price as it was entered. */
export function split(item: Priced, tripPeople: number): Split | null {
  if (item.price === null) return null
  const people = item.people ?? tripPeople
  const nights = item.kind === 'stay' ? nightsOf(item) || null : null
  const days = item.kind === 'car' || item.basis === 'day' ? rentalDays(item) : null
  const times = { total: 1, person: people, night: Math.max(1, nightsOf(item)), day: days ?? 1 }[item.basis]
  // A daily or nightly price is for one car. A total or a price per person already covers them all.
  const cars = item.kind === 'car' && (item.basis === 'day' || item.basis === 'night') ? item.count : 1
  const total = item.price * times * cars
  return {
    total: round(total),
    people,
    perPerson: round(total / people),
    nights,
    perNight: nights ? round(total / nights) : null,
    perPersonNight: nights ? round(total / nights / people) : null,
    days
  }
}

export type Category = 'Stays' | 'Car rental' | 'Flights' | 'Other transport' | 'Activities' | 'Food' | 'Other'
const CATEGORY: Record<Kind, Category> = {
  stay: 'Stays', car: 'Car rental', flight: 'Flights', train: 'Other transport', bus: 'Other transport',
  ferry: 'Other transport', drive: 'Other transport', activity: 'Activities', concert: 'Activities',
  hike: 'Activities', food: 'Food', other: 'Other'
}
const ORDER: Category[] = ['Stays', 'Car rental', 'Flights', 'Other transport', 'Activities', 'Food', 'Other']

export interface CostSummary {
  rows: { category: Category; total: number }[]
  /** Booked costs for the whole group. */
  total: number
  /**
   * What someone who joins everything pays. Costs shared by fewer people count
   * at their own per-person price.
   */
  perPerson: number
  /** Prices on items that are planned but not booked. */
  planned: number
}

export function summarise(trip: Pick<Trip, 'people'>, items: Item[]): CostSummary {
  const rows = new Map<Category, number>()
  let total = 0, perPerson = 0, planned = 0
  for (const item of items) {
    const s = split(item, trip.people)
    if (!s) continue
    if (!item.booked) { planned += s.total; continue }
    total += s.total
    perPerson += s.perPerson
    rows.set(CATEGORY[item.kind], (rows.get(CATEGORY[item.kind]) ?? 0) + s.total)
  }
  return {
    rows: ORDER.filter((c) => rows.has(c)).map((category) => ({ category, total: round(rows.get(category)!) })),
    total: round(total), perPerson: round(perPerson), planned: round(planned)
  }
}

/** "€884", "€60.63" */
export function euros(n: number): string {
  const whole = Number.isInteger(n)
  return '€' + n.toLocaleString('en-GB', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })
}
