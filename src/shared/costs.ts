import { daysBetween } from './dates'
import type { Item, ItemFields, Kind, Trip } from './types'

/** What a stay costs, worked out for the whole group. */
export interface StayCost {
  total: number
  people: number
  perPerson: number
  nights: number
  /** Null while the stay has no days. */
  perNight: number | null
  perPersonNight: number | null
}

type Priced = Pick<ItemFields, 'kind' | 'startDate' | 'endDate' | 'price' | 'basis' | 'people'>

const round = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100

/** Nights always come from the dates, so they are never typed in. */
export function nightsOf(item: Pick<ItemFields, 'startDate' | 'endDate'>): number {
  return item.startDate && item.endDate ? Math.max(0, daysBetween(item.startDate, item.endDate)) : 0
}

/** Works out the whole split of a stay from the price as it was entered. Null without a price, or for anything else. */
export function stayCost(item: Priced, tripPeople: number): StayCost | null {
  if (item.kind !== 'stay' || item.price === null) return null
  const people = item.people ?? tripPeople
  const nights = nightsOf(item)
  const total = item.price * { total: 1, person: people, night: Math.max(1, nights) }[item.basis]
  return {
    total: round(total),
    people,
    perPerson: round(total / people),
    nights,
    perNight: nights ? round(total / nights) : null,
    perPersonNight: nights ? round(total / nights / people) : null
  }
}

/** What one person pays. Prices in the calendar are entered per person, so only a stay is divided. */
export function personCost(item: Priced, tripPeople: number): number | null {
  return item.kind === 'stay' ? (stayCost(item, tripPeople)?.perPerson ?? null) : item.price
}

export type Category = 'Stays' | 'Car rental' | 'Flights' | 'Other transport' | 'Activities' | 'Food' | 'Other'
const CATEGORY: Record<Kind, Category> = {
  stay: 'Stays', car: 'Car rental', flight: 'Flights', train: 'Other transport', bus: 'Other transport',
  ferry: 'Other transport', drive: 'Other transport', activity: 'Activities', concert: 'Activities',
  hike: 'Activities', food: 'Food', other: 'Other'
}
const ORDER: Category[] = ['Stays', 'Car rental', 'Flights', 'Other transport', 'Activities', 'Food', 'Other']

export interface CostSummary {
  /** Booked costs for one person who joins everything. */
  rows: { category: Category; perPerson: number }[]
  perPerson: number
  /** Things in the calendar that are planned but not booked, for one person. Stays that are not booked are left out. */
  planned: number
  /** Booked stays for the whole group. */
  staysTotal: number
}

export function summarise(trip: Pick<Trip, 'people'>, items: Item[]): CostSummary {
  const rows = new Map<Category, number>()
  let perPerson = 0, planned = 0, staysTotal = 0
  for (const item of items) {
    const each = personCost(item, trip.people)
    if (each === null) continue
    if (!item.booked) {
      if (item.kind !== 'stay') planned += each
      continue
    }
    perPerson += each
    staysTotal += stayCost(item, trip.people)?.total ?? 0
    rows.set(CATEGORY[item.kind], (rows.get(CATEGORY[item.kind]) ?? 0) + each)
  }
  return {
    rows: ORDER.filter((c) => rows.has(c)).map((category) => ({ category, perPerson: round(rows.get(category)!) })),
    perPerson: round(perPerson), planned: round(planned), staysTotal: round(staysTotal)
  }
}

/** "€884", "€60.63" */
export function euros(n: number): string {
  const whole = Number.isInteger(n)
  return '€' + n.toLocaleString('en-GB', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })
}
