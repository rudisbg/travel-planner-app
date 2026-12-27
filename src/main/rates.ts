import { CURRENCIES, type Rates } from '../shared/money'

// Rates that the European Central Bank and other central banks publish, collected by Frankfurter: https://frankfurter.dev
const SOURCE = `https://api.frankfurter.dev/v2/rates?base=EUR&quotes=${CURRENCIES.filter((c) => c !== 'EUR').join(',')}`
const HOUR = 3_600_000

type Fetch = (url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

/** Gets today's rates. Anything that does not look like a rate is left out. */
export async function fetchRates(fetch: Fetch, now = new Date()): Promise<Rates> {
  const response = await fetch(SOURCE, { signal: AbortSignal.timeout(15_000) })
  if (!response.ok) throw new Error(`The exchange rates answered with ${response.status}`)
  const list = await response.json()
  const perEuro: Record<string, number> = {}
  let day = ''
  for (const r of Array.isArray(list) ? list as Record<string, unknown>[] : []) {
    if (r?.base !== 'EUR' || typeof r.quote !== 'string' || !CURRENCIES.includes(r.quote)) continue
    if (typeof r.rate !== 'number' || !Number.isFinite(r.rate) || r.rate <= 0) continue
    perEuro[r.quote] = r.rate
    if (typeof r.date === 'string' && r.date > day) day = r.date
  }
  if (!day || !perEuro.USD) throw new Error('The exchange rates came back empty')
  // On a weekend the rates can already carry the date of the next working day.
  const today = now.toISOString().slice(0, 10)
  return { day: day > today ? today : day, fetched: now.toISOString(), perEuro }
}

/** Banks publish once a day, so asking twice a day keeps up with them. */
export const ratesAreOld = (rates: Rates | null, now = new Date()): boolean => !rates || now.getTime() - Date.parse(rates.fetched) > 12 * HOUR
