// Days are plain YYYY-MM-DD strings, so no time zone can shift them.
const DAY = 86_400_000
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const ms = (day: string): number => Date.parse(day + 'T00:00:00Z')
const parts = (day: string): [number, number, number] => {
  const [y, m, d] = day.split('-').map(Number)
  return [y!, m!, d!]
}

export function isDay(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && toDay(...parts(value)) === value
}

export function isTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

/** Returns null for a day that does not exist, such as 31 June. */
export function toDay(year: number, month: number, date: number): string | null {
  const t = new Date(Date.UTC(year, month - 1, date))
  if (t.getUTCFullYear() !== year || t.getUTCMonth() !== month - 1 || t.getUTCDate() !== date) return null
  return t.toISOString().slice(0, 10)
}

export const addDays = (day: string, n: number): string => new Date(ms(day) + n * DAY).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string): number => Math.round((ms(to) - ms(from)) / DAY)

/** Every day from the first to the last, both included. */
export function dayRange(from: string, to: string): string[] {
  const n = daysBetween(from, to)
  return n < 0 ? [] : Array.from({ length: n + 1 }, (_, i) => addDays(from, i))
}

export const weekdayIndex = (day: string): number => new Date(ms(day)).getUTCDay()
export const weekday = (day: string): string => WEEKDAYS[weekdayIndex(day)]!
export const dateNumber = (day: string): number => parts(day)[2]
export const monthName = (day: string): string => MONTHS[parts(day)[1] - 1]!

/** "Wed 16 June" */
export const longDay = (day: string): string => `${weekday(day)} ${shortDay(day)}`
/** "16 June" */
export const shortDay = (day: string): string => `${dateNumber(day)} ${monthName(day)}`

/** "12 to 19 June 2027", "28 June to 3 July 2027" */
export function rangeLabel(from: string, to: string): string {
  const [y1, m1] = parts(from)
  const [y2, m2] = parts(to)
  if (from === to) return `${shortDay(from)} ${y1}`
  if (y1 !== y2) return `${shortDay(from)} ${y1} to ${shortDay(to)} ${y2}`
  return `${m1 === m2 ? dateNumber(from) : shortDay(from)} to ${shortDay(to)} ${y2}`
}

/** Today in the computer's own time zone. */
export function today(now = new Date()): string {
  return toDay(now.getFullYear(), now.getMonth() + 1, now.getDate())!
}

export function formatTime(time: string, time24: boolean): string {
  if (time24) return time
  const [h, m] = time.split(':')
  const hour = Number(h)
  return `${hour % 12 || 12}:${m} ${hour < 12 ? 'am' : 'pm'}`
}

export function isZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !zone) return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

function offsetAt(instant: number, zone: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric'
    }).formatToParts(instant).map((x) => [x.type, Number(x.value)])
  )
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) - instant
}

/** The moment a local day and time happens in a time zone, summer time included. */
export function zonedInstant(day: string, time: string, zone: string): Date {
  const wall = Date.parse(`${day}T${time}:00Z`)
  const first = wall - offsetAt(wall, zone)
  return new Date(wall - offsetAt(first, zone))
}
