import { ACTIVITY_KINDS } from './categories'
import { isDay, isTime, isZone } from './dates'
import { CURRENCIES } from './money'
import { SPOT_TYPES, SPOT_TYPE_NAMES, kindsOf, type SpotFields } from './spots'
import { CAR_SIZES, INSURANCES, WAYS, type CityTickets, type Leg, type Offer, type Pass, type Rental, type Transport } from './transport'
import { BASES, KINDS, LODGINGS, PAYMENTS, PINS, SHARED_KINDS, TRAVEL_KINDS, type Frame, type ItemFields, type Kind, type Memories, type PlaceMemory, type StopFields, type TripFields } from './types'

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
const between = (min: number, max: number): Check => (v) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? null : `must be a number from ${min} to ${max}`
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
  rating: text(100), payment: oneOf(PAYMENTS), category: oneOf(['', ...SPOT_TYPE_NAMES]), subcategory: text(60),
  lat: orNull(between(-90, 90)), lon: orNull(between(-180, 180)), endLat: orNull(between(-90, 90)), endLon: orNull(between(-180, 180)), pin: oneOf(PINS)
}

export const STOP_CHECKS: Checks<StopFields> = { place: text(500), startDate: day, endDate: day, lodging: oneOf(LODGINGS) }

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
  if (item.category && !kindsOf(item.category).includes(item.subcategory)) out.push(`"subcategory" of ${item.category} must be one of: ${SPOT_TYPES[item.category].kinds.join(', ')}`)
  // Places far apart can make a flight land "before" it left, so only times in the same zone are compared.
  const sameDay = !item.endDate || item.endDate === item.startDate
  const crosses = item.kind === 'flight' && item.place.trim() && item.endPlace.trim()
  if (sameDay && !crosses && item.startTime && item.endTime && item.endTime < item.startTime && item.startZone === item.endZone) {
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

const NOWHERE = { lat: null, lon: null, endLat: null, endLon: null, pin: '' } as const

/** A stay, a car and a ticket can be priced for the group. Everything else is per person, whatever was asked for. */
export function settle<T extends ItemFields>(item: T): T {
  if (item.kind === 'stay') return { ...item, startTime: null, endTime: null, startZone: null, endZone: null, category: '', subcategory: '', ...NOWHERE }
  const travels = TRAVEL_KINDS.includes(item.kind), does = ACTIVITY_KINDS.includes(item.kind)
  const category = does ? item.category : ''
  return {
    ...item, basis: item.basis === 'total' && SHARED_KINDS.includes(item.kind) ? 'total' : 'person', people: null, rating: '', payment: '',
    category, subcategory: category ? item.subcategory || 'Other' : '', pin: does ? item.pin : '',
    ...(does ? { endLat: null, endLon: null } : travels ? {} : NOWHERE)
  }
}

export function pick<T extends object>(from: T, checks: Checks<T>): Record<string, unknown> {
  return Object.fromEntries(Object.keys(checks).map((k) => [k, from[k as keyof T]]))
}

/** An empty item. Only a stay starts with a price for everyone. */
export const blankItem = (kind: Kind = 'activity'): ItemFields => ({
  kind, title: '', booked: false, startDate: null, startTime: null, endDate: null, endTime: null,
  startZone: null, endZone: null, place: '', endPlace: '', info: '', reference: '', link: '',
  price: null, currency: 'EUR', basis: kind === 'stay' ? 'total' : 'person', people: null, deposit: null, rating: '', payment: '',
  category: '', subcategory: '', ...NOWHERE
})

// ---------- transport and memories, which are saved whole ----------

const bool: Check = (v) => (typeof v === 'boolean' ? null : 'must be true or false')
const id = text(100)
const listOf = <T>(checks: Checks<T>, max = 200): Check => (v) => {
  if (!Array.isArray(v) || v.length > max) return `must be a list of at most ${max}`
  for (const x of v) {
    const wrong = isRecord(x) ? complete(checks, x)[0] : 'must be an object'
    if (wrong) return `has an entry where ${wrong}`
  }
  return null
}
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
/** Like problems, and nothing may be missing that has to be there. */
const complete = <T>(checks: Checks<T>, x: Record<string, unknown>): string[] =>
  [...problems(checks, x), ...Object.keys(checks).filter((k) => !(k in x) && checks[k as keyof T](undefined) !== null).map((k) => `"${k}" is missing`)]

const LEG_CHECKS: Checks<Leg> = {
  id, from: text(500), to: text(500), day, way: oneOf(WAYS), name: text(200), home: (v) => (v === undefined ? null : text(200)(v)), needs: bool, startTime: orNull(time), endTime: orNull(time), later: whole(0, 5),
  price: orNull(money), currency: oneOf(CURRENCIES), basis: oneOf(['person', 'total']), company: text(200), link, note: text(20_000), rentalId: orNull(id), itemId: orNull(id)
}
/** The fields of a car to compare that somebody fills in. */
export const OFFER_CHECKS: Checks<Omit<Offer, 'id' | 'batchId'>> = {
  company: name, size: oneOf(CAR_SIZES), seats: orNull(whole(1, 20)), automatic: bool, price: orNull(money), currency: oneOf(CURRENCIES), per: oneOf(['day', 'total']),
  partial: orNull(money), full: orNull(money), insurance: oneOf(INSURANCES),
  risk: (v) => (isRecord(v) ? complete({ none: orNull(money), partial: orNull(money), full: orNull(money) }, v)[0] ?? null : 'must hold "none", "partial" and "full"'),
  deposit: orNull(money), abroad: orNull(bool), where: text(200), distance: text(200), note: text(20_000), link
}
const RENTAL_CHECKS: Checks<Rental> = {
  id, early: whole(-366, 366), late: whole(-366, 366), startTime: orNull(time), endTime: orNull(time), notes: text(20_000),
  offers: listOf({ id, ...OFFER_CHECKS, batchId: orNull(id) }), pickedId: orNull(id), itemId: orNull(id)
}
const PASS_CHECKS: Checks<Pass> = { id, name: text(200), price: orNull(money), days: whole(1, 366), people: whole(1, 100) }
const TICKET_CHECKS: Checks<CityTickets> = {
  city: text(500), currency: oneOf(CURRENCIES), single: orNull(money), passes: listOf(PASS_CHECKS), bought: bool, note: text(20_000),
  on: (v) => (isRecord(v) && Object.entries(v).every(([d, x]) => isDay(d) && isRecord(x) && isDay(x.start) && id(x.pass) === null) ? null : 'must hold a pass for each day')
}
const TRANSPORT_CHECKS: Checks<Transport> = { legs: listOf(LEG_CHECKS), rentals: listOf(RENTAL_CHECKS), tickets: listOf(TICKET_CHECKS) }

const photo: Check = (v) => (typeof v === 'string' && /^(preset:[a-z]+|file:[0-9a-f-]{36}\.jpg)$/.test(v) ? null : 'must be a photo of the app')
const FRAME_CHECKS: Checks<Exclude<Frame, 'whole'>> = { x: between(0, 100), y: between(0, 100), zoom: between(1, 5) }
const MEMORY_CHECKS: Checks<Memories> = {
  who: text(500), best: text(20_000), next: text(20_000), folder: orNull(text(1000)),
  places: listOf<PlaceMemory>({
    name: text(500), rating: (v) => (typeof v === 'number' && v >= 0 && v <= 5 && Number.isInteger(v * 2) ? null : 'must be 0 to 5 in steps of a half'), story: text(20_000), main: orNull(photo),
    photos: (v) => (Array.isArray(v) && v.length <= 200 && v.every((p) => photo(p) === null) ? null : 'must be a list of at most 200 photos'),
    frames: (v) => (isRecord(v) && Object.entries(v).every(([p, f]) => photo(p) === null && (f === 'whole' || (isRecord(f) && !complete(FRAME_CHECKS, f).length))) ? null : 'must hold a frame for each photo')
  })
}
export const transportProblems = (t: Transport): string[] => complete(TRANSPORT_CHECKS, t as unknown as Record<string, unknown>)
export const memoryProblems = (m: Memories): string[] => complete(MEMORY_CHECKS, m as unknown as Record<string, unknown>)
