import { addDays, dayRange, daysBetween } from './dates'
import { inCurrency, roundMoney, type Exchange } from './money'
import { personCost } from './costs'
import { sameTown, simple } from './names'
import type { Stretch } from './places'
import { sameName as same } from './spots'
import { TRAVEL_KINDS, type Item, type ItemFields, type Kind, type Trip } from './types'

// How a trip gets from place to place: what is picked for each part of the way, the rental cars to compare and the
// tickets inside cities. Only what is booked goes to the calendar, and from then on the calendar holds the facts.

/** The ways to travel, in the order they are offered. A car is a rental ("car") or the person's own ("own"). */
export const WAYS = ['car', 'own', 'train', 'bus', 'flight', 'boat', 'moto', 'bike', 'walk', 'hitch', 'other'] as const
export type Way = (typeof WAYS)[number]
export const WAY_LABEL: Record<Way, string> = {
  car: 'Rental car', own: 'Own car', train: 'Train', bus: 'Bus', flight: 'Flight', boat: 'Boat or ferry', moto: 'Motorbike', bike: 'Bike', walk: 'Walk',
  hitch: 'Hitchhike', other: 'Other'
}
/** Whether it usually has to be booked. */
export const needsBooking = (way: Way): boolean => ['car', 'train', 'bus', 'flight', 'boat'].includes(way)
const KIND_OF: Record<Way, Kind> = {
  car: 'car', own: 'drive', train: 'train', bus: 'bus', flight: 'flight', boat: 'ferry', moto: 'transfer', bike: 'transfer', walk: 'transfer', hitch: 'transfer', other: 'transfer'
}
export const wayOf = (kind: Kind): Way => WAYS.find((w) => KIND_OF[w] === kind && kind !== 'transfer') ?? 'other'

export type Share = 'person' | 'total'

/** One part of the way. An empty "from" is the way there, and an empty "to" the way home. */
export interface Leg {
  id: string
  from: string
  to: string
  day: string
  way: Way
  /** What it is called, for a way that is not in the list. */
  name: string
  /** The town at home of a flight on the way there or back. Older ones don't have it. */
  home?: string
  /** Whether it has to be booked. Without that it is sorted once it is picked. */
  needs: boolean
  startTime: string | null
  endTime: string | null
  /** How many days later it arrives. */
  later: number
  price: number | null
  currency: string
  basis: Share
  company: string
  link: string
  note: string
  /** The rental car that covers it. */
  rentalId: string | null
  /** What the calendar holds for it, once it was booked. */
  itemId: string | null
}

export const INSURANCES = ['none', 'partial', 'full'] as const
export type Insurance = (typeof INSURANCES)[number]
export const INSURANCE_LABEL: Record<Insurance, string> = { none: 'None', partial: 'Partial', full: 'Full' }
export const CAR_SIZES = ['Small', 'Compact', 'Estate', 'SUV', 'Van', 'Camper'] as const

/** A car somebody rents out, to compare with others. */
export interface Offer {
  id: string
  company: string
  size: string
  seats: number | null
  automatic: boolean
  /** Null until it is known. The insurance is added to it. */
  price: number | null
  currency: string
  per: 'day' | 'total'
  partial: number | null
  full: number | null
  insurance: Insurance
  /** What you pay at most when it gets damaged, for each kind of insurance. */
  risk: Record<Insurance, number | null>
  deposit: number | null
  /** Whether it may be driven to other countries. Null while that is not known. */
  abroad: boolean | null
  where: string
  distance: string
  note: string
  link: string
  /** The AI file that added it. */
  batchId: string | null
}

export interface Rental {
  id: string
  /** Days that it is picked up or brought back away from the first and last part it covers. */
  early: number
  late: number
  startTime: string | null
  endTime: string | null
  notes: string
  offers: Offer[]
  pickedId: string | null
  itemId: string | null
}

export const blankOffer = (currency: string): Offer => ({
  id: '', company: '', size: 'Compact', seats: null, automatic: false, price: null, currency, per: 'day', partial: null, full: null, insurance: 'none',
  risk: { none: null, partial: null, full: null }, deposit: null, abroad: null, where: '', distance: '', note: '', link: '', batchId: null
})
export const blankRental = (id: string): Rental => ({ id, early: 0, late: 0, startTime: null, endTime: null, notes: '', offers: [], pickedId: null, itemId: null })
/** Rentals that are still being compared: the ones without a booking in the calendar. */
export const openRentals = (transport: Transport, items: Item[]): Rental[] => transport.rentals.filter((r) => !items.some((i) => i.id === r.itemId && i.booked))

export interface Pass {
  id: string
  name: string
  price: number | null
  /** How many days in a row it is good for, and for how many people. */
  days: number
  people: number
}
/** Days that are sorted without a pass: with single tickets, or by tapping a card in the bus as in London. */
export const SINGLES = 'singles'
export const TAP = 'tap'

/** Tickets for trams, buses and metro in one place. */
export interface CityTickets {
  city: string
  currency: string
  /** What one ride costs, to see when a pass is worth it. It is never counted as a cost. */
  single: number | null
  passes: Pass[]
  /** What is used on each day: a pass, single tickets or a tap, and the day it starts. */
  on: Record<string, { pass: string; start: string }>
  bought: boolean
  note: string
}

export interface Transport {
  legs: Leg[]
  rentals: Rental[]
  tickets: CityTickets[]
}
export const NO_TRANSPORT: Transport = { legs: [], rentals: [], tickets: [] }

/** Between two places of a trip, on the way there or on the way home. */
export interface Part {
  key: string
  from: string
  to: string
  day: string
  /** Its place in the list of stretches: the one it leads to. The way home comes after the last. */
  index: number
  leg: Leg | null
  rental: Rental | null
  /** What the calendar holds for it. */
  items: Item[]
  way: Way | null
  /** "sorted" needs no booking. */
  state: 'gap' | 'picked' | 'booked' | 'sorted'
}

/** Every part of the way through a trip, with what is known about it. */
export function partsOf(trip: Trip, list: Stretch[], items: Item[], transport: Transport): Part[] {
  const live = (id: string | null): Item | undefined => (id ? items.find((i) => i.id === id) : undefined)
  const last = list.at(-1)!
  const slots = [
    ...list.map((s, i) => ({ from: i ? list[i - 1]!.name : '', to: s.name, day: s.from, index: i })),
    { from: last.name, to: '', day: trip.endDate, index: list.length }
  ]
  const free = transport.legs.filter((l) => slots.some((s) => same(l.from, s.from) && same(l.to, s.to)))
  const made = new Set([...free, ...transport.rentals.filter((r) => free.some((l) => l.rentalId === r.id))].map((x) => x.itemId))
  // What the calendar holds on the day that the trip moves on.
  const onDay = slots.map((slot) => {
    const entries = slot.index < list.length ? list[slot.index]!.arrive : last.things.filter((e) => e.part === 'start' && e.item.startDate! >= last.to)
    return [...new Set(entries.map((e) => e.item))].filter((i) => TRAVEL_KINDS.includes(i.kind))
  })
  // A train can also go a day before or after the bed changes. Then its towns say which part it is for.
  const here = (name: string): boolean => list.some((s) => sameTown(s.name, name))
  for (const item of items.filter((i) => TRAVEL_KINDS.includes(i.kind) && i.startDate && !made.has(i.id) && !onDay.some((l) => l.includes(i)))) {
    const fits = slots.filter((s, i) => !onDay[i]!.length && Math.abs(daysBetween(item.startDate!, s.day)) <= 3 && (s.from && s.to ? sameTown(item.place, s.from) && sameTown(item.endPlace, s.to)
      : s.to ? sameTown(item.endPlace, s.to) && !here(item.place) && item.startDate! <= s.day : sameTown(item.place, s.from) && Boolean(simple(item.endPlace)) && !here(item.endPlace)))
    const slot = fits.sort((a, b) => Math.abs(daysBetween(item.startDate!, a.day)) - Math.abs(daysBetween(item.startDate!, b.day)))[0]
    if (slot) onDay[slots.indexOf(slot)]!.push(item)
  }
  const count = new Map<string, number>()
  return slots.map((slot, at): Part => {
    // A trip can take the same way twice. The one closest in time is meant.
    const leg = free.filter((l) => same(l.from, slot.from) && same(l.to, slot.to)).sort((a, b) => Math.abs(daysBetween(a.day, slot.day)) - Math.abs(daysBetween(b.day, slot.day)))[0] ?? null
    if (leg) free.splice(free.indexOf(leg), 1)
    const name = `${slot.from} > ${slot.to}`.toLowerCase()
    count.set(name, (count.get(name) ?? 0) + 1)
    const base = { ...slot, key: `${name} ${count.get(name)}`, leg, rental: null, items: [] as Item[] }

    const rental = leg?.way === 'car' ? transport.rentals.find((r) => r.id === leg.rentalId) ?? null : null
    const own = live(rental ? rental.itemId : leg?.itemId ?? null)
    const all = onDay[at]!.filter((i) => i === own || !made.has(i.id))
    // A change of train is an entry of its own, next to the one that was booked for this part.
    if (leg && own?.booked) return { ...base, rental, items: all.includes(own) ? all : [own], way: leg.way, state: 'booked' }
    // The calendar can hold a way of its own that was added there.
    const there = all.filter((i) => i !== own)
    const car = items.find((i) => i.kind === 'car' && !made.has(i.id) && i.startDate && i.startDate <= slot.day && slot.day <= (i.endDate ?? i.startDate) && slot.from && slot.to)
    const known = there.length ? there : car ? [car] : []
    const booked = known.length > 0 && known.every((i) => i.booked)
    if (known.length && (booked || !leg)) return { ...base, items: known, way: wayOf(known[0]!.kind), state: booked ? 'booked' : known.every((i) => i.booked || i.kind === 'drive') ? 'sorted' : 'picked' }
    if (leg) return { ...base, rental, items: own ? [own] : [], way: leg.way, state: leg.way === 'car' || leg.needs ? 'picked' : 'sorted' }
    // People walk to a mountain hut.
    const walked = slot.index > 0 && slot.index < list.length && list[slot.index]!.noWayFrom === null
    return { ...base, way: walked ? 'walk' : null, state: walked ? 'sorted' : 'gap' }
  })
}

/** What the calendar holds that takes people further without belonging to a part, such as a train on a day out. */
export function otherTravel(items: Item[], parts: Part[]): Item[] {
  const told = new Set(parts.flatMap((p) => p.items))
  return items.filter((i) => (i.kind === 'car' || TRAVEL_KINDS.includes(i.kind)) && i.startDate && !told.has(i)).sort((a, b) => a.startDate!.localeCompare(b.startDate!) || (a.startTime ?? '').localeCompare(b.startTime ?? ''))
}

/** "Train", or what somebody called it. */
export const wayName = (part: Pick<Part, 'way' | 'leg' | 'items'>): string =>
  part.way === 'other' ? part.leg?.name.trim() || part.items[0]?.title || WAY_LABEL.other : part.way ? WAY_LABEL[part.way] : 'No transport yet'
export const partTitle = (p: Pick<Part, 'from' | 'to'>): string => (!p.from ? `Getting to ${p.to}` : !p.to ? `Going home from ${p.from}` : `${p.from} to ${p.to}`)

/** When a part leaves and arrives, as far as that is known. */
export interface Timing { startDate: string; startTime: string | null; endDate: string; endTime: string | null }
export function timingOf(part: Part): Timing {
  const first = part.items[0], end = part.items.at(-1)
  if (part.way === 'car' || (!part.leg && first?.kind === 'car')) return { startDate: part.day, startTime: null, endDate: part.day, endTime: null }
  if (part.state === 'booked' && first && end) {
    return { startDate: first.startDate ?? part.day, startTime: first.startTime, endDate: end.endDate ?? end.startDate ?? part.day, endTime: end.endTime }
  }
  const { leg } = part
  if (leg) return { startDate: addDays(part.day, -leg.later), startTime: leg.startTime, endDate: part.day, endTime: leg.endTime }
  return { startDate: first?.startDate ?? part.day, startTime: first?.startTime ?? null, endDate: end?.endDate ?? end?.startDate ?? part.day, endTime: end?.endTime ?? null }
}

/** The day something arrives after its times changed: the next one when it goes past midnight, and back again when it no longer does. */
export function arrivalDay(item: Pick<Item, 'startDate' | 'startTime' | 'endDate' | 'endTime'>, times: Partial<Pick<Item, 'startTime' | 'endTime'>>): string | null {
  const over = (t: Pick<Item, 'startTime' | 'endTime'>): boolean => Boolean(t.startTime && t.endTime && t.endTime < t.startTime)
  const { startDate, endDate } = item, now = over({ ...item, ...times })
  if (!startDate) return endDate
  if (now && (endDate === null || endDate === startDate)) return addDays(startDate, 1)
  return !now && over(item) && endDate === addDays(startDate, 1) ? null : endDate
}

export interface RentalSpan { from: string; to: string; days: number; parts: Part[] }
/** The days a car is rented for: from the first part it covers to the last. Null when it covers nothing. */
export function rentalSpan(rental: Rental, parts: Part[]): RentalSpan | null {
  const covered = parts.filter((p) => p.leg?.way === 'car' && p.leg.rentalId === rental.id)
  const first = covered[0], last = covered.at(-1)
  if (!first || !last) return null
  const from = addDays(first.day, rental.early)
  const back = addDays(last === first ? addDays(last.day, 1) : last.day, rental.late)
  const to = back > from ? back : addDays(from, 1)
  return { from, to, days: daysBetween(from, to), parts: covered }
}

/** What a car costs for all its days. Null without a price. */
export function offerTotal(offer: Offer, days: number, insurance: Insurance = offer.insurance): number | null {
  if (offer.price === null) return null
  const extra = insurance === 'none' ? 0 : offer[insurance] ?? 0
  return (offer.price + extra) * (offer.per === 'day' ? days : 1)
}
export const pickedOffer = (rental: Rental | null): Offer | undefined => rental?.offers.find((o) => o.id === rental.pickedId)

/** What the calendar gets when a part is booked. */
export function legItem(part: Part, leg: Leg): Partial<ItemFields> {
  const t = timingOf({ ...part, items: [], state: 'picked' })
  const name = leg.way === 'other' ? leg.name.trim() || 'Transport' : WAY_LABEL[leg.way]
  return {
    kind: KIND_OF[leg.way], title: part.to ? `${name} to ${part.to}` : `${name} home`, booked: true, startDate: t.startDate, startTime: t.startTime,
    endDate: t.endDate === t.startDate ? null : t.endDate, endTime: t.endTime, place: part.from || (leg.home ?? ''), endPlace: part.to || (leg.home ?? ''),
    price: leg.price, currency: leg.currency, basis: leg.basis, link: leg.link, info: [leg.company, leg.note].filter((s) => s.trim()).join('\n')
  }
}
export function rentalItem(rental: Rental, offer: Offer, span: RentalSpan): Partial<ItemFields> {
  const about = [offer.size, offer.seats && `${offer.seats} seats`, offer.automatic ? 'automatic' : 'manual', { none: 'no insurance', partial: 'partial insurance', full: 'full insurance' }[offer.insurance]].filter(Boolean).join(', ')
  const abroad = offer.abroad === null ? '' : offer.abroad ? `Other countries allowed${offer.where.trim() && `: ${offer.where.trim()}`}` : 'Not allowed in other countries'
  return {
    kind: 'car', title: offer.company, booked: true, startDate: span.from, startTime: rental.startTime, endDate: span.to, endTime: rental.endTime, place: span.parts[0]!.from || span.parts[0]!.to,
    price: offerTotal(offer, span.days), currency: offer.currency, basis: 'total', deposit: offer.deposit, link: offer.link,
    info: [about, abroad, offer.distance, offer.note, rental.notes].filter((s) => s.trim()).join('\n')
  }
}

// ---------- tickets in a city ----------

/** The days a trip spends in a place, also when it comes back to it. */
export const daysIn = (list: Stretch[], city: string): string[] =>
  [...new Set(list.filter((s) => same(s.name, city)).flatMap((s) => dayRange(s.from, s.to)))].sort()

/** What a pass costs for everyone. Nobody knows up front what the rides without one will cost, so those have no price. */
export function passCost(t: CityTickets, id: string, people: number): number | null {
  const pass = t.passes.find((p) => p.id === id)
  return !pass || pass.price === null ? null : pass.price * Math.ceil(people / Math.max(1, pass.people))
}
const passDays = (t: CityTickets, id: string): number => Math.max(1, t.passes.find((p) => p.id === id)?.days ?? 1)

/** Puts tickets on a day, or takes them off again when they are already there. */
export function putOn(t: CityTickets, days: string[], pass: string, day: string): CityTickets['on'] {
  const without = (on: CityTickets['on'], start: string): CityTickets['on'] => Object.fromEntries(Object.entries(on).filter(([, v]) => v.start !== start))
  const there = t.on[day]
  if (there?.pass === pass) return without(t.on, there.start)
  let on = { ...t.on }
  for (const d of dayRange(day, addDays(day, passDays(t, pass) - 1)).filter((x) => days.includes(x))) {
    if (on[d]) on = without(on, on[d].start)
    on[d] = { pass, start: day }
  }
  return on
}

/** What the tickets that are put on days cost for everyone. */
export function ticketsCost(t: CityTickets, days: string[], people: number): number {
  const used = new Map(Object.entries(t.on).filter(([d]) => days.includes(d)).map(([, v]) => [v.start, v.pass]))
  return [...used.values()].reduce((sum, pass) => sum + (passCost(t, pass, people) ?? 0), 0)
}

/** From how many rides a day for each person a pass costs less than single tickets, for the pass where that is soonest. */
export function paysOff(t: CityTickets, people: number): { pass: Pass; rides: number } | null {
  if (!t.single) return null
  const single = t.single
  return t.passes.flatMap((pass) => {
    const cost = passCost(t, pass.id, people)
    return cost ? [{ pass, rides: Math.floor(cost / people / Math.max(1, pass.days) / single + 1e-9) + 1 }] : []
  }).sort((a, b) => a.rides - b.rides)[0] ?? null
}

// ---------- what it costs ----------

/** A cost that the calendar doesn't know, for one person. */
export interface Extra { perPerson: number; currency: string }

/** Bought city tickets, and the price of parts that need no booking. */
export function extrasOf(trip: Trip, list: Stretch[], parts: Part[], transport: Transport): Extra[] {
  return [
    ...transport.tickets.filter((t) => t.bought).map((t) => ({ perPerson: ticketsCost(t, daysIn(list, t.city), trip.people) / trip.people, currency: t.currency })),
    ...parts.flatMap(({ leg, state }) => (leg && state === 'sorted' && leg.price ? [{ perPerson: legCost(leg, trip.people)!, currency: leg.currency }] : []))
  ].filter((e) => e.perPerson > 0)
}

/** What one person pays for a part, in the currency it was entered in. */
export const legCost = (leg: Leg, people: number): number | null => (leg.price === null ? null : leg.basis === 'total' ? leg.price / people : leg.price)

/** Everything that is picked, booked or not, for one person. Also what belongs to no part. */
export function transportCost(trip: Trip, list: Stretch[], parts: Part[], transport: Transport, ex: Exchange, other: Item[] = []): { perPerson: number; total: number; unknown: number } {
  const all: Extra[] = []
  const seen = new Set<string>()
  const count = (items: Item[]): void => {
    for (const i of items) {
      if (seen.has(i.id)) continue
      seen.add(i.id)
      const cost = personCost(i, trip.people)
      if (cost) all.push({ perPerson: cost.amount, currency: cost.currency })
    }
  }
  count(other)
  for (const part of parts) {
    if (part.state === 'booked' || !part.leg) { count(part.items); continue }
    if (part.rental) {
      const offer = pickedOffer(part.rental), span = rentalSpan(part.rental, parts)
      if (seen.has(part.rental.id) || !offer || !span) continue
      seen.add(part.rental.id)
      const total = offerTotal(offer, span.days)
      if (total !== null) all.push({ perPerson: total / trip.people, currency: offer.currency })
      continue
    }
    const cost = legCost(part.leg, trip.people)
    if (cost !== null) all.push({ perPerson: cost, currency: part.leg.currency })
  }
  for (const t of transport.tickets) all.push({ perPerson: ticketsCost(t, daysIn(list, t.city), trip.people) / trip.people, currency: t.currency })
  let sum = 0, unknown = 0
  for (const e of all) {
    const shown = inCurrency({ price: e.perPerson, currency: e.currency }, ex)
    if (shown.currency === ex.currency) sum += shown.price!
    else if (e.perPerson) unknown++
  }
  return { perPerson: roundMoney(sum, ex.currency), total: roundMoney(sum * trip.people, ex.currency), unknown }
}
