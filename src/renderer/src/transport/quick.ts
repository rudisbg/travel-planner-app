import { CURRENCIES } from '../../../shared/money'
import type { Leg } from '../../../shared/transport'

const SIGNS: Record<string, string> = { '€': 'EUR', $: 'USD', '£': 'GBP', '¥': 'JPY' }

/** Reads times and a price out of a line such as "train 10:05 to 11:20 €7". Only gives what is in it. */
export function readQuick(line: string): Partial<Pick<Leg, 'startTime' | 'endTime' | 'price' | 'currency' | 'basis'>> {
  const out: ReturnType<typeof readQuick> = {}
  // The price goes first, because one such as €10.50 also looks like a time.
  const rest = line.replace(/([€$£¥])\s*(\d+(?:[.,]\d{1,2})?)|(?<![:.,\d])(\d+(?:[.,]\d{1,2})?)\s*([€$£¥](?!\s*\d)|[a-z]{3}(?![a-z]))/gi, (whole, before?: string, a?: string, b?: string, after?: string) => {
    const sign = (before ?? after)!
    const currency = SIGNS[sign] ?? sign.toUpperCase()
    if (out.price !== undefined || !CURRENCIES.includes(currency)) return whole
    out.price = Number((a ?? b)!.replace(',', '.'))
    out.currency = currency
    return ' '
  })
  const times = [...rest.matchAll(/(?<![\d:.])([01]?\d|2[0-3])[:.]([0-5]\d)(?![\d:.])/g)].map((m) => `${m[1]!.padStart(2, '0')}:${m[2]}`)
  if (times[0]) out.startTime = times[0]
  if (times[1]) out.endTime = times[1]
  if (/\b(group|together|total|everyone)\b/i.test(line)) out.basis = 'total'
  return out
}
