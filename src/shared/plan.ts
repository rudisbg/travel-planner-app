import { addDays, dayRange, daysBetween, listDays, shortDay, weekdayIndex } from './dates'
import { TRAVEL_KINDS, type Item, type Trip } from './types'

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
  if (TRAVEL_KINDS.includes(item.kind)) return `Arrive: ${item.title}`
  return `Ends: ${item.title}`
}

export const stayName = (item: Item): string => item.place || item.title

/** The booked stay for the night that starts on this day. Stays that are still being compared don't count. */
export function stayOn(items: Item[], day: string): Item | null {
  return items.find((i) => i.kind === 'stay' && i.booked && i.startDate && i.endDate && i.startDate <= day && day < i.endDate) ?? null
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

/** Joins nights with the same stay, or without one, into blocks. A night on a train or plane needs no bed. */
export function nightBlocks(trip: Trip, items: Item[]): NightBlock[] {
  const out: NightBlock[] = []
  for (const night of tripNights(trip)) {
    const stay = stayOn(items, night)
    if (!stay && items.some((i) => TRAVEL_KINDS.includes(i.kind) && i.startDate && i.endDate && i.startDate <= night && night < i.endDate)) continue
    const last = out.at(-1)
    if (last && last.to === night && last.stay?.id === stay?.id) last.to = addDays(night, 1)
    else out.push({ from: night, to: addDays(night, 1), stay })
  }
  return out
}

type Dates = Pick<Trip, 'startDate' | 'endDate'>

/** Whether the calendar of a trip is split into weeks. Up to 8 days fit in one row. */
export const inWeeks = (trip: Dates): boolean => daysBetween(trip.startDate, trip.endDate) >= 8

/** Rows of the calendar. A longer trip gets whole weeks from Monday to Sunday, so its first and last row can hold days outside the trip. */
export function calendarRows(trip: Dates): string[][] {
  if (!inWeeks(trip)) return [dayRange(trip.startDate, trip.endDate)]
  const rows: string[][] = []
  const monday = addDays(trip.startDate, -((weekdayIndex(trip.startDate) + 6) % 7))
  for (let day = monday; day <= trip.endDate; day = addDays(day, 7)) rows.push(dayRange(day, addDays(day, 6)))
  return rows
}

export const outsideTrip = (trip: Trip, item: Item): boolean =>
  item.startDate !== null && (item.startDate < trip.startDate || (item.endDate ?? item.startDate) > trip.endDate)

export interface Todo {
  key: string
  title: string
  detail: string
  action: { label: string; type: 'stays' } | { label: string; type: 'item'; itemId: string }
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
    const when = listDays(dayRange(b.from, addDays(b.to, -1)))
    const before = blocks[i - 1]?.stay
    out.push({
      key: 'night-' + b.from,
      title: `${count(n, 'night')} without a booked stay`,
      detail: before ? `${when}, after ${stayName(before)}` : when,
      action: { label: 'Compare stays', type: 'stays' }
    })
  })
  for (const item of items) {
    if (item.kind === 'stay' && !item.booked) continue
    if (outsideTrip(trip, item)) {
      out.push({
        key: 'outside-' + item.id, title: `${item.title} is outside the trip dates`,
        detail: `It is on ${shortDay(item.startDate!)}. Move it, or change the trip dates.`,
        action: { label: 'Open it', type: 'item', itemId: item.id }
      })
    }
  }
  return out
}
