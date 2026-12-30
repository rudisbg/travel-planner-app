import { CURRENCIES, toNumber } from '../../../shared/money'
import type { Leg } from '../../../shared/transport'
import { writeColons } from '../../../shared/typed-times'

const SIGNS: Record<string, string> = { '€': 'EUR', $: 'USD', '£': 'GBP', '¥': 'JPY', euro: 'EUR', euros: 'EUR' }

/** Words that say how it goes or what the numbers are, and not who takes you. */
const NOT_COMPANY = /^(?:rental|car|own|train|bus|coach|flight|fly|boat|ferry|moto(?:rbike)?|bike|walk|hitchhike|other|from|to|until|till|at|by|with|each|pp|total|together|group|everyone|booked|leaves?|arrives?|euros?)$/i

/** Reads times, a price and the company out of a line such as "train 10:05 to 11:20 €7". Only gives what is in it. */
export function readQuick(line: string): Partial<Pick<Leg, 'startTime' | 'endTime' | 'price' | 'currency' | 'basis' | 'company'>> {
  const out: ReturnType<typeof readQuick> = {}
  // The price goes first, because one such as €10.50 also looks like a time.
  let rest = line.replace(/([€$£¥])\s*(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)|(?<![:.,\d])(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*([€$£¥](?!\s*\d)|euros?(?![a-z])|[a-z]{3}(?![a-z]))/gi, (whole, before?: string, a?: string, b?: string, after?: string) => {
    const sign = (before ?? after)!
    const currency = SIGNS[sign.toLowerCase()] ?? sign.toUpperCase()
    if (out.price !== undefined || !CURRENCIES.includes(currency)) return whole
    out.price = toNumber((a ?? b)!)!
    out.currency = currency
    return ' '
  })
  rest = writeColons(rest, null)
  const hours = rest.match(/(?<![\d:.])([01]?\d|2[0-3])(?:[:.]([0-5]\d))?\s*(?:-|–|to|until|till)\s*([01]?\d|2[0-3])(?:[:.]([0-5]\d))?(?![\d:.])/i)
  const times = hours ? [`${hours[1]!.padStart(2, '0')}:${hours[2] ?? '00'}`, `${hours[3]!.padStart(2, '0')}:${hours[4] ?? '00'}`] : [...rest.matchAll(/(?<![\d:.])([01]?\d|2[0-3])[:.]([0-5]\d)(?![\d:.])/g)].map((m) => `${m[1]!.padStart(2, '0')}:${m[2]}`)
  // What is left with cents behind a comma, or that can't be a time, is a price without a sign.
  const bare = (hours ? rest.replace(hours[0], ' ') : rest).match(/(?<![\d:.,])(?:\d+,\d{1,2}|(?:2[4-9]|[3-9]\d|\d{3,})\.\d{1,2}|\d+\.[6-9]\d)(?![\d:.,])/)
  if (out.price === undefined && bare) { out.price = toNumber(bare[0])!; rest = rest.replace(bare[0], ' ') }
  if (times[0]) out.startTime = times[0]
  if (times[1]) out.endTime = times[1]
  const company = (hours ? rest.replace(hours[0], ' ') : rest)
    .replace(/(?<![\d:.])(?:[01]?\d|2[0-3])[:.][0-5]\d(?![\d:.])/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/(?:^|\s)(?:per person|for (?:the group|everyone|all of us)|in total)(?=\s|$)/gi, ' ').split(/[\s,]+/)
    .filter((word) => /^[\p{L}\d]/u.test(word) && !/^\d*[:.,]\d*$/.test(word) && !NOT_COMPANY.test(word)).join(' ')
  if (/\p{L}{2}/u.test(company)) out.company = company
  if (/\b(group|together|total|everyone)\b/i.test(line)) out.basis = 'total'
  return out
}
