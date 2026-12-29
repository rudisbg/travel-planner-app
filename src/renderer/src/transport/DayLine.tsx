import { useEffect } from 'react'
import { daysBetween } from '../../../shared/dates'
import type { Bed, Ride, Wheels } from '../../../shared/line'
import { money } from '../../../shared/money'
import type { Stretch } from '../../../shared/places'
import { offerTotal, partTitle, pickedOffer, rentalSpan, timingOf, wayOf, type Part, type Transport } from '../../../shared/transport'
import { TRAVEL_KINDS, type Item, type Trip } from '../../../shared/types'
import { useTime } from '../app-context'
import { iconOfWay } from '../parts/Icon'
import { TripDays, useTripLine, type BedLook, type CarLook } from '../parts/TripLine'
import { partName } from './Transport'

/** The days of the trip with the line of places, and what brings you there at its real time. */
export function DayLine({ trip, list, plan, parts, items, open, onPart, nights }: {
  trip: Trip; list: Stretch[]; plan: Transport; parts: Part[]; items: Item[]; open: string | undefined; onPart: (part: Part) => void
  /** What the line tells about each night, instead of only the place. */
  nights?: (Bed & BedLook)[]
}) {
  const time = useTime()
  const times = (start: string | null, end: string | null): string => [start, end].flatMap((t) => (t ? [time(t)] : [])).join(' – ')

  // Every part has a square, except the ones that a car covers. One with a change on the way has a square for each train.
  const rides = parts.filter((p) => !(p.way === 'car' && p.state !== 'gap')).flatMap((part): { part: Part; item: Item | null; ride: Ride }[] => {
    const own = part.state === 'booked' || !part.leg ? part.items.filter((i) => TRAVEL_KINDS.includes(i.kind) && i.startDate) : []
    if (own.length < 2) {
      const t = timingOf(part)
      return [{ part, item: null, ride: { key: part.key, day: t.startDate, start: t.startTime, endDay: t.endDate, end: t.endTime, from: part.from, to: part.to, name: part.state === 'gap' ? 'No transport yet' : partName(part) } }]
    }
    return own.map((item, i) => ({
      part, item, ride: {
        key: `${part.key} ${item.id}`, day: item.startDate!, start: item.startTime, endDay: item.endDate ?? item.startDate!, end: item.endTime,
        from: i ? item.place : part.from, to: i < own.length - 1 ? item.endPlace : part.to, name: item.title
      }
    }))
  })

  // Rental cars, and a car that was added in the calendar and covers a part by its dates.
  const cars: { wheels: Wheels; look: CarLook }[] = plan.rentals.flatMap((rental) => {
    const covered = rentalSpan(rental, parts)
    if (!covered) return []
    const booked = items.find((i) => i.id === rental.itemId && i.booked)
    const from = booked?.startDate ?? covered.from, to = booked?.endDate ?? covered.to
    const [start, end] = booked ? [booked.startTime, booked.endTime] : [rental.startTime, rental.endTime]
    const offer = pickedOffer(rental)
    const days = daysBetween(from, to)
    const total = offer && offerTotal(offer, days)
    const long = days === 1 ? '1 day' : `${days} days`
    const name = booked?.title ?? offer?.company ?? 'Rental car'
    return [{
      wheels: { key: rental.id, from, start, to, end, sure: Boolean(booked ?? offer) },
      look: {
        look: booked ? 'booked' : 'planned', name, pressed: covered.parts.some((p) => p.key === open), open: () => onPart(covered.parts[0]!),
        title: [name, times(start, end), total != null ? `${money(total, offer!.currency)} for ${long}` : long, !booked && !offer && 'no car picked'].filter(Boolean).join(', ')
      }
    }]
  })
  for (const item of new Set(parts.filter((p) => !p.rental && p.items[0]?.kind === 'car').map((p) => p.items[0]!))) {
    const covered = parts.filter((p) => p.items[0] === item)
    cars.push({
      wheels: { key: item.id, from: item.startDate!, start: item.startTime, to: item.endDate ?? item.startDate!, end: item.endTime, sure: true },
      look: { look: item.booked ? 'booked' : 'planned', name: item.title, title: [item.title, times(item.startTime, item.endTime)].filter(Boolean).join(', '), pressed: covered.some((p) => p.key === open), open: () => onPart(covered[0]!) }
    })
  }

  // On the Map look a long trip scrolls in a low box, where the part you picked may be out of view.
  useEffect(() => { if (open) document.querySelector('.on-transport .days .ride[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' }) }, [open])

  const line = useTripLine({
    trip, width: 810, rides: rides.map((r) => r.ride), cars: cars.map((c) => c.wheels),
    beds: nights ?? list.map((s, i) => ({ key: s.from + s.name, name: s.name, from: s.from, to: list[i + 1]?.from ?? trip.endDate })),
    ride: (key) => {
      const { part, item, ride } = rides.find((r) => r.ride.key === key)!
      return {
        icon: iconOfWay(item ? wayOf(item.kind) : part.way), look: part.state === 'gap' ? 'gap' : (item ? !item.booked : part.state === 'picked') ? 'planned' : 'booked',
        label: [partTitle(part), item?.title ?? partName(part), times(ride.start, ride.end)].filter(Boolean).join(', '), pressed: part.key === open, open: () => onPart(part)
      }
    },
    bed: (key) => nights?.find((n) => n.key === key) ?? ({ look: 'booked', title: list.find((s) => s.from + s.name === key)!.name }),
    car: (key) => cars.find((c) => c.wheels.key === key)!.look
  })
  return <TripDays trip={trip} label="The trip by day" least={96}>{(_, r) => line(r)}</TripDays>
}
