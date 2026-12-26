import { euros, stayCost } from '../../../shared/costs'
import type { ItemFields } from '../../../shared/types'

const n = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`

type Priced = Pick<ItemFields, 'kind' | 'startDate' | 'endDate' | 'price' | 'basis' | 'people' | 'deposit'>

/** The price as short sentences. A stay is worked out for the group, and anything else is per person as entered. */
export function costLines(item: Priced, tripPeople: number): { total: string; rest: string[] } | null {
  if (item.price === null) return null
  const deposit = item.deposit ? [`${euros(item.deposit)} deposit, not counted`] : []
  const s = stayCost(item, tripPeople)
  if (!s) return { total: euros(item.price) + (tripPeople > 1 ? ' per person' : ''), rest: deposit }
  const rest: string[] = []
  if (s.people > 1) rest.push(`${euros(s.perPerson)} per person`)
  if (s.perNight !== null) {
    rest.push(`${euros(s.perNight)} a night for ${n(s.nights, 'night')}`)
    if (s.people > 1) rest.push(`${euros(s.perPersonNight!)} per person a night`)
  }
  return { total: `${euros(s.total)} ${s.people === 1 ? 'for one person' : `for ${s.people} people`}`, rest: [...rest, ...deposit] }
}
