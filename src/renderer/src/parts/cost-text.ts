import { euros, split } from '../../../shared/costs'
import type { ItemFields } from '../../../shared/types'

const n = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`

/** The price worked out for the group, as short sentences. */
export function costLines(item: ItemFields, tripPeople: number): { total: string; rest: string[] } | null {
  const s = split(item, tripPeople)
  if (!s) return null
  const people = s.people === 1 ? 'for one person' : `for ${s.people} people`
  const rest: string[] = []
  if (s.people > 1) rest.push(`${euros(s.perPerson)} per person`)
  if (s.nights && s.perNight !== null) {
    rest.push(`${euros(s.perNight)} a night for ${n(s.nights, 'night')}`)
    if (s.people > 1) rest.push(`${euros(s.perPersonNight!)} per person a night`)
  }
  if (s.days && item.kind === 'car') rest.push(item.count > 1 ? `${n(item.count, 'car')} for ${n(s.days, 'day')}` : n(s.days, 'day'))
  if (item.deposit) rest.push(`${euros(item.deposit)} deposit, not counted`)
  return { total: `${euros(s.total)} ${people}`, rest }
}
