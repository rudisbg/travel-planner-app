import { addDays, dateNumber, dayRange, daysBetween, shortDay } from './dates'
import type { Item, Trip } from './types'

/** One line on a day: the item itself, or its return or arrival on a later day. */
export interface Entry {
  item: Item
  part: 'start' | 'end'
  time: string | null
  title: string
}

const byTime = (a: Entry, b: Entry): number =>
  (a.time ?? '99').localeCompare(b.time ?? '99') || a.item.createdAt.localeCompare(b.item.createdAt)

/** What happens on a day. Stays are left out because they have their own row. */
export function entriesOn(items: Item[], day: string): Entry[] {
  const out: Entry[] = []
  for (const item of items) {
    if (item.kind === 'stay') continue
    if (item.startDate === day) out.push({ item, part: 'start', time: item.startTime, title: item.title })
    if (item.endDate === day && item.endDate !== item.startDate) {
      out.push({ item, part: 'end', time: item.endTime, title: endTitle(item) })
    }
  }
  return out.sort(byTime)
}

function endTitle(item: Item): string {
  if (item.kind === 'car') return 'Return the car'
  if (['flight', 'train', 'bus', 'ferry', 'drive'].includes(item.kind)) return `Arrive: ${item.title}`
  return `Ends: ${item.title}`
}

export const stayName = (item: Item): string => item.place || item.title

/** The stay for the night that starts on this day. A booked stay wins over a planned one. */
export function stayOn(items: Item[], day: string): Item | null {
  const fits = items.filter((i) => i.kind === 'stay' && i.startDate && i.endDate && i.startDate <= day && day < i.endDate)
  return fits.find((i) => i.booked) ?? fits[0] ?? null
}

/** Nights of a trip are all its days except the last. */
export const tripNights = (trip: Pick<Trip, 'startDate' | 'endDate'>): string[] =>
  dayRange(trip.startDate, addDays(trip.endDate, -1))

export interface NightBlock {
  from: string
  /** The morning you leave. */
  to: string
  stay: Item | null
}

/** Joins nights with the same stay, or without one, into blocks. */
export function nightBlocks(trip: Trip, items: Item[]): NightBlock[] {
  const out: NightBlock[] = []
  for (const night of tripNights(trip)) {
    const stay = stayOn(items, night)
    const last = out.at(-1)
    if (last && last.to === night && last.stay?.id === stay?.id) last.to = addDays(night, 1)
    else out.push({ from: night, to: addDays(night, 1), stay })
  }
  return out
}

/** Rows of the calendar: short trips fit in one, longer ones wrap every 7 days. */
export function calendarRows(trip: Pick<Trip, 'startDate' | 'endDate'>): string[][] {
  const days = dayRange(trip.startDate, trip.endDate)
  if (days.length <= 8) return [days]
  const rows: string[][] = []
  for (let i = 0; i < days.length; i += 7) rows.push(days.slice(i, i + 7))
  return rows
}

export const outsideTrip = (trip: Trip, item: Item): boolean =>
  item.startDate !== null && (item.startDate < trip.startDate || (item.endDate ?? item.startDate) > trip.endDate)

export interface Todo {
  key: string
  title: string
  detail: string
  action: { label: string; type: 'stay'; from: string; to: string } | { label: string; type: 'item'; itemId: string }
}

const count = (n: number, one: string, many = one + 's'): string =>
  `${['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][n] ?? n} ${n === 1 ? one : many}`

/** What still needs doing before the trip. */
export function todos(trip: Trip, items: Item[]): Todo[] {
  const out: Todo[] = []
  const blocks = nightBlocks(trip, items)
  blocks.forEach((b, i) => {
    if (b.stay) return
    const n = daysBetween(b.from, b.to)
    const last = addDays(b.to, -1)
    const first = b.from.slice(0, 7) === last.slice(0, 7) ? String(dateNumber(b.from)) : shortDay(b.from)
    const when = n === 1 ? shortDay(b.from) : `${first} ${n === 2 ? 'and' : 'to'} ${shortDay(last)}`
    const before = blocks[i - 1]?.stay
    out.push({
      key: 'night-' + b.from,
      title: `${count(n, 'night')} without a stay`,
      detail: before ? `${when}, after ${stayName(before)}` : when,
      action: { label: 'Add a stay', type: 'stay', from: b.from, to: b.to }
    })
  })
  for (const item of items) {
    if (outsideTrip(trip, item)) {
      out.push({
        key: 'outside-' + item.id, title: `${item.title} is outside the trip dates`,
        detail: `It is on ${shortDay(item.startDate!)}. Move it, or change the trip dates.`,
        action: { label: 'Open it', type: 'item', itemId: item.id }
      })
    }
    if (item.booked && !item.tickets.length && ['flight', 'train', 'bus', 'ferry', 'concert'].includes(item.kind)) {
      out.push({
        key: 'ticket-' + item.id, title: `${item.title} has no ticket file`,
        detail: 'Attach the ticket so you have it with you',
        action: { label: 'Open it', type: 'item', itemId: item.id }
      })
    }
  }
  return out
}
