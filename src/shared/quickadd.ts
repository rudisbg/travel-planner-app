import { addDays, dateNumber, dateStyle, dayRange, daysBetween, dayWithin, isDay, longDay, rangeLabel, shortDay, toDay, today, weekdayIndex } from './dates'
import { CURRENCIES, money, toNumber } from './money'
import { writeColons } from './typed-times'
import { TRAVEL_KINDS as TRAVEL, type ItemFields, type Kind, type Trip } from './types'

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

type TripDates = Pick<Trip, 'startDate' | 'endDate'> & { people?: number }

// \b only knows English letters, and places have names like "Ķemeri".
const L = '(?<![\\p{L}\\d])'
const R = '(?![\\p{L}\\d])'
const rx = (body: string, flags = 'iu'): RegExp => new RegExp(L + '(?:' + body + ')' + R, flags)

const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?'
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
// Not the end of an amount such as 12.28, and not the start of one or of a time.
const DATE = '(?<!\\d[.,:])(\\d{1,2})(?:st|nd|rd|th)?(?![:\\d]|[.,]\\d)'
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

// What usually happens in the evening, or around noon. "Dinner at 8" is not breakfast.
const EVENING = rx('dinner|supper|drinks|concert|gig|party|opera|night\\s?club|sunset')
const LATE = rx('dinner|supper|drinks|party')
const NOON = rx('lunch')

// Words that say which money it is. "Kr" is left out, because four countries use it.
const SIGNS: Record<string, string> = { '€': 'EUR', '£': 'GBP', $: 'USD', '¥': 'JPY', euro: 'EUR', euros: 'EUR', yen: 'JPY', pounds: 'GBP', dollars: 'USD' }
/** Lets a pattern match capitals too, without doing that for the whole expression. */
const either = (body: string): string => body.replace(/(?<!\\)[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)
// These are also words, as in "all 5 museums" and "try 3 wines", so they only count in capitals.
const ALSO_WORDS = ['ALL', 'TRY', 'MAD', 'COP', 'PEN', 'CAD']
const CODE = [...ALSO_WORDS, either([...CURRENCIES.filter((c) => !ALSO_WORDS.includes(c)).map((c) => c.toLowerCase()), 'euros?', 'yen', 'pounds', 'dollars'].join('|'))].join('|')

interface Token { at: number; end: number; days?: string[]; time?: string; endTime?: string; weekday?: number; /** A bare hour such as 8, which can also be 20:00. */ half?: boolean }

interface PriceAt { at: number; end: number; price: number; currency: string; daily: boolean; shared: boolean }

const AMOUNT = '(?<!\\d[.,:])(\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)(?![.,]?\\d)'
const PER = either('(?:\\s*(each|pp|a head|(?:per|a|/)\\s*(?:person|day)|(?:in )?total|all together|altogether|together|for (?:everyone|everybody|all of us|the group)))?')
// Signs that touch the amount come first, then "12.50 eur", then "eur 12.50".
const PRICES: [RegExp, sign: number, amount: number][] = [
  [new RegExp(`([€£$¥])${AMOUNT}${PER}${R}`, 'gu'), 1, 2],
  [new RegExp(`${L}${AMOUNT}([€£$¥])${PER}`, 'gu'), 2, 1],
  [new RegExp(`${L}${AMOUNT}\\s?([€£$¥]|(?:${CODE})${R})${PER}`, 'gu'), 2, 1],
  [new RegExp(`([€£$¥]|${L}(?:${CODE}))\\s?${AMOUNT}${PER}${R}`, 'gu'), 1, 2]
]
// A decimal without a sign, unless it is a distance or such.
const BARE = new RegExp(`${L}(?<!\\d[.,:]|\\bat\\s)(\\d+[.,]\\d{1,2})(?![.,:]?\\d|\\s?(?:${either('km|kms|m|mi|miles?|k|kg|h|hrs?|hours?|min|minutes?|l|am|pm')})${R}|\\s?%)`, 'gu')

/** Everything in the sentence that could be the price, the likeliest first. */
function pricesIn(text: string, currency: string): (PriceAt | null)[] {
  const signed: PriceAt[] = PRICES.flatMap(([re, sign, amount]) => [...text.matchAll(re)].map((m) => {
    const code = m[sign]!
    return { at: m.index, end: m.index + m[0].length, price: toNumber(m[amount]!)!, currency: SIGNS[code.toLowerCase()] ?? code.toUpperCase(), daily: /day/i.test(m[3] ?? ''), shared: /total|together|for/i.test(m[3] ?? '') }
  }))
  if (signed.length) return signed
  // Nobody writes the cents of a whole price, so "20.00" is a time.
  // One side of "10.00 - 13.10" isn't a price either.
  const joined = (m: RegExpMatchArray): boolean => new RegExp(`\\d${TO}$`, 'iu').test(text.slice(0, m.index)) || new RegExp(`^${TO}\\d`, 'iu').test(text.slice(m.index! + m[0].length))
  const bare = [...text.matchAll(BARE)].filter((m) => !/^([01]?\d|2[0-3])\.00$/.test(m[1]!) && !joined(m))
  return [null, ...bare.map((m) => ({ at: m.index, end: m.index + m[0].length, price: Number(m[1]!.replace(',', '.')), currency, daily: false, shared: false }))]
}

/**
 * Reads one sentence such as "concert nov 22 20:00" into a booking for a trip.
 * What is left after the day, time and price becomes the title. The place goes out of it too, because it has a field of
 * its own. Only a way keeps it, as in "Train to Koper". Stays are not added here.
 */
export function parseQuickAdd(raw: string, trip: TripDates, currency = 'EUR'): QuickAdd | null {
  if (!raw.trim()) return null
  const text = ' ' + raw.trim().replace(/\s+/g, ' ') + ' '
  // An amount such as 12.10 can also be a day. The reading that puts the plan inside the trip is the right one.
  const fits = (r: QuickAdd): number => (!r.startDate ? 0 : r.startDate >= trip.startDate && r.startDate <= trip.endDate ? 4 : 1) - (/(?:^|\s)\d+[.,]\d{1,2}(?:\s|$)/.test(r.title) ? 1 : 0)
  return pricesIn(text, currency).map((price) => readWith(text, price, trip, currency)).reduce((best, next) => (fits(next) > fits(best) ? next : best))
}

function readWith(sentence: string, price: PriceAt | null, trip: TripDates, currency: string): QuickAdd {
  let text = price ? sentence.slice(0, price.at) + ' ' + sentence.slice(price.end) : sentence
  const out: QuickAdd = {
    kind: 'activity', title: '', booked: false, startDate: null, startTime: null, endDate: null, endTime: null,
    place: '', endPlace: '', price: price?.price ?? null, currency: price?.currency ?? currency, problem: '', hint: ''
  }
  /** Runs fn on the first match and cuts it out. */
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void): void => {
    const m = text.match(re)
    if (m) { fn(m); text = text.replace(m[0], ' ') }
  }

  let nights = 0
  take(rx('(?:for\\s+)?(\\d{1,2})\\s*nights?'), (m) => { nights = Number(m[1]) })
  take(rx('(?:already\\s+)?booked'), () => { out.booked = true })
  if (!price) take(/\sfree(?:\s(?:entry|entrance|admission))?\s*$/iu, () => { out.price = 0 })

  text = writeColons(text, Number(trip.startDate.slice(0, 4)))
  const tokens = findTokens(text, trip, price !== null)
  const { rest, half } = placeTokens(text, tokens, trip, out)
  text = rest
  if (half) laterToday(text, out)
  if (nights && out.startDate && !out.endDate) out.endDate = addDays(out.startDate, nights)
  if (out.endTime && out.startTime && !out.endDate && out.startDate && out.endTime < out.startTime) out.endDate = addDays(out.startDate, 1)

  text = text.replace(/\s+/g, ' ').trim().replace(/^[\s,-]+|[\s,-]+$/g, '').replace(/(?<!\bcheck)\s(?:at|on|for|from|in)$/iu, '')
  out.kind = KIND_WORDS.find(([re]) => re.test(text))?.[1] ?? 'activity'
  if (price?.daily && out.price !== null) {
    const days = rentalDays(out)
    out.hint = `${money(out.price, out.currency)} a day for ${days} ${days === 1 ? 'day' : 'days'}.`
    out.price = Math.round(out.price * days * 100) / 100
  }
  if (price?.shared && out.price !== null && (trip.people ?? 1) > 1) {
    const each = Math.round((out.price / trip.people!) * 100) / 100
    out.hint = `${money(out.price, out.currency)} for ${trip.people} people is ${money(each, out.currency)} per person.`
    out.price = each
  }
  out.title = capital(text)
  readPlaces(text, out)
  // "Dinner at the hotel" and "check in at the hotel 15:00" are plans, while "hotel in Bled 3 nights" is a stay.
  if (out.kind === 'activity' && STAY.test(text) && (!out.startTime || out.endDate)) out.problem = 'Add places to sleep in the Stays tab.'
  check(out, trip)
  return out
}

/** Moves a bare hour to the afternoon or evening, for what never happens that early. */
function laterToday(text: string, out: QuickAdd): void {
  const hour = Number(out.startTime!.slice(0, 2))
  const later = EVENING.test(text) ? hour >= 4 && hour <= (LATE.test(text) ? 11 : 9) : NOON.test(text) && hour >= 1 && hour <= 4
  if (!later) return
  const move = (time: string): string => `${Number(time.slice(0, 2)) + 12}${time.slice(2)}`
  out.startTime = move(out.startTime!)
  if (out.endTime && out.endTime < out.startTime && Number(out.endTime.slice(0, 2)) < 12 && move(out.endTime) > out.startTime) out.endTime = move(out.endTime)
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
    else if (to) { out.endPlace = capital(to[1]!); out.place = capital(to[2] ?? startOf(text.slice(0, to.index))) }
    return
  }
  // The first one in "check in at the hotel" belongs to what it is.
  const at = text.match(/\s(?:in|at|near)\s+(?!(?:in|at|near)\s)(.+)$/iu)
  if (!at || NO_PLACE.test(at[1]!)) return
  out.place = capital(at[1]!)
  out.title = capital(text.slice(0, at.index).replace(/[\s,-]+$/, ''))
}
/** The place in "train Lisbon to Porto", which needs no "from". Words such as "ticket" and "tour" are no place, and neither is "28". */
function startOf(before: string): string {
  const place = before.trim().match(/^(?:(?:night|early|morning|evening|direct|fast|local|cheap)\s+)*(?:flight|fly|flying|train|bus|coach|ferry|boat|drive|driving|car|transfer)\s+(.+)$/iu)?.[1] ?? ''
  return /\d/.test(place) || /(?:^|\s)(?:ride|trip|tickets?|tour|back|home|transfer|journey|over|down|up|along|on|with)$/iu.test(place) ? '' : place
}
/** What can follow "in" or "at" without being a place, as in "walk in the evening". */
const NO_PLACE = /^(?:the\s+|early\s+|late\s+)*(?:morning|afternoon|evening|night|noon|midday|midnight|sunrise|sunset|dawn|dusk|rain|snow|dark|advance)$/iu

const HOUR = '([01]?\\d|2[0-3])'
const CLOCK = `(?<!\\d[.,:])${HOUR}(?:([:.])([0-5]\\d))?\\s?(am|pm)?(?![.,:]?\\d)`
// "10-13" after or before one of these is not a time, as in "for 2-4 people".
const NOT_BEFORE = /(?:for|days?|gate|room|seats?|platform|track|bus|tram|line|route|no\.?|nr\.?|number|ages?|level|part|terminal|chapter)\s$/iu
const NOT_AFTER = /^\s?(?:people|persons?|pax|adults?|kids?|children|friends?|km|kms|m|mi|miles?|kg|h|hrs?|hours?|min|minutes?|days?|nights?|times|euros?|%|[€£$¥])(?![\p{L}\d])/iu
const clock = (h: string, m = '00', half = ''): string | null => {
  if (!half) return `${h.padStart(2, '0')}:${m}`
  const n = Number(h)
  return n < 1 || n > 12 ? null : `${String((n % 12) + (half.toLowerCase() === 'pm' ? 12 : 0)).padStart(2, '0')}:${m}`
}

/** Finds every day and time, left to right. */
function findTokens(text: string, trip: TripDates, priced: boolean): Token[] {
  const found: Token[] = []
  type Read = Omit<Token, 'at' | 'end'>
  const scan = (re: RegExp, fn: (m: RegExpMatchArray) => Read | (Read & { from: number; to: number }) | null): void => {
    for (const m of text.matchAll(new RegExp(re.source, re.flags + 'g'))) {
      const at = m.index!, end = at + m[0].length
      const token = fn(m)
      if (!token) continue
      const whole = 'from' in token ? { at: token.from, end: token.to } : { at, end }
      if (!found.some((f) => whole.at < f.end && f.at < whole.end)) found.push({ days: token.days, time: token.time, endTime: token.endTime, weekday: token.weekday, half: token.half, ...whole })
    }
  }
  const day = (d: string, month: number, year?: string): string | null => resolveDay(Number(d), month, year ? Number(year.length === 2 ? '20' + year : year) : null, trip)
  const single = (d: string | null): Read | null => (d ? { days: [d] } : null)
  const pair = (a: string | null, b: string | null): Read | null => (a && b ? { days: [a, b] } : null)
  const month = (name: string): number => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1
  const inside = (d: string | null | undefined): boolean => Boolean(d && d >= trip.startDate && d <= trip.endDate)
  const early = (hour: string): boolean => !hour.startsWith('0') && Number(hour) < 12
  const monthFirst = dateStyle().order === 'mdy'
  const dotted = (a: string, b: string, year?: string): string | null => (monthFirst ? day(b, Number(a), year) : day(a, Number(b), year))

  scan(rx('(20\\d{2}-\\d{2}-\\d{2})'), (m) => (isDay(m[1]) ? { days: [m[1]] } : null))
  // "28 nov 10-13" and "at 8 jun 14" both have a number on each side of the month. The day inside the trip wins, or else the first.
  scan(rx(`(?:${DATE}${TO})?${DATE}\\s+(?:of\\s+)?${MONTH}(?=(\\s+)${DATE}(?:${TO}${DATE})?)`), (m) => {
    const first = [m[1], m[2]].flatMap((d) => (d ? [day(d, month(m[3]!))] : []))
    const second = day(m[5]!, month(m[3]!))
    if (first.every((d) => !inside(d)) && inside(second)) {
      const from = m.index! + m[0].lastIndexOf(m[3]!)
      const to = m.index! + m[0].length + m[4]!.length
      const last = m[6] ? day(m[6], month(m[3]!)) : null
      const rest = text.slice(to).match(new RegExp(`^${m[5]}(?:st|nd|rd|th)?${last ? `${TO}${m[6]}(?:st|nd|rd|th)?` : ''}`, 'iu'))
      return { days: last ? [second!, last] : [second!], from, to: to + (rest?.[0].length ?? 0) }
    }
    return first.length > 1 ? pair(first[0]!, first[1]!) : single(first[0] ?? null)
  })
  // "at 19.30" is a time, while "19.10" on its own is a day.
  scan(rx(`at\\s+${HOUR}[.]([0-5]\\d)(?!${TO}\\d)`), (m) => ({ time: clock(m[1]!, m[2])!, half: early(m[1]!) }))
  scan(rx(`(?:at\\s+)?${HOUR}h([0-5]\\d)`), (m) => ({ time: clock(m[1]!, m[2])! }))
  scan(rx(`${MONTH}\\s+${DATE}${TO}${DATE}${YEAR}`), (m) => pair(day(m[2]!, month(m[1]!), m[4]), day(m[3]!, month(m[1]!), m[4])))
  scan(rx(`${DATE}${TO}${DATE}\\s+${MONTH}${YEAR}`), (m) => pair(day(m[1]!, month(m[3]!), m[4]), day(m[2]!, month(m[3]!), m[4])))
  scan(rx(`${MONTH}\\s+${DATE}${YEAR}`), (m) => single(day(m[2]!, month(m[1]!), m[3])))
  scan(rx(`${DATE}\\s+(?:of\\s+)?${MONTH}${YEAR}`), (m) => single(day(m[1]!, month(m[2]!), m[3])))

  // From one time to another, such as 10:00-13:10, 10.00 - 13.10, "from 10 to 13" or 10-13.
  scan(rx(`(?:(from|between|at)\\s+)?${CLOCK}(?:\\s*(?:-|–|to|until|till)\\s*|\\s+and\\s+)${CLOCK}`), (m) => {
    const [whole, word, h1, mark1, m1, half1, h2, mark2, m2, half2] = m
    const and = /\d\s+and\s/iu.test(whole)
    if (and && !/between/i.test(word ?? '')) return null
    const start = clock(h1!, m1, half1 || (half2 && !mark1 && Number(h1) <= Number(h2) ? half2 : '')), end = clock(h2!, m2, half2)
    if (!start || !end || start === end) return null
    const read = { time: start, endTime: end, half: !half1 && !half2 && /^\d/.test(h1!) && !h1!.startsWith('0') }
    if (mark1 === ':' && mark2 === ':') return read
    // A number with a point can still be a day of the trip, as in 12.06 - 15.06 or 10:00 - 15.06 12:00.
    const dayAt = (mark: string | undefined, h: string, min?: string): string | null => (mark === '.' && min ? dotted(h, min) : null)
    const a = dayAt(mark1, h1!, m1), b = dayAt(mark2, h2!, m2)
    if (inside(a) || inside(b)) return null
    if (mark1 === ':' || mark2 === ':' || half1 || half2) return read
    const others = text.slice(0, m.index!) + ' '.repeat(whole.length) + text.slice(m.index! + whole.length)
    const other = found.some((f) => f.days) || /(?:sun|mon|tues?|wed|thu|fri|sat)/iu.test(others) || rx('day\\s+\\d').test(others) || [...others.matchAll(/(?<![\d.])(\d{1,2})[./](\d{1,2})(?!\d)/g)].some((d) => inside(dotted(d[1]!, d[2]!)))
    if (mark1 || mark2) return other || (!a && !b) ? read : null
    if (!word && (!other || NOT_BEFORE.test(text.slice(0, m.index!)) || NOT_AFTER.test(text.slice(m.index! + whole.length)))) return null
    return NOT_AFTER.test(text.slice(m.index! + whole.length)) ? null : read
  })
  scan(rx('(\\d{1,2})(?::([0-5]\\d))?\\s?(am|pm)'), (m) => { const time = clock(m[1]!, m[2], m[3]); return time ? { time } : null })
  scan(rx(`${HOUR}:([0-5]\\d)`), (m) => ({ time: clock(m[1]!, m[2])!, half: early(m[1]!) }))
  scan(rx('(\\d{1,2})([./])(\\d{1,2})(?:\\2(20\\d{2}|\\d{2}))?\\.?'), (m) => single(dotted(m[1]!, m[3]!, m[4])))
  // A price is never written like this, but a range of days such as "14-06" could be.
  if (dateStyle().order === 'ymd') scan(rx('(\\d{2})-(\\d{2})'), (m) => single(day(m[2]!, Number(m[1]))))
  scan(rx('day\\s+(\\d{1,2})'), (m) => (Number(m[1]) > 0 ? { days: [addDays(trip.startDate, Number(m[1]) - 1)] } : null))
  if (!found.some((f) => f.days)) {
    scan(rx('(today|tonight|tomorrow)'), (m) => ({ days: [addDays(today(), /tomorrow/i.test(m[1]!) ? 1 : 0)] }))
    // "The 12th" is a day when the trip has one, and otherwise it could be the 5th avenue.
    scan(rx('(?:on\\s+(?:the\\s+)?|the\\s+)(\\d{1,2})(?:st|nd|rd|th)'), (m) => single(dayRange(trip.startDate, trip.endDate).find((d) => dateNumber(d) === Number(m[1])) ?? null))
  }
  if (!found.some((f) => f.days)) {
    const weekday = (m: RegExpMatchArray): Read => ({ weekday: WEEKDAYS.indexOf(m[1]!.slice(0, 3).toLowerCase()) })
    scan(rx('(sunday|monday|tuesday|wednesday|thursday|friday|saturday)'), weekday)
    if (!found.some((f) => f.weekday !== undefined)) scan(rx('(sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)'), weekday)
  }
  if (!found.some((f) => f.time)) scan(rx('at\\s+(\\d|1\\d|2[0-3])(?=\\s|$)'), (m) => ({ time: clock(m[1]!)!, half: early(m[1]!) }))
  // With the day and the price known, what is left with a point in it is the time. "20.00" always is.
  if (!found.some((f) => f.time)) scan(rx(`${HOUR}[.]${priced ? '([0-5]\\d)' : '(00)'}`), (m) => ({ time: clock(m[1]!, m[2])! }))
  return found.sort((a, b) => a.at - b.at)
}

/** Without a year, takes the one that puts the day inside the trip, or else closest to it. */
function resolveDay(date: number, month: number, year: number | null, trip: TripDates): string | null {
  if (month < 1 || month > 12) return null
  if (year) return toDay(year, month, date)
  return dayWithin(month, date, trip.startDate, trip.endDate)
}

/** Fills in the days and times, and returns the sentence without them. */
function placeTokens(text: string, tokens: Token[], trip: TripDates, out: QuickAdd): { rest: string; half: boolean } {
  const joins = (a: Token, b: Token): string | null => {
    const between = text.slice(a.end, b.at)
    return /^[\s,]*(?:-|–|to|until|till|at|on|from|and)?[\s,]*$/iu.test(between) ? between : null
  }
  // In "visit the 9/11 memorial 3 may" only one of the two is a day of the trip.
  const inside = (t: Token): boolean => t.days!.some((d) => d >= trip.startDate && d <= trip.endDate)
  const ranged = (t: Token): boolean => tokens.some((o) => o.days && o !== t && /-|–|to|until|till/iu.test((o.at < t.at ? joins(o, t) : joins(t, o)) ?? ''))
  const meant = tokens.some((t) => t.days && inside(t)) ? tokens.filter((t) => !t.days || inside(t) || ranged(t)) : tokens
  const used: Token[] = []
  let half = false
  for (const t of meant) {
    const last = used.at(-1)
    const range = last && /-|–|to|until|till/iu.test(joins(last, t) ?? '')
    const days = t.days ?? (t.weekday === undefined ? null : weekdayIn(trip, t.weekday, out))
    if (days) {
      if (!out.startDate) { out.startDate = days[0]!; out.endDate = days[1] ?? null }
      else if (range && !out.endDate) out.endDate = days[0]!
      else continue
    } else if (t.time) {
      if (!out.startTime) { out.startTime = t.time; out.endTime = t.endTime ?? null; half = t.half ?? false }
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
  return { rest: text.replace(/\s(?:at|on|from)\s+(?=\s|$)/giu, ' '), half }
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
