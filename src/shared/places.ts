import { addDays, dayRange, daysBetween } from './dates'
import { sameTown } from './names'
import { entriesOn, stayOn, tripNights, type Entry } from './plan'
import { bookedStays, openStops, optionsOf } from './stays'
import { sameName as same } from './spots'
import { TRAVEL_KINDS, type Item, type Plan, type Trip } from './types'

/** How far the choice of a place to sleep has come. */
export type Sleep =
  | { state: 'booked'; stay: Item }
  | { state: 'picked'; stay: Item }
  | { state: 'compare'; count: number }
  | { state: 'none' }

/** Some days of the trip in one place, with everything that happens there. */
export interface Stretch {
  name: string
  from: string
  /** The day you leave. */
  to: string
  sleeps: { from: string; nights: number; sleep: Sleep }[]
  /** How you get there. */
  arrive: Entry[]
  things: Entry[]
  /** Set when nothing brings you here: the place before, or an empty text for the first place. */
  noWayFrom: string | null
  freeDays: number
}

/** Splits a trip into the places it goes through, from the booked stays, the first plan and the list of places. */
export function stretches(trip: Trip, items: Item[], plan: Plan | undefined): Stretch[] {
  const names = trip.destinations.split(',').map((s) => s.trim()).filter(Boolean)
  const nights = tripNights(trip)
  const slept = (night: string): boolean => stayOn(items, night) !== null
  const fresh = (name: string, from: string, to: string): Stretch => ({ name, from, to, sleeps: [], arrive: [], things: [], noWayFrom: null, freeDays: 0 })
  const out: Stretch[] = []
  const add = (name: string, from: string, to: string, sleep: Sleep): void => {
    const last = out.at(-1)
    const bed = { from, nights: daysBetween(from, to), sleep }
    if (last && (!name || same(last.name, name))) { last.sleeps.push(bed); if (to > last.to) last.to = to; return }
    out.push({ ...fresh(name || names[0] || trip.name, from, to), sleeps: [bed] })
  }

  if (!nights.length) out.push(fresh(names[0] ?? trip.name, trip.startDate, trip.endDate))
  const known = [
    ...bookedStays(items).filter((i) => i.startDate && i.endDate).map((i) => ({ name: i.place || i.title, from: i.startDate!, to: i.endDate!, sleep: { state: 'booked', stay: i } as Sleep })),
    // A plan made next to what is booked can hold other ideas for the same nights.
    ...(plan ? openStops(plan, items) : []).filter((s) => !dayRange(s.startDate, addDays(s.endDate, -1)).every(slept)).map((s) => {
      const options = optionsOf(s, items)
      const stay = options.find((i) => i.id === s.pickedId)
      const sleep: Sleep = stay ? { state: 'picked', stay } : options.length ? { state: 'compare', count: options.length } : { state: 'none' }
      return { name: s.place, from: s.startDate, to: s.endDate, sleep }
    })
  ].sort((a, b) => a.from.localeCompare(b.from))
  const unused = names.filter((n) => !known.some((k) => same(k.name, n)))
  // A night on a train or plane needs no bed.
  const moving = (night: string): boolean => items.some((i) => TRAVEL_KINDS.includes(i.kind) && i.startDate && i.endDate && i.startDate <= night && night < i.endDate)
  const gap = (from: string, to: string): void => {
    const open = dayRange(from, addDays(to, -1)).filter((n) => !moving(n))
    if (open.length) add(unused.shift() ?? '', open[0]!, addDays(open.at(-1)!, 1), { state: 'none' })
  }
  let day = trip.startDate
  for (const k of known) {
    if (nights.length && k.from > day) gap(day, k.from)
    add(k.name, k.from, k.to, k.sleep)
    if (k.to > day) day = k.to
  }
  if (nights.length && day < trip.endDate) gap(day, trip.endDate)
  if (!out.length) out.push(fresh(names[0] ?? trip.name, trip.startDate, trip.endDate))

  const all = dayRange(trip.startDate, trip.endDate).flatMap((d) => entriesOn(items, d).map((entry) => ({ day: d, entry })))
  const busy = new Map<Stretch, Set<string>>(out.map((s) => [s, new Set()]))
  for (const { day: d, entry } of all) {
    const { item } = entry
    const travels = TRAVEL_KINDS.includes(item.kind)
    const by = (name: string): Stretch | undefined => (name.trim() ? out.find((s) => (same(s.name, name) || (travels && sameTown(s.name, name))) && s.from <= d && d <= s.to) : undefined)
    const there = travels ? by(item.endPlace) : by(item.place)
    const at = there ?? out.findLast((s) => s.from <= d) ?? out[0]!
    // On the day of moving on, a train from the place before goes on to this one, also when there is a change on the way.
    const left = by(item.place), before = out[out.indexOf(at) - 1]
    // The train back from a day out doesn't bring you to a place where you already were.
    const arrives = travels && ((there !== undefined && (d <= at.from || !at.arrive.length)) || (d <= at.from && (!left || left === before)))
    // The end of something that began in the same place is told in its own line.
    if (entry.part === 'start' || !(at.arrive.some((e) => e.item === item) || at.things.some((e) => e.item === item))) (arrives ? at.arrive : at.things).push(entry)
    for (const x of item.kind === 'car' && item.endDate ? dayRange(d, item.endDate) : [d]) busy.get(at)!.add(x)
  }
  // People walk to a mountain hut, so it needs no ticket.
  const huts = new Set(plan?.stops.filter((s) => s.lodging === 'hut').map((s) => s.place))
  out.forEach((s, i) => {
    const before = out[i - 1]
    if (!s.arrive.length && !huts.has(s.name)) s.noWayFrom = before?.name ?? ''
    const last = i === out.length - 1
    s.freeDays = dayRange(s.from, last ? trip.endDate : addDays(s.to, -1)).filter((d) => !busy.get(s)!.has(d)).length
  })
  return out
}
