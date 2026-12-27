import { isDay, isTime, isZone } from './dates'
import { CURRENCIES } from './money'
import { SPOT_TYPES, SPOT_TYPE_NAMES, kindsOf, type SpotFields } from './spots'
import { BASES, KINDS, LODGINGS, PAYMENTS, type ItemFields, type StopFields, type TripFields } from './types'

// One set of checks for everything that gets saved, whoever sends it: the
// forms, the one-sentence add or a file from an AI chat.

type Check = (value: unknown) => string | null
type Checks<T> = { [K in keyof T]: Check }

const text = (max: number): Check => (v) =>
  typeof v !== 'string' ? 'must be text' : v.length > max ? `is longer than ${max} characters` : null
const orNull = (check: Check): Check => (v) => (v === null ? null : check(v))
const day: Check = (v) => (isDay(v) ? null : 'must be a real day written as YYYY-MM-DD')
const time: Check = (v) => (isTime(v) ? null : 'must be a time written as HH:MM, from 00:00 to 23:59')
const zone: Check = (v) => (isZone(v) ? null : 'must be a time zone name such as Europe/Vienna')
const money: Check = (v) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 10_000_000_000 ? null : 'must be a number, 0 or more'
const whole = (min: number, max: number): Check => (v) =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? null : `must be a whole number from ${min} to ${max}`
const oneOf = (list: readonly string[]): Check => (v) => (list.includes(v as string) ? null : `must be one of: ${list.join(', ')}`)
const name: Check = (v) => text(200)(v) ?? ((v as string).trim() ? null : 'must not be empty')

export function isWebLink(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol)
  } catch {
    return false
  }
}
const link: Check = (v) => text(4000)(v) ?? (v === '' || isWebLink(v) ? null : 'must be a web address starting with https://')

export const TRIP_CHECKS: Checks<TripFields> = {
  name, startDate: day, endDate: day, destinations: text(500), people: whole(1, 100), timeZone: zone, notes: text(20_000)
}

export const ITEM_CHECKS: Checks<ItemFields> = {
  kind: oneOf(KINDS), title: name, booked: (v) => (typeof v === 'boolean' ? null : 'must be true or false'),
  startDate: orNull(day), startTime: orNull(time), endDate: orNull(day), endTime: orNull(time),
  startZone: orNull(zone), endZone: orNull(zone),
  place: text(500), endPlace: text(500), info: text(20_000), reference: text(200), link,
  price: orNull(money), currency: oneOf(CURRENCIES), basis: oneOf(BASES), people: orNull(whole(1, 100)), deposit: orNull(money),
  rating: text(100), payment: oneOf(PAYMENTS)
}

export const STOP_CHECKS: Checks<StopFields> = { place: text(500), startDate: day, endDate: day, lodging: oneOf(LODGINGS) }

const between = (min: number, max: number): Check => (v) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? null : `must be a number from ${min} to ${max}`

export const SPOT_CHECKS: Checks<SpotFields> = {
  name, type: oneOf(SPOT_TYPE_NAMES), kind: text(60), lat: between(-90, 90), lon: between(-180, 180), note: text(20_000), link
}

/** Names every problem with the given fields. An empty list means they can be saved. */
export function problems<T>(checks: Checks<T>, fields: Record<string, unknown>): string[] {
  const out: string[] = []
  for (const [key, value] of Object.entries(fields)) {
    if (!Object.hasOwn(checks, key)) { out.push(`"${key}" is not a field the app knows`); continue }
    const problem = checks[key as keyof T](value)
    if (problem) out.push(`"${key}" ${problem}`)
  }
  return out
}

/** Problems between fields, checked on the complete trip. */
export function tripProblems(trip: TripFields): string[] {
  const out = problems(TRIP_CHECKS, pick(trip, TRIP_CHECKS))
  if (!out.length && trip.endDate < trip.startDate) out.push('The trip ends before it starts')
  if (!out.length && Date.parse(trip.endDate) - Date.parse(trip.startDate) > 366 * 86_400_000) out.push('A trip can be at most a year long')
  return out
}

/** Problems between fields, checked on the complete item. */
export function itemProblems(item: ItemFields): string[] {
  const out = problems(ITEM_CHECKS, pick(item, ITEM_CHECKS))
  if (out.length) return out
  if (!item.startDate && (item.endDate || item.startTime || item.endTime)) out.push('Add the start day as well')
  if (item.startDate && item.endDate && item.endDate < item.startDate) out.push('It ends before it starts')
  if (item.kind === 'stay' && item.startDate && (!item.endDate || item.endDate <= item.startDate)) {
    out.push('A stay needs the day you leave, at least one night after you arrive')
  }
  // Places far apart can make a flight land "before" it left, so only same-zone times are compared.
  const sameDay = !item.endDate || item.endDate === item.startDate
  if (sameDay && item.startTime && item.endTime && item.endTime < item.startTime && item.startZone === item.endZone) {
    out.push('It ends before it starts. If it ends the next day, add that day')
  }
  return out
}

export function stopProblems(stop: StopFields): string[] {
  const out = problems(STOP_CHECKS, pick(stop, STOP_CHECKS))
  if (!out.length && stop.endDate <= stop.startDate) out.push('A stay needs at least one night')
  return out
}

export function spotProblems(spot: SpotFields): string[] {
  const out = problems(SPOT_CHECKS, pick(spot, SPOT_CHECKS))
  if (!out.length && !kindsOf(spot.type).includes(spot.kind)) out.push(`"kind" of a ${spot.type} place must be one of: ${SPOT_TYPES[spot.type].kinds.join(', ')}`)
  return out
}

/** Only a stay is priced for the group. Everything else is per person, whatever was asked for. */
export function settle<T extends ItemFields>(item: T): T {
  if (item.kind === 'stay') return { ...item, startTime: null, endTime: null, startZone: null, endZone: null }
  return { ...item, basis: 'person', people: null, rating: '', payment: '' }
}

export function pick<T extends object>(from: T, checks: Checks<T>): Record<string, unknown> {
  return Object.fromEntries(Object.keys(checks).map((k) => [k, from[k as keyof T]]))
}

export const BLANK_ITEM: ItemFields = {
  kind: 'activity', title: '', booked: false, startDate: null, startTime: null, endDate: null, endTime: null,
  startZone: null, endZone: null, place: '', endPlace: '', info: '', reference: '', link: '',
  price: null, currency: 'EUR', basis: 'total', people: null, deposit: null, rating: '', payment: ''
}
