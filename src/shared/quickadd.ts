import { addDays, dateStyle, dayRange, daysBetween, isDay, longDay, rangeLabel, shortDay, toDay, weekdayIndex } from './dates'
import { CURRENCIES, money } from './money'
import type { ItemFields, Kind, Trip } from './types'

export interface QuickAdd {
  kind: Kind
  title: string
  booked: boolean
  startDate: string | null
  startTime: string | null
  endDate: string | null
  endTime: string | null
  place: string
  endPlace: string
  /** For one person. */
  price: number | null
  currency: string
  /** Why it can't be added yet. Empty when it can. */
  problem: string
  /** Something worth knowing about how the sentence was read. */
  hint: string
}

type TripDates = Pick<Trip, 'startDate' | 'endDate'>

// \b only knows English letters, and places have names like "Ķemeri".
const L = '(?<![\\p{L}\\d])'
const R = '(?![\\p{L}\\d])'
const rx = (body: string, flags = 'iu'): RegExp => new RegExp(L + '(?:' + body + ')' + R, flags)

const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?'
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DATE = '(\\d{1,2})(?:st|nd|rd|th)?(?![:\\d])'
const YEAR = '(?:,?\\s+(20\\d{2})(?!:))?'
const TO = '\\s*(?:-|–|to|until|till)\\s*'
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

const KIND_WORDS: [RegExp, Kind][] = [
  [rx('flight|fly|flying'), 'flight'],
  [rx('train'), 'train'],
  [rx('bus|coach'), 'bus'],
  [rx('ferry'), 'ferry'],
  [rx('car|car rental|rental car|rental'), 'car'],
  [rx('drive|road trip'), 'drive'],
  [rx('concert|gig|festival'), 'concert'],
  [rx('breakfast|brunch|lunch|dinner|restaurant|café|cafe|drinks'), 'food'],
  [rx('hike|hiking|walk|trail|trek'), 'hike']
]
const STAY = rx('hotel|hostel|apartment|airbnb|guest\\s?house|cabin|mountain hut|campsite|camping|villa|motel|stay')
const TRAVEL: Kind[] = ['flight', 'train', 'bus', 'ferry', 'drive']

// Words that say which money it is. "Kr" is left out, because four countries use it.
const SIGNS: Record<string, string> = { '€': 'EUR', '£': 'GBP', $: 'USD', '¥': 'JPY', euro: 'EUR', euros: 'EUR', yen: 'JPY', pounds: 'GBP', dollars: 'USD' }
/** Lets a pattern match capitals too, without doing that for the whole expression. */
const either = (body: string): string => body.replace(/(?<!\\)[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)
// These are also words, as in "all 5 museums" and "try 3 wines", so they only count in capitals.
const ALSO_WORDS = ['ALL', 'TRY', 'MAD', 'COP', 'PEN', 'CAD']
const CODE = [...ALSO_WORDS, either([...CURRENCIES.filter((c) => !ALSO_WORDS.includes(c)).map((c) => c.toLowerCase()), 'euros?', 'yen', 'pounds', 'dollars'].join('|'))].join('|')

interface Token { at: number; end: number; days?: string[]; time?: string; weekday?: number }

/**
 * Reads one sentence such as "concert nov 22 20:00" into a booking for a trip.
 * What is left after the day, time and price becomes the title. Stays are not added here.
 */
export function parseQuickAdd(raw: string, trip: TripDates, currency = 'EUR'): QuickAdd | null {
  if (!raw.trim()) return null
  let text = ' ' + raw.trim().replace(/\s+/g, ' ') + ' '
  const out: QuickAdd = {
    kind: 'activity', title: '', booked: false, startDate: null, startTime: null, endDate: null, endTime: null,
    place: '', endPlace: '', price: null, currency, problem: '', hint: ''
  }
  /** Runs fn on the first match and cuts it out, unless fn returns false. */
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => boolean | void): void => {
    const m = text.match(re)
    if (m && fn(m) !== false) text = text.replace(m[0], ' ')
  }

  const kindOf = (s: string): Kind => KIND_WORDS.find(([re]) => re.test(s))?.[1] ?? 'activity'
  let daily = false
  const per = either('(?:\\s*(each|pp|a head|(?:per|a|/)\\s*(?:person|day)))?')
  const amount = '(\\d+(?:[.,]\\d{1,2})?)'
  const setPrice = (n: string, sign: string, unit?: string): void => {
    out.price = Number(n.replace(',', '.'))
    out.currency = SIGNS[sign.toLowerCase()] ?? sign.toUpperCase()
    daily = /day/i.test(unit ?? '')
  }
  take(new RegExp(`(?:([€£$¥])|${L}(${CODE}))\\s?${amount}${per}${R}`, 'u'), (m) => setPrice(m[3]!, (m[1] ?? m[2])!, m[4]))
  if (out.price === null) take(new RegExp(`${L}${amount}\\s?(?:([€£$¥])|(${CODE})${R})${per}`, 'u'), (m) => setPrice(m[1]!, (m[2] ?? m[3])!, m[4]))

  let nights = 0
  take(rx('(?:for\\s+)?(\\d{1,2})\\s*nights?'), (m) => { nights = Number(m[1]) })
  take(rx('(?:already\\s+)?booked'), () => { out.booked = true })

  const tokens = findTokens(text, trip)
  text = placeTokens(text, tokens, trip, out)
  if (nights && out.startDate && !out.endDate) out.endDate = addDays(out.startDate, nights)
  if (out.endTime && out.startTime && !out.endDate && out.startDate && out.endTime < out.startTime) out.endDate = addDays(out.startDate, 1)

  text = text.replace(/\s+/g, ' ').trim().replace(/^[\s,-]+|[\s,-]+$/g, '').replace(/\s(?:at|on|for|from|in)$/iu, '')
  out.kind = kindOf(text)
  if (daily && out.price !== null) {
    const days = rentalDays(out)
    out.hint = `${money(out.price, out.currency)} a day for ${days} ${days === 1 ? 'day' : 'days'}.`
    out.price = Math.round(out.price * days * 100) / 100
  }
  out.title = capital(text)
  readPlaces(text, out)
  // "Dinner at the hotel" and "check in at the hotel 15:00" are plans, while "hotel in Bled 3 nights" is a stay.
  if (out.kind === 'activity' && STAY.test(text) && (!out.startTime || out.endDate)) out.problem = 'Add places to sleep in the Stays tab.'
  check(out, trip)
  return out
}

/** Rental days are counted in blocks of 24 hours, and a started block counts. */
function rentalDays(item: Pick<ItemFields, 'startDate' | 'endDate' | 'startTime' | 'endTime'>): number {
  const days = item.startDate && item.endDate ? daysBetween(item.startDate, item.endDate) : 0
  return Math.max(1, days + (item.startTime && item.endTime && item.endTime > item.startTime ? 1 : 0))
}

const capital = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : '')

function readPlaces(text: string, out: QuickAdd): void {
  if (TRAVEL.includes(out.kind)) {
    const both = text.match(/\sfrom\s+(.+?)\s+to\s+(.+)$/iu)
    const to = text.match(/\sto\s+(.+?)(?:\s+from\s+(.+))?$/iu)
    if (both) { out.place = capital(both[1]!); out.endPlace = capital(both[2]!) }
    else if (to) { out.endPlace = capital(to[1]!); out.place = capital(to[2] ?? '') }
    return
  }
  const at = text.match(/\s(?:in|at|near)\s+(.+)$/iu)
  if (at) out.place = capital(at[1]!)
}

/** Finds every day and time, left to right. */
function findTokens(text: string, trip: TripDates): Token[] {
  const found: Token[] = []
  const scan = (re: RegExp, fn: (m: RegExpMatchArray) => Omit<Token, 'at' | 'end'> | null): void => {
    for (const m of text.matchAll(new RegExp(re.source, re.flags + 'g'))) {
      const at = m.index!, end = at + m[0].length
      if (found.some((f) => at < f.end && f.at < end)) continue
      const token = fn(m)
      if (token) found.push({ ...token, at, end })
    }
  }
  const day = (d: string, month: number, year?: string): string | null => resolveDay(Number(d), month, year ? Number(year) : null, trip)
  const single = (d: string | null): Omit<Token, 'at' | 'end'> | null => (d ? { days: [d] } : null)
  const pair = (a: string | null, b: string | null): Omit<Token, 'at' | 'end'> | null => (a && b ? { days: [a, b] } : null)
  const month = (name: string): number => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1

  scan(rx('(20\\d{2}-\\d{2}-\\d{2})'), (m) => (isDay(m[1]) ? { days: [m[1]] } : null))
  // "at 19.30" is a time, while "19.10" on its own is a day.
  scan(rx('at\\s+([01]?\\d|2[0-3])[.]([0-5]\\d)'), (m) => ({ time: `${m[1]!.padStart(2, '0')}:${m[2]}` }))
  scan(rx('(\\d{1,2})(?::([0-5]\\d))?\\s?(am|pm)'), (m) => {
    const h = Number(m[1])
    if (h < 1 || h > 12) return null
    return { time: `${String((h % 12) + (m[3]!.toLowerCase() === 'pm' ? 12 : 0)).padStart(2, '0')}:${m[2] ?? '00'}` }
  })
  scan(rx('([01]?\\d|2[0-3]):([0-5]\\d)'), (m) => ({ time: `${m[1]!.padStart(2, '0')}:${m[2]}` }))
  scan(rx(`${MONTH}\\s+${DATE}${TO}${DATE}${YEAR}`), (m) => pair(day(m[2]!, month(m[1]!), m[4]), day(m[3]!, month(m[1]!), m[4])))
  scan(rx(`${DATE}${TO}${DATE}\\s+${MONTH}${YEAR}`), (m) => pair(day(m[1]!, month(m[3]!), m[4]), day(m[2]!, month(m[3]!), m[4])))
  scan(rx(`${MONTH}\\s+${DATE}${YEAR}`), (m) => single(day(m[2]!, month(m[1]!), m[3])))
  scan(rx(`${DATE}\\s+(?:of\\s+)?${MONTH}${YEAR}`), (m) => single(day(m[1]!, month(m[2]!), m[3])))
  const monthFirst = dateStyle().order === 'mdy'
  scan(rx('(\\d{1,2})[./](\\d{1,2})(?:[./](20\\d{2}))?\\.?'), (m) => single(monthFirst ? day(m[2]!, Number(m[1]), m[3]) : day(m[1]!, Number(m[2]), m[3])))
  // A price is never written like this, but a range of days such as "14-06" could be.
  if (dateStyle().order === 'ymd') scan(rx('(\\d{2})-(\\d{2})'), (m) => single(day(m[2]!, Number(m[1]))))
  scan(rx('day\\s+(\\d{1,2})'), (m) => (Number(m[1]) > 0 ? { days: [addDays(trip.startDate, Number(m[1]) - 1)] } : null))
  if (!found.some((f) => f.days)) {
    const weekday = (m: RegExpMatchArray): Omit<Token, 'at' | 'end'> => ({ weekday: WEEKDAYS.indexOf(m[1]!.slice(0, 3).toLowerCase()) })
    scan(rx('(sunday|monday|tuesday|wednesday|thursday|friday|saturday)'), weekday)
    if (!found.some((f) => f.weekday !== undefined)) scan(rx('(sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)'), weekday)
  }
  if (!found.some((f) => f.time)) scan(rx('at\\s+(\\d|1\\d|2[0-3])(?=\\s|$)'), (m) => ({ time: `${m[1]!.padStart(2, '0')}:00` }))
  return found.sort((a, b) => a.at - b.at)
}

/** Without a year, takes the one that puts the day inside the trip, or else closest to it. */
function resolveDay(date: number, month: number, year: number | null, trip: TripDates): string | null {
  if (month < 1 || month > 12) return null
  if (year) return toDay(year, month, date)
  const from = Number(trip.startDate.slice(0, 4))
  const options = [from - 1, from, from + 1].map((y) => toDay(y, month, date)).filter((d) => d !== null)
  const inside = options.find((d) => d >= trip.startDate && d <= trip.endDate)
  return inside ?? options.sort((a, b) => Math.abs(daysBetween(trip.startDate, a)) - Math.abs(daysBetween(trip.startDate, b)))[0] ?? null
}

/** Fills in the days and times, and returns the sentence without them. */
function placeTokens(text: string, tokens: Token[], trip: TripDates, out: QuickAdd): string {
  const joins = (a: Token, b: Token): string | null => {
    const between = text.slice(a.end, b.at)
    return /^[\s,]*(?:-|–|to|until|till|at|on|from|and)?[\s,]*$/iu.test(between) ? between : null
  }
  const used: Token[] = []
  for (const t of tokens) {
    const last = used.at(-1)
    const range = last && /-|–|to|until|till/iu.test(joins(last, t) ?? '')
    const days = t.days ?? (t.weekday === undefined ? null : weekdayIn(trip, t.weekday, out))
    if (days) {
      if (!out.startDate) { out.startDate = days[0]!; out.endDate = days[1] ?? null }
      else if (range && !out.endDate) out.endDate = days[0]!
      else continue
    } else if (t.time) {
      if (!out.startTime) out.startTime = t.time
      else if ((range || out.endDate) && !out.endTime) out.endTime = t.time
      else continue
    } else continue
    used.push(t)
  }
  // Cut from the end so earlier positions stay right. Joining words between tokens go too.
  for (let i = used.length - 1; i >= 0; i--) {
    const t = used[i]!
    const next = used[i + 1]
    const end = next && joins(t, next) !== null ? next.at : t.end
    text = text.slice(0, t.at) + ' ' + text.slice(end)
  }
  return text.replace(/\s(?:at|on|from)\s+(?=\s|$)/giu, ' ')
}

function weekdayIn(trip: TripDates, index: number, out: QuickAdd): string[] | null {
  const from = out.startDate && out.startDate >= trip.startDate ? out.startDate : trip.startDate
  const days = dayRange(from, trip.endDate).filter((d) => weekdayIndex(d) === index)
  if (!days.length) {
    out.problem = 'That weekday is not on this trip. Add a date, such as ' + shortDay(trip.startDate) + '.'
    return null
  }
  if (days.length > 1) out.hint = `That weekday comes up ${days.length} times on this trip. This is the first one, ${longDay(days[0]!)}.`
  return [days[0]!]
}

function check(out: QuickAdd, trip: TripDates): void {
  if (out.problem) return
  const outside = [out.startDate, out.endDate].find((d) => d && (d < trip.startDate || d > trip.endDate))
  if (outside) out.problem = `${shortDay(outside)} is outside this trip, which runs from ${rangeLabel(trip.startDate, trip.endDate)}.`
  else if (!out.startDate) out.problem = `Add a day, such as ${shortDay(trip.startDate)} or friday.`
  else if (out.endDate && out.endDate < out.startDate) out.problem = 'It ends before it starts. Check the dates.'
  else if (!out.title) out.problem = 'Add what it is, such as concert.'
}
