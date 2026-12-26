import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { daysBetween } from '../shared/dates'

/** Items as version 1 saved them. */
interface OldItem {
  id: string; tripId: string; kind: string; booked: number; info: string; place: string
  startDate: string | null; startTime: string | null; endDate: string | null; endTime: string | null
  price: number | null; basis: string; people: number | null; count: number; deletedAt: string | null; tripPeople: number
}

/**
 * Version 2 gives stays their own plans to compare in, and prices everything
 * else per person.
 */
export function staysAndPricesPerPerson(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE plans (id TEXT PRIMARY KEY, tripId TEXT NOT NULL REFERENCES trips(id), createdAt TEXT NOT NULL, deletedAt TEXT) STRICT;
    CREATE TABLE stops (
      id TEXT PRIMARY KEY, planId TEXT NOT NULL REFERENCES plans(id), place TEXT NOT NULL, startDate TEXT NOT NULL, endDate TEXT NOT NULL,
      lodging TEXT NOT NULL, pickedId TEXT, batchId TEXT, createdAt TEXT NOT NULL, deletedAt TEXT
    ) STRICT;
    ALTER TABLE items ADD COLUMN stopId TEXT;
    ALTER TABLE items ADD COLUMN rating TEXT NOT NULL DEFAULT '';
    ALTER TABLE items ADD COLUMN payment TEXT NOT NULL DEFAULT '';
  `)
  const now = new Date().toISOString()
  const planOf = new Map<string, string>()
  for (const { id } of db.prepare('SELECT id FROM trips').all() as { id: string }[]) {
    planOf.set(id, randomUUID())
    db.prepare('INSERT INTO plans (id, tripId, createdAt) VALUES (?, ?, ?)').run(planOf.get(id)!, id, now)
  }

  const items = db.prepare('SELECT items.*, trips.people AS tripPeople FROM items JOIN trips ON trips.id = items.tripId ORDER BY items.createdAt').all() as unknown as OldItem[]
  const stops: { id: string; tripId: string; place: string; startDate: string; endDate: string }[] = []
  for (const item of items) {
    const price = item.kind === 'stay' ? stayPrice(item) : { price: pricePerPerson(item), basis: 'person', people: null }
    const info = item.count > 1 ? [item.info, `${item.count} cars`].filter(Boolean).join('\n') : item.info
    db.prepare('UPDATE items SET price = ?, basis = ?, people = ?, info = ? WHERE id = ?').run(price.price, price.basis, price.people, info, item.id)

    const { startDate, endDate, place } = item
    if (item.kind !== 'stay' || item.booked || item.deletedAt || !startDate || !endDate) continue
    const fits = (a: string, b: string): boolean => !a.trim() || !b.trim() || a.trim().toLowerCase() === b.trim().toLowerCase()
    let stop = stops.find((s) => s.tripId === item.tripId && s.startDate === startDate && s.endDate === endDate && fits(s.place, place))
    if (!stop) {
      stop = { id: randomUUID(), tripId: item.tripId, place, startDate, endDate }
      stops.push(stop)
      db.prepare(`INSERT INTO stops (id, planId, place, startDate, endDate, lodging, createdAt) VALUES (?, ?, ?, ?, ?, 'room', ?)`)
        .run(stop.id, planOf.get(item.tripId)!, place, startDate, endDate, now)
    }
    if (!stop.place.trim() && place.trim()) {
      stop.place = place
      db.prepare('UPDATE stops SET place = ? WHERE id = ?').run(place, stop.id)
    }
    db.prepare('UPDATE items SET stopId = ? WHERE id = ?').run(stop.id, item.id)
  }
  db.exec('ALTER TABLE items DROP COLUMN count')
}

function days(item: OldItem): number {
  const whole = item.startDate && item.endDate ? Math.max(0, daysBetween(item.startDate, item.endDate)) : 0
  return Math.max(1, whole + (item.startTime && item.endTime && item.endTime > item.startTime ? 1 : 0))
}

const cents = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100

/**
 * A plain price was meant per person, so it stays as it is. It is only divided
 * where version 1 was told that people share it, and for a car, which was
 * rented for the group.
 */
function pricePerPerson(item: OldItem): number | null {
  if (item.price === null || item.basis === 'person') return item.price
  const people = item.people ?? item.tripPeople
  if (item.basis === 'day' || item.basis === 'night') {
    const nights = item.startDate && item.endDate ? Math.max(1, daysBetween(item.startDate, item.endDate)) : 1
    return cents((item.price * (item.basis === 'day' ? days(item) : nights) * (item.kind === 'car' ? item.count : 1)) / people)
  }
  return item.kind === 'car' || item.people !== null ? cents(item.price / people) : item.price
}

function stayPrice(item: OldItem): { price: number | null; basis: string; people: number | null } {
  const { price, basis, people } = item
  return basis === 'day' && price !== null ? { price: cents(price * days(item)), basis: 'total', people } : { price, basis, people }
}
