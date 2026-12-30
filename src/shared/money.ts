import type { ItemFields } from './types'

/** Every currency that can be chosen, by its three-letter code. The app gets rates for all of them. */
export const CURRENCIES = [
  'EUR', 'USD', 'GBP', 'CHF', 'JPY', 'AED', 'ALL', 'AMD', 'ARS', 'AUD', 'AZN', 'BAM', 'BDT', 'BRL', 'CAD', 'CLP', 'CNY',
  'COP', 'CRC', 'CZK', 'DKK', 'DOP', 'EGP', 'GEL', 'HKD', 'HUF', 'IDR', 'ILS', 'INR', 'ISK', 'JOD', 'KES', 'KGS', 'KHR', 'KRW',
  'KZT', 'LAK', 'LKR', 'MAD', 'MDL', 'MKD', 'MUR', 'MXN', 'MYR', 'NAD', 'NOK', 'NPR', 'NZD', 'OMR', 'PEN', 'PHP', 'PKR', 'PLN',
  'QAR', 'RON', 'RSD', 'SAR', 'SEK', 'SGD', 'THB', 'TND', 'TRY', 'TWD', 'TZS', 'UAH', 'UYU', 'UZS', 'VND', 'XPF', 'ZAR'
]

/** How much of each currency one euro buys, and the day the central banks gave these rates. */
export interface Rates {
  day: string
  /** When the app fetched them. */
  fetched: string
  perEuro: Record<string, number>
}

/** The currency prices are shown in, with the rates to get there. */
export interface Exchange {
  currency: string
  rates: Rates | null
}
export const EUROS: Exchange = { currency: 'EUR', rates: null }

const digits = (currency: string): number => new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2
/** Rounds to what can be paid: cents for euros, whole yen for yen. */
export function roundMoney(n: number, currency: string): number {
  const step = 10 ** digits(currency)
  return Math.round((n + Number.EPSILON) * step) / step
}

/** Null when there is no rate for one of the two currencies yet. Not rounded, so sums stay exact. */
export function convert(amount: number, from: string, to: string, rates: Rates | null): number | null {
  if (from === to) return amount
  const perEuro = (code: string): number | undefined => (code === 'EUR' ? 1 : rates?.perEuro[code])
  const a = perEuro(from), b = perEuro(to)
  return a && b ? (amount / a) * b : null
}

/** The same thing with its price in the chosen currency, or as it was entered when that can't be worked out. */
export function inCurrency<T extends Pick<ItemFields, 'price' | 'currency'>>(item: T, ex: Exchange): T {
  const price = item.price === null ? null : convert(item.price, item.currency, ex.currency, ex.rates)
  return price === null ? item : { ...item, price, currency: ex.currency }
}

/** Writes a number with a decimal comma, and a space between thousands so that the two can't be mixed up. */
const withComma = (n: number, options: Intl.NumberFormatOptions): string =>
  new Intl.NumberFormat('en-GB', options).formatToParts(n).map((p) => ({ decimal: ',', group: '\u00a0' } as Record<string, string>)[p.type] ?? p.value).join('')
/** "7,9" or "12 000" */
export const plainNumber = (n: number, decimals = 0): string => withComma(n, { maximumFractionDigits: decimals })

/** "€884", "€60,63", "JP¥12 000", "US$20" */
export function money(n: number, currency: string): string {
  const whole = Number.isInteger(roundMoney(n, currency))
  return withComma(n, { style: 'currency', currency, ...(whole ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}) })
}
/** A price as it stands in a field: "19", "19,50". Empty without one. */
export const priceText = (n: number | null): string =>
  (n === null ? '' : (Number.isInteger(n) ? String(n) : n.toFixed(Math.max(2, String(n).split('.')[1]?.length ?? 0))).replace('.', ','))

const names = new Intl.DisplayNames('en', { type: 'currency' })
/** "Japanese Yen (JPY)" */
export const currencyName = (code: string): string => `${names.of(code)} (${code})`

/** Turns what was typed into a number. A comma and a point both work, for decimals and for thousands, and so does "45 euro". Null when empty, NaN when it is not a number. */
export function toNumber(typed: string): number | null {
  const s = typed.replace(/[€$£¥\s'’]|(?<!\p{L})(?:euros?|eur)(?!\p{L})/giu, '')
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(s)) return Number(s.replaceAll(',', ''))
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(s)) return Number(s.replaceAll('.', '').replace(',', '.'))
  return s === '' ? null : Number(s.replace(',', '.'))
}
