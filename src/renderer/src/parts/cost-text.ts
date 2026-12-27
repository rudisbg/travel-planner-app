import { stayCost } from '../../../shared/costs'
import { fullDay } from '../../../shared/dates'
import { inCurrency, money, roundMoney, type Exchange } from '../../../shared/money'
import type { ItemFields } from '../../../shared/types'

const n = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`

type Priced = Pick<ItemFields, 'kind' | 'startDate' | 'endDate' | 'price' | 'currency' | 'basis' | 'people' | 'deposit'>

/** The price as short sentences. A stay is worked out for the group, and anything else is per person as entered. */
export function costLines(item: Priced, tripPeople: number, ex: Exchange): { total: string; rest: string[] } | null {
  if (item.price === null) return null
  const shown = inCurrency(item, ex)
  const say = (amount: number): string => money(roundMoney(amount, shown.currency), shown.currency)
  const deposit = item.deposit ? [`${say(inCurrency({ price: item.deposit, currency: item.currency }, ex).price!)} deposit, not counted`] : []
  // The price that was paid stays in sight next to the converted one.
  const entered = item.currency === ex.currency ? []
    : [shown.currency === item.currency ? `no rate to ${ex.currency} yet` : `entered as ${money(item.price, item.currency)}, rate of ${fullDay(ex.rates!.day)}`]
  const s = stayCost(item, tripPeople, ex)
  if (!s) return { total: say(shown.price!) + (tripPeople > 1 ? ' per person' : ''), rest: [...entered, ...deposit] }
  const rest: string[] = []
  if (s.people > 1) rest.push(`${say(s.perPerson)} per person`)
  if (s.perNight !== null) {
    rest.push(`${say(s.perNight)} a night for ${n(s.nights, 'night')}`)
    if (s.people > 1) rest.push(`${say(s.perPersonNight!)} per person a night`)
  }
  return { total: `${say(s.total)} ${s.people === 1 ? 'for one person' : `for ${s.people} people`}`, rest: [...rest, ...entered, ...deposit] }
}
