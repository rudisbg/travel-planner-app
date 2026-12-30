import { addDays, daysBetween } from './dates'
import { stayCost } from './costs'
import { EUROS, roundMoney, type Exchange } from './money'
import { tripNights } from './plan'
import type { Item, Plan, Stop, Trip } from './types'

type Dates = Pick<Trip, 'startDate' | 'endDate'>

/** "A" for the first plan of a trip. */
export const planLetter = (index: number): string => String.fromCharCode(65 + index)
export const MAX_PLANS = 8

export const bookedStays = (items: Item[]): Item[] => items.filter((i) => i.kind === 'stay' && i.booked)
/** The booked stays that a plan counts with. A fresh plan only knows the ones that were booked in it. */
export const bookedIn = (plan: Plan, items: Item[]): Item[] =>
  bookedStays(items).filter((i) => !plan.fresh || plan.stops.some((s) => s.id === i.stopId))
/** Stays that are still being compared for a stop. */
export const optionsOf = (stop: Stop, items: Item[]): Item[] => items.filter((i) => i.stopId === stop.id && !i.booked)
/** Stops that still need a decision. One with a booked stay is settled, and the booked stay speaks for it. */
export const openStops = (plan: Plan, items: Item[]): Stop[] =>
  plan.stops.filter((s) => !items.some((i) => i.stopId === s.id && i.booked)).sort((a, b) => a.startDate.localeCompare(b.startDate))

export interface PlanCost {
  total: number
  perPerson: number
  picked: number
  /** Prices left out because there is no rate for their currency yet. */
  unknown: number
}

/** Adds up stays in one currency. */
export function staysCost(stays: Item[], tripPeople: number, ex: Exchange = EUROS): Omit<PlanCost, 'picked'> {
  const costs = stays.map((i) => stayCost(i, tripPeople, ex)).filter((c) => c !== null)
  const known = costs.filter((c) => c.currency === ex.currency)
  const sum = (key: 'total' | 'perPerson'): number => roundMoney(known.reduce((n, c) => n + c[key], 0), ex.currency)
  return { total: sum('total'), perPerson: sum('perPerson'), unknown: costs.length - known.length }
}

/** What the picked options of a plan cost together. Undecided stops add nothing. */
export function planCost(plan: Plan, items: Item[], tripPeople: number, ex: Exchange = EUROS): PlanCost {
  const picks = openStops(plan, items).flatMap((s) => optionsOf(s, items).find((i) => i.id === s.pickedId) ?? [])
  return { ...staysCost(picks, tripPeople, ex), picked: picks.length }
}

/** Nights that neither a booked stay nor a stop covers, and nights covered more than once. */
export function coverage(trip: Dates, plan: Plan, items: Item[]): { gaps: string[]; twice: string[] } {
  const spans: { startDate: string | null; endDate: string | null }[] = [...bookedIn(plan, items), ...openStops(plan, items)]
  const times = (night: string): number => spans.filter((s) => s.startDate && s.endDate && s.startDate <= night && night < s.endDate).length
  const nights = tripNights(trip)
  return { gaps: nights.filter((n) => !times(n)), twice: nights.filter((n) => times(n) > 1) }
}

/** Where a new stop goes: the first nights without one, or else the same nights as the last stop, to compare. */
export function nextStop(trip: Dates, plan: Plan, items: Item[]): { startDate: string; endDate: string } | null {
  const { gaps } = coverage(trip, plan, items)
  if (gaps[0]) {
    let end = addDays(gaps[0], 1)
    while (gaps.includes(end)) end = addDays(end, 1)
    return { startDate: gaps[0], endDate: end }
  }
  const last = openStops(plan, items).at(-1)
  if (last) return { startDate: last.startDate, endDate: last.endDate }
  return trip.startDate < trip.endDate ? { startDate: trip.startDate, endDate: trip.endDate } : null
}

/**
 * Gives a stop other dates, inside the trip. A stop that began on the day this
 * one ended moves along with it and keeps its own last day where it can.
 */
export function moveStop(trip: Dates, stops: Stop[], id: string, startDate: string, endDate: string): { id: string; set: Dates }[] {
  const lastNight = addDays(trip.endDate, -1)
  const fit = (from: string, to: string): Dates => {
    const start = from < trip.startDate ? trip.startDate : from > lastNight ? lastNight : from
    const end = to > trip.endDate ? trip.endDate : to
    return { startDate: start, endDate: end > start ? end : addDays(start, 1) }
  }
  const order = [...stops].sort((a, b) => a.startDate.localeCompare(b.startDate))
  const at = order.findIndex((s) => s.id === id)
  if (at < 0) return []
  const out = [{ id, set: fit(startDate, endDate) }]
  let oldEnd = order[at]!.endDate
  for (const next of order.slice(at + 1)) {
    const newEnd = out.at(-1)!.set.endDate
    if (next.startDate !== oldEnd || newEnd === oldEnd) break
    out.push({ id: next.id, set: fit(newEnd, next.endDate) })
    oldEnd = next.endDate
  }
  return out
}

// airBaltic Club gives points for stays booked through airBaltic's own Booking.com link, which carries these two.
// From https://airbaltic.com/en/how-to-collect-points
const AIRBALTIC = { aid: '381407', label: 'abaltic-hp-navtab' }

/** Marks a Booking.com address as coming from airBaltic. Any other address stays as it is. */
export function withAirBaltic(link: string): string {
  if (!URL.canParse(link)) return link
  const url = new URL(link)
  if (!/(^|\.)booking\.com$/.test(url.hostname)) return link
  // Copied Booking.com addresses can separate their parts with ";", which would read as one long part.
  url.search = url.search.replaceAll(';', '&')
  for (const [key, value] of Object.entries(AIRBALTIC)) url.searchParams.set(key, value)
  return url.href
}

/** Searches with the place, the dates and the number of people already filled in. */
export function searchLinks(stop: Stop, people: number): { label: string; url: string }[] {
  const place = stop.place.trim()
  if (!place) return []
  const query = encodeURIComponent(place)
  const near = (what: string): string => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${what} near ${place}`)
  if (stop.lodging === 'camp') return [{ label: 'Find campsites on Google Maps', url: near('campsites') }]
  if (stop.lodging === 'hut') return [{ label: 'Find mountain huts on Google Maps', url: near('mountain huts') }]
  const dates = `checkin=${stop.startDate}&checkout=${stop.endDate}`
  return [
    { label: 'Search Booking.com', url: withAirBaltic(`https://www.booking.com/searchresults.html?ss=${query}&${dates}&group_adults=${people}&no_rooms=1&group_children=0`) },
    { label: 'Search Airbnb', url: `https://www.airbnb.com/s/${query}/homes?${dates}&adults=${people}` }
  ]
}

/** Shares the nights of a trip between its places, the first ones one more when they don't come out even. */
export const shareNights = (nights: number, places: number): number[] => Array.from({ length: places }, (_, i) => Math.floor(nights / places) + (i < nights % places ? 1 : 0))

/** Gives a place one night more or less. The next place that has one to give or can take one makes up for it, or else the one before. */
export function moveNight(nights: number[], at: number, by: 1 | -1): number[] {
  const other = [...nights.keys()].filter((i) => i !== at && (by < 0 || nights[i]! > 0)).sort((a, b) => Number(a < at) - Number(b < at) || Math.abs(a - at) - Math.abs(b - at))[0]
  return other === undefined || nights[at]! + by < 0 ? nights : nights.map((n, i) => (i === at ? n + by : i === other ? n - by : n))
}

export const nightsIn = (stop: Dates): number => daysBetween(stop.startDate, stop.endDate)
