import { addDays, dayRange, daysBetween, listDays, shortDay, weekdayIndex } from './dates'
import { TRAVEL_KINDS, type Item, type Placing, type Trip } from './types'

/** Whether it goes on past midnight and ends that same night. Such an end belongs to the evening it began. */
export const endsAtNight = ({ startDate, startTime, endDate, endTime }: Pick<Item, 'startDate' | 'startTime' | 'endDate' | 'endTime'>): boolean =>
  Boolean(startDate && endDate && startTime && endTime && endDate === addDays(startDate, 1) && endTime <= '05:00' && startTime >= '12:00')

/** One line on a day: the item itself, or its return or arrival on a later day. */
export interface Entry {
  item: Item
  part: 'start' | 'end'
  time: string | null
  title: string
}

/** When people usually eat. This only decides where a meal without a time stands in its day, and it is never shown. */
const MEALS: [RegExp, string][] = [[/\bbreakfast\b/i, '08:00'], [/\bbrunch\b/i, '11:00'], [/\blunch\b/i, '13:00'], [/\b(?:dinner|supper)\b/i, '19:00']]
const usualTime = ({ item, part }: Entry): string | null =>
  (part === 'start' && !TRAVEL_KINDS.includes(item.kind) && MEALS.find(([word]) => word.test(item.title))?.[1]) || null

/** Where something without a time stands in its day: at the hour somebody dragged it to, or else when people usually do it. */
export const aboutTime = (e: Entry): string | null => (canMove(e) && e.item.near) || usualTime(e)

/** What could be at any time comes after the day and before the evening, and not after a bar at 23:00. */
const BEFORE_EVENING = '17:59'
const byTime = (a: Entry, b: Entry): number =>
  (a.time ?? aboutTime(a) ?? BEFORE_EVENING).localeCompare(b.time ?? aboutTime(b) ?? BEFORE_EVENING) || Number(a.time !== null) - Number(b.time !== null) || a.item.createdAt.localeCompare(b.item.createdAt)

/** Whether somebody can drag it to another spot. What has a time stays in the order of time. */
export const canMove = (e: Entry): boolean => e.part === 'start' && !e.time

/** Puts what was dragged right behind the thing it was dropped behind, wherever that stands now. */
function inOrder(entries: Entry[]): Entry[] {
  const ids = new Set(entries.map((e) => e.item.id))
  const placed = entries.filter((e) => canMove(e) && e.item.behind !== null && e.item.behind !== e.item.id && (!e.item.behind || ids.has(e.item.behind)))
  if (!placed.length) return entries.sort(byTime)
  const out: Entry[] = []
  const add = (e: Entry): void => { out.push(e); follow(e.item.id) }
  const follow = (id: string): void => placed.filter((e) => e.item.behind === id && !out.includes(e)).forEach(add)
  follow('')
  entries.filter((e) => !placed.includes(e)).sort(byTime).forEach(add)
  return [...out, ...placed.filter((e) => !out.includes(e))]
}

/**
 * What changes when somebody drops an item on a day, behind the given one or first when that is empty. Null leaves its
 * spot to the app, or to the hour it was dropped at. Everything else stays where it stands.
 */
export function placings(items: Item[], item: Item, day: string, behind: string | null, near: string | null = null): Placing[] {
  const before = item.startDate ? entriesOn(items, item.startDate) : []
  const at = before.findIndex((e) => e.item.id === item.id)
  const out: Placing[] = []
  for (const i of items) {
    if (i.id === item.id || i.startTime || i.behind === null) continue
    // What stood behind it moves up, and what stood behind the same thing comes after it now.
    const left = i.behind === item.id ? before[at - 1]?.item.id ?? '' : i.behind
    const now = behind !== null && i.startDate === day && left === behind ? item.id : left
    if (now !== i.behind) out.push({ id: i.id, startDate: i.startDate, endDate: i.endDate, behind: now, near: i.near })
  }
  const days = item.startDate ? daysBetween(item.startDate, day) : 0
  return [...out, { id: item.id, startDate: day, endDate: item.endDate && addDays(item.endDate, days), behind, near }]
}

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
  return inOrder(out)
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

/**
 * Rows of the calendar. A longer trip gets whole weeks, so its first and last row can hold days outside the trip. They
 * start on Monday, or on the weekday the trip starts.
 */
export function calendarRows(trip: Dates, fromFirstDay = false): string[][] {
  if (!inWeeks(trip)) return [dayRange(trip.startDate, trip.endDate)]
  const rows: string[][] = []
  const first = fromFirstDay ? trip.startDate : addDays(trip.startDate, -((weekdayIndex(trip.startDate) + 6) % 7))
  for (let day = first; day <= trip.endDate; day = addDays(day, 7)) rows.push(dayRange(day, addDays(day, 6)))
  return rows
}

/** Seven days at a time from the first day of a trip. The last ones end with the trip, so no day is empty. */
export function calendarPages(trip: Dates): string[][] {
  const rows = calendarRows(trip, true)
  return rows.length < 2 ? rows : [...rows.slice(0, -1), dayRange(addDays(trip.endDate, -6), trip.endDate)]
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
