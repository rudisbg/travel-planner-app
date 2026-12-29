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

/** The ways a date can be written. The settings page offers them. */
export const DATE_FORMATS = ['31/12/2027', '31.12.2027', '12/31/2027', '2027-12-31'] as const
export type DateFormat = (typeof DATE_FORMATS)[number]

interface Written { full: (y: string, m: string, d: string) => string; short: (m: string, d: string) => string; order: 'dmy' | 'mdy' | 'ymd'; mark: string; hint: string; words: string }
const WRITTEN: Record<DateFormat, Written> = {
  '31/12/2027': { full: (y, m, d) => `${d}/${m}/${y}`, short: (m, d) => `${d}/${m}`, order: 'dmy', mark: '/', hint: 'dd/mm/yyyy', words: 'day/month/year' },
  '31.12.2027': { full: (y, m, d) => `${d}.${m}.${y}`, short: (m, d) => `${d}.${m}.`, order: 'dmy', mark: '.', hint: 'dd.mm.yyyy', words: 'day.month.year' },
  '12/31/2027': { full: (y, m, d) => `${m}/${d}/${y}`, short: (m, d) => `${m}/${d}`, order: 'mdy', mark: '/', hint: 'mm/dd/yyyy', words: 'month/day/year' },
  '2027-12-31': { full: (y, m, d) => `${y}-${m}-${d}`, short: (m, d) => `${m}-${d}`, order: 'ymd', mark: '-', hint: 'yyyy-mm-dd', words: 'year-month-day' }
}
// Every screen writes dates, so the chosen way is kept here instead of being passed along everywhere.
let written = WRITTEN['31/12/2027']
export const writeDatesAs = (format: DateFormat): void => { written = WRITTEN[format] ?? WRITTEN['31/12/2027'] }
export const dateStyle = (): Pick<Written, 'order' | 'mark' | 'hint' | 'words'> => written

/** "16/06/2027", or as chosen in the settings. */
export const fullDay = (day: string): string => written.full(...(day.split('-') as [string, string, string]))
/** "16/06" */
export const shortDay = (day: string): string => written.short(...(day.split('-').slice(1) as [string, string]))
/** "Wed 16/06" */
export const longDay = (day: string): string => `${weekday(day)} ${shortDay(day)}`

/**
 * Reads a typed day such as 12/06/2027, 12.6.2027 or 12-06-2027, in the order chosen in the settings. One that starts
 * with the year is always clear. Null when it is not finished or does not exist.
 */
export function readDay(typed: string): string | null {
  const [a, b, c, ...more] = typed.trim().replace(/\.$/, '').split(/[\s./-]+/)
  if (!a || !b || !c || more.length || ![a, b, c].every((x) => /^\d+$/.test(x))) return null
  const [year, month, date] = a.length === 4 ? [a, b, c] : written.order === 'mdy' ? [c, a, b] : [c, b, a]
  return /^[1-9]\d{3}$/.test(year) && month.length < 3 && date.length < 3 ? toDay(Number(year), Number(month), Number(date)) : null
}
/** "12/06/2027 to 19/06/2027" */
export const rangeLabel = (from: string, to: string): string => (from === to ? fullDay(from) : `${fullDay(from)} to ${fullDay(to)}`)

/** "12/06, 14/06 and 16/06 to 19/06". Three days or more in a row become a range. */
export function listDays(days: string[]): string {
  const runs: string[][] = []
  for (const day of days) {
    const run = runs.at(-1)
    if (run && addDays(run.at(-1)!, 1) === day) run.push(day)
    else runs.push([day])
  }
  const names = runs.flatMap((r) => (r.length > 2 ? [`${shortDay(r[0]!)} to ${shortDay(r.at(-1)!)}`] : r.map(shortDay)))
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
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

/** Reads a typed time such as 9, 930, 9.30, 21:15 or 9 pm. Null when it isn't one. */
export function readTime(typed: string): string | null {
  const m = typed.trim().match(/^(\d{1,2})(?:\s?[:.,h]?\s?(\d{2}))?\s?(am|pm)?$/i)
  if (!m) return null
  const half = m[3]?.toLowerCase(), h = Number(m[1])
  if (half && (h < 1 || h > 12)) return null
  const time = `${String(half ? (h % 12) + (half === 'pm' ? 12 : 0) : h).padStart(2, '0')}:${m[2] ?? '00'}`
  return isTime(time) ? time : null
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
