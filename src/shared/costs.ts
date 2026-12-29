import { daysBetween } from './dates'
import { EUROS, convert, inCurrency, roundMoney, type Exchange } from './money'
import type { Extra } from './transport'
import { SHARED_KINDS, type Item, type ItemFields, type Kind, type Trip } from './types'

/** What a stay costs, worked out for the whole group. */
export interface StayCost {
  /** What the amounts are in: the currency that was asked for, or the one it was entered in when there is no rate. */
  currency: string
  total: number
  people: number
  perPerson: number
  nights: number
  /** Null while the stay has no days. */
  perNight: number | null
  perPersonNight: number | null
}

type Priced = Pick<ItemFields, 'kind' | 'startDate' | 'endDate' | 'price' | 'currency' | 'basis' | 'people'>

/** Nights always come from the dates, so they are never typed in. */
export function nightsOf(item: Pick<ItemFields, 'startDate' | 'endDate'>): number {
  return item.startDate && item.endDate ? Math.max(0, daysBetween(item.startDate, item.endDate)) : 0
}

/** Works out the whole split of a stay from the price as it was entered. Null without a price, or for anything else. */
export function stayCost(entered: Priced, tripPeople: number, ex: Exchange = EUROS): StayCost | null {
  if (entered.kind !== 'stay' || entered.price === null) return null
  const item = inCurrency(entered, ex)
  const round = (n: number): number => roundMoney(n, item.currency)
  const people = item.people ?? tripPeople
  const nights = nightsOf(item)
  const total = item.price! * { total: 1, person: people, night: Math.max(1, nights) }[item.basis]
  return {
    currency: item.currency,
    total: round(total),
    people,
    perPerson: round(total / people),
    nights,
    perNight: nights ? round(total / nights) : null,
    perPersonNight: nights ? round(total / nights / people) : null
  }
}

/** What one person pays. A stay and anything else priced for the group are divided. */
export function personCost(item: Priced, tripPeople: number, ex: Exchange = EUROS): { amount: number; currency: string } | null {
  if (item.price === null) return null
  const stay = stayCost(item, tripPeople, ex)
  if (stay) return { amount: stay.perPerson, currency: stay.currency }
  const { price, currency } = inCurrency(item, ex)
  return { amount: roundMoney(item.basis === 'total' && SHARED_KINDS.includes(item.kind) ? price! / tripPeople : price!, currency), currency }
}

export type Category = 'Stays' | 'Car rental' | 'Flights' | 'Other transport' | 'Activities' | 'Food' | 'Other'
const CATEGORY: Record<Kind, Category> = {
  stay: 'Stays', car: 'Car rental', flight: 'Flights', train: 'Other transport', bus: 'Other transport',
  ferry: 'Other transport', drive: 'Other transport', transfer: 'Other transport', activity: 'Activities', concert: 'Activities',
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
  /** Prices in another currency that are left out, because the app has no rate for them yet. */
  unknown: number
}

export function summarise(trip: Pick<Trip, 'people'>, items: Item[], ex: Exchange = EUROS, extras: Extra[] = []): CostSummary {
  const rows = new Map<Category, number>()
  const round = (n: number): number => roundMoney(n, ex.currency)
  let perPerson = 0, planned = 0, staysTotal = 0, unknown = 0
  for (const item of items) {
    const cost = personCost(item, trip.people, ex)
    if (!cost) continue
    if (cost.currency !== ex.currency) {
      if (item.booked || item.kind !== 'stay') unknown++
      continue
    }
    const each = cost.amount
    if (!item.booked) {
      if (item.kind !== 'stay') planned += each
      continue
    }
    perPerson += each
    staysTotal += stayCost(item, trip.people, ex)?.total ?? 0
    rows.set(CATEGORY[item.kind], (rows.get(CATEGORY[item.kind]) ?? 0) + each)
  }
  // City tickets and the like cost money without being in the calendar.
  for (const { perPerson: price, currency } of extras) {
    const each = convert(price, currency, ex.currency, ex.rates)
    if (each === null) { unknown++; continue }
    perPerson += each
    rows.set('Other transport', (rows.get('Other transport') ?? 0) + each)
  }
  return {
    rows: ORDER.filter((c) => rows.has(c)).map((category) => ({ category, perPerson: round(rows.get(category)!) })),
    perPerson: round(perPerson), planned: round(planned), staysTotal: round(staysTotal), unknown
  }
}

/** The same costs without cents. The rows still add up to the total: the ones with the most cents are rounded up. */
export function inWholes(costs: CostSummary): CostSummary {
  const total = Math.round(costs.perPerson)
  const rows = costs.rows.map((r) => ({ ...r, perPerson: Math.floor(r.perPerson + 1e-9), rest: r.perPerson - Math.floor(r.perPerson + 1e-9) }))
  let left = total - rows.reduce((sum, r) => sum + r.perPerson, 0)
  for (const row of [...rows].sort((a, b) => b.rest - a.rest)) if (left > 0) { row.perPerson++; left-- }
  return { ...costs, rows: rows.map(({ category, perPerson }) => ({ category, perPerson })), perPerson: total }
}
