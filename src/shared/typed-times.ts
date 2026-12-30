/** Reads times that are typed without a colon, such as 1005 or 930, out of a sentence. */

const TO = '\\s*(?:-|–|to|until|till)\\s*'
const NUMBER = '(\\d{3,4})'
// Not a part of a day, an amount or a time that is already whole.
const START = '(?<![\\p{L}\\d]|[\\d.,:/#+-][.,:/#+-]?|[€£$¥]\\s?)'
const END = '(?![\\p{L}\\d%]|[.,:/-]\\d|\\s?[€£$¥])'

/** What these numbers count or name is not a time. */
const NAMED = /(?:^|\s)(?:gate|room|seats?|platform|track|tram|line|route|no\.?|nr\.?|number|level|part|terminal|chapter|highway|motorway|road|area|flat|apartment|code|pin|top|for|over|about|studio|club|height|version)\s$/iu
const COUNTED = /^\s?(?:people|persons?|pax|adults?|kids?|children|friends?|km|kms|m|mi|metres?|meters?|miles?|ft|feet|kg|g|l|ml|h|hrs?|hours?|min|minutes?|days?|nights?|years?|times|steps?|stairs|pieces|photos?|calories|kcal|points|euros?|eur|cents?|kr|kroner|kronor|pounds|dollars|yen)(?![\p{L}\d])/iu
const DAY = '(?:sun|mon|tue|tues|wed|wednes|thu|thur|thurs|fri|sat|satur)(?:day)?|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)|today|tonight|tomorrow'
const SOON = new RegExp(`^\\s*(?:$|[,;]|(?:to|until|till|at|in|on|near|from|with|by|day|arrives?|${DAY})(?!\\p{L})|-|–|\\d)`, 'iu')
const SMALL_WORDS = /^(?:at|to|on|in|by|of|my|me|us|we|or|go|up|it|is|as|an|do)$/i

/** "9:30" for 930, "10:05" for 1005 and "07:30" for 0730. Null when it can't be a time. */
function withColon(digits: string): string | null {
  const h = digits.slice(0, -2), m = digits.slice(-2)
  return Number(h) < 24 && Number(m) < 60 ? `${h}:${m}` : null
}
const minutes = (time: string): number => { const [h, m] = time.split(':').map(Number); return h! * 60 + m! }

/**
 * Writes the colon into times such as 1005. Prices have to be out of the sentence already. A sentence that has a time
 * with a colon keeps its other numbers, and so do years around the given one, flight numbers and amounts such as "1500 m".
 */
export function writeColons(text: string, year: number | null): string {
  const isYear = (n: string): boolean => year !== null && n.length === 4 && Math.abs(Number(n) - year) <= 1
  const flight = /\b(?:flight|fly|flying)\b/i.test(text)
  const named = (at: number): boolean => {
    const before = text.slice(0, at)
    if (NAMED.test(before)) return true
    // "BT 1005" is a flight, while "to LA 1005" is not.
    const [, place, code] = before.match(/(?:(\S+)\s)?(\S+)\s$/) ?? []
    return code !== undefined && /^(?:[a-z]{2}|[a-z]\d|\d[a-z])$/i.test(code) && !SMALL_WORDS.test(code) && !/^(?:to|in|from|at|near)$/i.test(place ?? '') && (flight || code === code.toUpperCase())
  }
  const after = (end: number): string => text.slice(end)
  const put = (from: number, to: number, words: string): string => text.slice(0, from) + words + after(to)

  // One side of a range that has its colon on the other side.
  for (const m of text.matchAll(new RegExp(`(\\d{1,2}:\\d{2}${TO})${NUMBER}${END}`, 'giu'))) {
    const end = withColon(m[2]!)
    if (end && !COUNTED.test(after(m.index + m[0].length))) return put(m.index, m.index + m[0].length, m[1]! + end)
  }
  for (const m of text.matchAll(new RegExp(`${START}${NUMBER}(${TO}\\d{1,2}:\\d{2})(?!\\d)`, 'giu'))) {
    const start = withColon(m[1]!)
    if (start && !isYear(m[1]!)) return put(m.index, m.index + m[0].length, start + m[2]!)
  }
  if (/(?<!\d)\d{1,2}(?::\d{2}|h[0-5]\d|\s?(?:am|pm))(?![\p{L}\d])/iu.test(text)) return text

  for (const m of text.matchAll(new RegExp(`${START}${NUMBER}(${TO}|\\s+)${NUMBER}${END}`, 'giu'))) {
    const [whole, a, between, b] = m
    const start = withColon(a!), end = withColon(b!), to = m.index + whole.length
    if (!start || !end || a === b || isYear(a!) || isYear(b!) || named(m.index) || COUNTED.test(after(to))) continue
    const joined = between!.trim() !== ''
    // Without a word between them the second one is only where it ends when it comes later.
    if (!joined && minutes(end) <= minutes(start)) continue
    if (joined && a!.length === 3 && b!.length === 3 && (Number(a) % 5 || Number(b) % 5)) continue
    return put(m.index, to, `${start} - ${end}`)
  }
  const found: { at: number; to: number; time: string }[] = []
  for (const m of text.matchAll(new RegExp(`${START}${NUMBER}${END}`, 'gu'))) {
    const n = m[1]!, time = withColon(n), to = m.index + n.length
    if (!time || isYear(n) || named(m.index) || COUNTED.test(after(to))) continue
    // Three digits are often just a number, so these have to look more like a time.
    const called = /(?:^|\s)(?:at|from|leaves?|arrives?)\s$/i.test(text.slice(0, m.index))
    if (n.length === 3 && !called && (Number(n) % 5 || minutes(time) < 360 || !(m.index <= 1 || SOON.test(after(to))))) continue
    // A second one is the end, as in "jun 12 1000 to jun 19 1200".
    if (found.length && !/(?:^|\s)(?:to|until|till|arrives?)\s|-|–/i.test(text.slice(found[0]!.to, m.index))) continue
    found.push({ at: m.index, to, time })
    if (found.length === 2) break
  }
  return found.reduceRight((all, f) => all.slice(0, f.at) + f.time + all.slice(f.to), text)
}
