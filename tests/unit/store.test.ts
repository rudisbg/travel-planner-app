import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AiFolder } from '../../src/main/aifolder'
import { backUp, restoreBackup } from '../../src/main/backup'
import { MIGRATIONS, Store } from '../../src/main/store'
import { toCalendarFile } from '../../src/shared/ics'
import { blankMemory, NO_MEMORIES } from '../../src/shared/memories'
import { addDays } from '../../src/shared/dates'
import { NO_TRANSPORT, type Leg } from '../../src/shared/transport'
import { coverage, optionsOf } from '../../src/shared/stays'
import type { ItemFields, TripFields } from '../../src/shared/types'

const TRIP: TripFields = {
  name: 'Sample trip', startDate: '2027-06-12', endDate: '2027-06-19', destinations: 'Lakes', people: 4, timeZone: 'Europe/Vienna', notes: ''
}
// These write to the disk, which is slow on some build computers.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let root: string
let store: Store

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'planner-'))
  store = new Store(join(root, 'data'))
})
afterEach(() => {
  store.close()
  rmSync(root, { recursive: true, force: true })
})

describe('store', () => {
  it('starts an empty plan with every night free, next to a booked stay', () => {
    const trip = store.addTrip(TRIP)
    const stay = store.addItem(trip.id, { kind: 'stay', title: 'Hotel', booked: true, startDate: '2027-06-12', endDate: '2027-06-19' })
    const empty = store.addPlan(trip.id)
    const [first, second] = store.plans()
    expect(coverage(trip, first!, store.items()).gaps).toEqual([])
    expect(second).toMatchObject({ id: empty, fresh: true, stops: [] })
    expect(coverage(trip, second!, store.items()).gaps).toHaveLength(7)
    store.setPlanFresh(empty, false)
    expect(coverage(trip, store.plans()[1]!, store.items()).gaps).toEqual([])
    expect(store.items().find((i) => i.id === stay.id)!.booked).toBe(true)
  })

  it('keeps places on the map, ties them to the calendar and brings them back', () => {
    const trip = store.addTrip(TRIP)
    const trail = { lines: [[[14, 46], [14.1, 46.1]]] as [number, number][][], meters: 4200, climb: 300 }
    const spot = store.addSpot(trip.id, { name: ' Ridge ', type: 'nature', kind: 'Hike', lat: 46, lon: 14, note: '', link: '' }, trail)
    expect(store.spots()).toMatchObject([{ name: 'Ridge', trail, itemId: null, source: 'you' }])
    const hike = store.addItem(trip.id, { kind: 'hike', title: 'Ridge' })
    store.linkSpot(spot.id, hike.id)
    store.setTrail(spot.id, null)
    expect(store.spots()).toMatchObject([{ trail: null, itemId: hike.id }])
    store.removeSpot(spot.id)
    expect(store.spots()).toEqual([])
    store.restore('spot', spot.id)
    expect(store.spots()).toHaveLength(1)
    expect(() => store.changeSpot(spot.id, { lat: 120 })).toThrow()
    store.setPlace(trip.id, 'Bled', { lat: 46.3, lon: 14.1 })
    store.setPlace(trip.id, 'bled', { lat: 46.4, lon: 14.1 })
    expect(store.places()).toMatchObject([{ tripId: trip.id, lat: 46.4 }])
  })

  it('keeps trips and items after closing', () => {
    const trip = store.addTrip(TRIP)
    store.addItem(trip.id, { title: 'Castle', booked: true, startDate: '2027-06-13', price: 12.5, basis: 'person' })
    store.close()
    store = new Store(join(root, 'data'))
    expect(store.trips()).toEqual([trip])
    expect(store.items()).toMatchObject([{ title: 'Castle', booked: true, price: 12.5, basis: 'person', people: null, source: 'you' }])
  })

  it('refuses what makes no sense, in plain words', () => {
    const trip = store.addTrip(TRIP)
    expect(() => store.addTrip({ ...TRIP, endDate: '2027-06-01' })).toThrow('ends before it starts')
    expect(() => store.addItem(trip.id, { title: ' ' })).toThrow('must not be empty')
    expect(() => store.addItem(trip.id, { kind: 'stay', title: 'Hut', startDate: '2027-06-12' })).toThrow('needs the day you leave')
    expect(() => store.addItem(trip.id, { title: 'X', link: 'javascript:alert(1)' })).toThrow('web address')
    expect(store.items()).toEqual([])
  })

  it('brings back something that was removed', () => {
    const trip = store.addTrip(TRIP)
    const item = store.addItem(trip.id, { title: 'Castle' })
    store.removeItem(item.id)
    expect(store.items()).toEqual([])
    store.restore('item', item.id)
    expect(store.items()).toHaveLength(1)
  })

  it('moves everything in a trip along with its days, and back', () => {
    const trip = store.addTrip(TRIP)
    store.addItem(trip.id, { title: 'Boat tour', startDate: '2027-06-13', endDate: '2027-06-14' })
    store.addItem(trip.id, { title: 'Swim' })
    const gone = store.addItem(trip.id, { title: 'Museum', startDate: '2027-06-15' })
    store.removeItem(gone.id)
    store.addItem(trip.id, { kind: 'stay', title: 'Cabin', startDate: '2027-06-12', endDate: '2027-06-15' })
    const leg = { id: 'a', from: 'Lakes', to: '', day: '2027-06-19', way: 'bus', name: '', needs: true, startTime: null, endTime: null, later: 0, price: null, currency: 'EUR', basis: 'person', company: '', link: '', note: '', rentalId: null, itemId: null } as Leg
    store.saveTransport(trip.id, { legs: [leg], rentals: [], tickets: [{ city: 'Lakes', currency: 'EUR', single: 2, passes: [], on: { '2027-06-13': { pass: 'tap', start: '2027-06-13' } }, bought: false, note: '' }] })
    const days = () => ({
      trip: store.trips()[0]!.startDate, items: Object.fromEntries(store.items().map((i) => [i.title, [i.startDate, i.endDate]])),
      stop: store.plans()[0]!.stops.map((s) => [s.startDate, s.endDate]), leg: store.transport(trip.id).legs[0]!.day, tickets: store.transport(trip.id).tickets[0]!.on
    })
    const before = days()
    store.moveTrip(trip.id, { startDate: '2027-06-26', endDate: '2027-07-03' }, 14)
    expect(days()).toEqual({
      trip: '2027-06-26', items: { 'Boat tour': ['2027-06-27', '2027-06-28'], Swim: [null, null], Cabin: ['2027-06-26', '2027-06-29'] },
      stop: [['2027-06-26', '2027-06-29']], leg: '2027-07-03', tickets: { '2027-06-27': { pass: 'tap', start: '2027-06-27' } }
    })
    store.restore('item', gone.id)
    expect(store.items().find((i) => i.id === gone.id)!.startDate).toBe('2027-06-29')
    store.removeItem(gone.id)
    store.moveTrip(trip.id, { startDate: TRIP.startDate, endDate: TRIP.endDate }, -14)
    expect(days()).toEqual(before)
    expect(() => store.moveTrip(trip.id, { startDate: '2027-07-01' }, 19)).toThrow('ends before it starts')
    expect(days()).toEqual(before)
  })

  it('puts a detached ticket back, and clears its file at the next start when nobody did', () => {
    const trip = store.addTrip(TRIP)
    const item = store.addItem(trip.id, { title: 'Ferry' })
    const file = join(root, 'pass.pdf')
    writeFileSync(file, 'one')
    store.addTicket(item.id, file, 'one.pdf')
    store.addTicket(item.id, file, 'two.pdf')
    const [one] = store.items()[0]!.tickets
    store.removeTicket(one!.id)
    expect(store.items()[0]!.tickets.map((t) => t.name)).toEqual(['two.pdf'])
    store.restoreTicket(one!.id)
    expect(store.items()[0]!.tickets.map((t) => t.name)).toEqual(['one.pdf', 'two.pdf'])
    expect(existsSync(store.ticketFile(one!.id))).toBe(true)
    store.removeTicket(one!.id)
    store.sweepFiles()
    expect(readdirSync(join(store.folder, 'tickets'))).toHaveLength(1)
  })

  it('keeps an own trip photo until the next start after another one was chosen', () => {
    const trip = store.addTrip(TRIP)
    const covers = join(store.folder, 'covers')
    for (const name of ['a.jpg', 'b.jpg']) writeFileSync(join(covers, name), 'photo')
    store.setCover(trip.id, 'file:a.jpg')
    store.setCover(trip.id, 'file:b.jpg')
    expect(readdirSync(covers)).toEqual(['a.jpg', 'b.jpg'])
    store.sweepFiles()
    expect(readdirSync(covers)).toEqual(['b.jpg'])
  })

  it('keeps ticket files with their item', () => {
    const item = store.addItem(store.addTrip(TRIP).id, { title: 'Flight' })
    const pdf = join(root, 'my ticket.PDF')
    writeFileSync(pdf, 'ticket')
    store.addTicket(item.id, pdf, 'my ticket.PDF')
    const ticket = store.items()[0]!.tickets[0]!
    expect(ticket.name).toBe('my ticket.PDF')
    expect(readFileSync(store.ticketFile(ticket.id), 'utf8')).toBe('ticket')
    store.removeTicket(ticket.id)
    store.sweepFiles()
    expect(readdirSync(join(store.folder, 'tickets'))).toEqual([])
  })
})

describe('comparing stays', () => {
  const HUT: Partial<ItemFields> = { kind: 'stay', title: 'Hut', place: 'Bled', startDate: '2027-06-12', endDate: '2027-06-15', price: 300 }
  let tripId: string
  beforeEach(() => { tripId = store.addTrip(TRIP).id })
  const plans = () => store.plans()

  it('puts a stay that is not booked with others for the same place and days, and picks none', () => {
    store.addItem(tripId, HUT)
    store.addItem(tripId, { ...HUT, title: 'Loft', place: 'bled ' })
    store.addItem(tripId, { ...HUT, title: 'Flat', place: 'Piran' })
    expect(plans()).toHaveLength(1)
    expect(plans()[0]!.stops.map((s) => [s.place, optionsOf(s, store.items()).length, s.pickedId])).toEqual([['Bled', 2, null], ['Piran', 1, null]])
  })
  it('picks and unpicks', () => {
    const hut = store.addItem(tripId, HUT)
    store.pickStay(hut.stopId!, hut.id)
    expect(plans()[0]!.stops[0]!.pickedId).toBe(hut.id)
    store.pickStay(hut.stopId!, null)
    expect(plans()[0]!.stops[0]!.pickedId).toBeNull()
    store.pickStay(hut.stopId!, hut.id)
    store.removeItem(hut.id)
    expect(plans()[0]!.stops[0]!.pickedId).toBeNull()
  })
  it('moves the options with their stop, but not a booked stay', () => {
    const stopId = store.addStop(plans()[0]!.id, { place: '', startDate: '2027-06-12', endDate: '2027-06-14', lodging: 'room' })
    store.addOption(stopId, { title: 'Loft' })
    const flat = store.addOption(stopId, { title: 'Flat' })
    store.changeItem(flat.id, { booked: true })
    store.changeStops([{ id: stopId, set: { place: 'Bled', endDate: '2027-06-16' } }])
    expect(store.items().map((i) => [i.title, i.place, i.endDate])).toEqual([['Loft', 'Bled', '2027-06-16'], ['Flat', '', '2027-06-14']])
    // Cancelling finds it a stop for its own days.
    store.changeItem(flat.id, { booked: false })
    expect(plans()[0]!.stops.map((s) => s.endDate).sort()).toEqual(['2027-06-14', '2027-06-16'])
  })
  it('copies a plan with its options and picks, without booked stays', () => {
    const hut = store.addItem(tripId, HUT)
    store.pickStay(hut.stopId!, hut.id)
    store.addItem(tripId, { ...HUT, title: 'Flat', place: 'Piran', startDate: '2027-06-15', endDate: '2027-06-19', booked: true })
    const copy = store.addPlan(tripId, plans()[0]!.id)
    const [stop, ...more] = plans().find((p) => p.id === copy)!.stops
    expect(more).toEqual([])
    const [option] = optionsOf(stop!, store.items())
    expect(option).toMatchObject({ title: 'Hut', price: 300 })
    expect(option!.id).not.toBe(hut.id)
    expect(stop!.pickedId).toBe(option!.id)
  })
  it('hides options with their stop or plan, keeps booked stays, and brings them back', () => {
    const second = store.addPlan(tripId)
    const stopId = store.addStop(second, { place: 'Bled', startDate: '2027-06-12', endDate: '2027-06-14', lodging: 'hut' })
    store.addOption(stopId, { title: 'Loft' })
    const flat = store.addOption(stopId, { title: 'Flat' })
    store.changeItem(flat.id, { booked: true })
    store.removePlan(second)
    expect(store.items().map((i) => i.title)).toEqual(['Flat'])
    expect(() => store.removePlan(plans()[0]!.id)).toThrow('at least one plan')
    store.restore('plan', second)
    expect(store.items()).toHaveLength(2)
    store.removeStop(stopId)
    store.changeItem(flat.id, { booked: false })
    expect(store.items().map((i) => i.title)).toEqual(['Flat'])
    expect(plans()[0]!.stops).toHaveLength(1)
  })
})

describe('trips saved by version 0.2.0', () => {
  it('keeps everything, moves stays to compare and prices the rest per person', () => {
    store.close()
    rmSync(join(root, 'data'), { recursive: true })
    mkdirSync(join(root, 'data'))
    const old = new DatabaseSync(join(root, 'data', 'trips.db'))
    old.exec(MIGRATIONS[0] as string)
    old.exec('PRAGMA user_version = 1')
    old.exec(`INSERT INTO trips VALUES ('t', 'Old trip', '2027-06-12', '2027-06-19', '', 8, 'Europe/Vienna', '', 'preset:hills', 'you', NULL, 'now', 'now', NULL)`)
    const add = (id: string, kind: string, booked: number, price: number, basis: string, people: number | null = null, count = 1, from = '2027-06-12', to: string | null = null): void => {
      old.prepare(`INSERT INTO items (id, tripId, kind, title, booked, startDate, endDate, place, endPlace, info, reference, link, price, basis, people, count, source, createdAt, updatedAt)
        VALUES (?, 't', ?, ?, ?, ?, ?, '', '', '', '', '', ?, ?, ?, ?, 'you', ?, 'now')`).run(id, kind, id, booked, from, to, price, basis, people, count, id)
    }
    add('a flight', 'flight', 1, 95, 'person')
    add('b dinner', 'food', 0, 40, 'total')
    add('c tickets', 'concert', 1, 120, 'total', 2)
    add('d car', 'car', 1, 50, 'day', null, 2, '2027-06-12', '2027-06-16')
    add('e hut', 'stay', 0, 480, 'total', null, 1, '2027-06-12', '2027-06-15')
    add('f loft', 'stay', 0, 90, 'night', null, 1, '2027-06-12', '2027-06-15')
    add('g flat', 'stay', 1, 200, 'total', null, 1, '2027-06-15', '2027-06-19')
    old.close()

    store = new Store(join(root, 'data'))
    const by = Object.fromEntries(store.items().map((i) => [i.id, i]))
    expect(Object.fromEntries(Object.values(by).map((i) => [i.id, [i.price, i.basis, i.people]]))).toEqual({
      'a flight': [95, 'person', null], 'b dinner': [40, 'person', null], 'c tickets': [60, 'person', null], 'd car': [50, 'person', null],
      'e hut': [480, 'total', null], 'f loft': [90, 'night', null], 'g flat': [200, 'total', null]
    })
    expect(by['d car']!.info).toBe('2 cars')
    expect(store.plans()).toMatchObject([{ tripId: 't', stops: [{ startDate: '2027-06-12', endDate: '2027-06-15', pickedId: null }] }])
    expect(optionsOf(store.plans()[0]!.stops[0]!, store.items()).map((i) => i.id)).toEqual(['e hut', 'f loft'])
    expect(readdirSync(join(root, 'data', 'before-update'))).toHaveLength(1)
    store.addItem('t', { title: 'Still works' })
  })
})

describe('trips saved by version 0.5.0', () => {
  it('keeps every trip, stay and saved place, with the new kinds', () => {
    store.close()
    rmSync(join(root, 'data'), { recursive: true })
    mkdirSync(join(root, 'data'))
    const old = new DatabaseSync(join(root, 'data', 'trips.db'))
    for (const step of MIGRATIONS.slice(0, 4)) typeof step === 'string' ? old.exec(step) : step(old)
    old.exec('PRAGMA user_version = 4')
    old.exec(`INSERT INTO trips VALUES ('t', 'Old trip', '2026-06-12', '2026-06-19', 'Bled', 2, 'Europe/Vienna', '', 'preset:hills', 'you', NULL, 'now', 'now', NULL)`)
    const items: [id: string, kind: string][] = [['Museum of bees', 'activity'], ['Concert', 'concert'], ['Meet Anna', 'activity'], ['Flat', 'stay'], ['Train', 'train']]
    for (const [id, kind] of items) old.prepare(`INSERT INTO items (id, tripId, kind, title, booked, startDate, endDate, place, endPlace, info, reference, link, price, basis, source, createdAt, updatedAt)
      VALUES (?, 't', ?, ?, 1, '2026-06-12', ?, 'Bled', '', '', '', '', 12.5, 'total', 'you', 'then', 'then')`).run(id, kind, id, kind === 'stay' ? '2026-06-19' : null)
    const spots: [name: string, type: string, kind: string][] = [
      ['Corner', 'drinks', 'Coffee or tea'], ['Cellar', 'drinks', 'Wine'], ['Animals', 'nature', 'Zoo'], ['Roman wall', 'cultural', 'Architecture or ruins'], ['Town hall', 'cultural', 'Architecture or ruins'], ['Pier', 'swimming', 'Lake']
    ]
    for (const [name, type, kind] of spots) old.prepare(`INSERT INTO spots VALUES (?, 't', ?, ?, ?, 46.4, 14.1, 'note', 'https://example.com', NULL, NULL, 'you', NULL, 'then', 'then', NULL)`).run(name, name, type, kind)
    old.exec(`INSERT INTO places VALUES ('t', 'Bled', 46.37, 14.11, 'you')`)
    old.prepare('INSERT INTO transport VALUES (?, ?)').run('t', JSON.stringify({ legs: [], rentals: [], tickets: [{ city: 'Bled', currency: 'EUR', single: 1.3, rides: 4, passes: [], on: { '2026-06-13': { pass: 'singles', start: '2026-06-13' } }, bought: true, note: 'Ask at the kiosk' }] }))
    old.exec(`INSERT INTO batches VALUES ('b', 'x.json', 'now', 0, 0)`)
    old.prepare('INSERT INTO proposals VALUES (?, ?, ?, ?, ?, ?, ?)').run('p', 'b', 'now', 'change', 'spot', 'Pier', JSON.stringify({ type: 'nature', kind: 'Zoo' }))
    old.close()

    store = new Store(join(root, 'data'))
    const { trips, spots: now, places, transport } = store.snapshot()
    expect(trips).toHaveLength(1)
    expect(Object.fromEntries(store.items().map((i) => [i.id, [i.category, i.subcategory, i.price, i.updatedAt]]))).toEqual({
      'Museum of bees': ['cultural', 'Museum', 12.5, 'then'], Concert: ['entertainment', 'Concert', 12.5, 'then'], 'Meet Anna': ['', '', 12.5, 'then'], Flat: ['', '', 12.5, 'then'], Train: ['', '', 12.5, 'then']
    })
    expect(Object.fromEntries(now.map((s) => [s.name, [s.type, s.kind, s.note]]))).toEqual({
      Corner: ['food', 'Café', 'note'], Cellar: ['drinks', 'Winery or wine bar', 'note'], Animals: ['nature', 'Zoo or aquarium', 'note'], 'Roman wall': ['cultural', 'Ruins', 'note'],
      'Town hall': ['cultural', 'Architecture', 'note'], Pier: ['swimming', 'Lake', 'note']
    })
    expect(places).toMatchObject([{ name: 'Bled', lat: 46.37 }])
    expect(transport.t!.tickets).toEqual([{ city: 'Bled', currency: 'EUR', single: 1.3, passes: [], on: { '2026-06-13': { pass: 'singles', start: '2026-06-13' } }, bought: true, note: 'Ask at the kiosk' }])
    expect(readdirSync(join(root, 'data', 'before-update'))).toHaveLength(1)
    store.decideProposal('p', true)
    expect(store.snapshot().spots.find((s) => s.id === 'Pier')).toMatchObject({ type: 'nature', kind: 'Zoo or aquarium' })
    store.changeSpot('Cellar', { note: 'Still works' })
    store.saveTransport('t', transport.t!)
  })
})

describe('where a plan is', () => {
  it('looks it up again when the place changes, and keeps a pin put there by hand when only the name does', () => {
    const trip = store.addTrip(TRIP)
    const { id } = store.addItem(trip.id, { title: 'Castle', place: 'Bled' })
    const now = () => store.items().find((i) => i.id === id)!
    expect(now()).toMatchObject({ category: 'cultural', subcategory: 'Castle', pin: '', lat: null })
    const before = now().updatedAt
    store.foundItem(id, { lat: 46.4, lon: 14.1, pin: 'found' })
    expect(now()).toMatchObject({ lat: 46.4, updatedAt: before })
    store.changeItem(id, { title: 'Big castle' })
    expect(now()).toMatchObject({ lat: null, pin: '' })
    store.changeItem(id, { lat: 46.3, lon: 14, pin: 'you' })
    store.changeItem(id, { title: 'Castle again' })
    expect(now()).toMatchObject({ lat: 46.3, pin: 'you' })
    store.changeItem(id, { place: 'Piran' })
    expect(now()).toMatchObject({ lat: null, lon: null, pin: '' })
  })
})

describe('backup', () => {
  it('restores everything, and keeps a copy of what it replaced', () => {
    const trip = store.addTrip(TRIP)
    const item = store.addItem(trip.id, { title: 'Flight' })
    writeFileSync(join(root, 't.pdf'), 'ticket')
    store.addTicket(item.id, join(root, 't.pdf'), 't.pdf')
    const folder = backUp(store, root)
    store.removeTrip(trip.id)
    store.addTrip({ ...TRIP, name: 'Later trip' })
    store.changeSettings({ distance: 'miles' })
    restoreBackup(store, folder)
    expect(store.trips().map((t) => t.name)).toEqual(['Sample trip'])
    expect(readFileSync(store.ticketFile(store.items()[0]!.tickets[0]!.id), 'utf8')).toBe('ticket')
    expect(store.settings().distance).toBe('miles')
    expect(readdirSync(join(store.folder, 'before-restore'))).toHaveLength(1)
  })
  it('leaves the data alone when a backup comes from a newer version', () => {
    const trip = store.addTrip(TRIP)
    const folder = backUp(store, root)
    const db = new DatabaseSync(join(folder, 'trips.db'))
    db.exec(`PRAGMA user_version = ${MIGRATIONS.length + 1}`)
    db.close()
    store.addTrip({ ...TRIP, name: 'Second' })
    expect(() => restoreBackup(store, folder)).toThrow('newer version')
    expect(store.trips().map((t) => t.name)).toEqual([trip.name, 'Second'])
  })

  it('leaves the data alone when a backup can only be copied halfway', () => {
    const trip = store.addTrip(TRIP)
    writeFileSync(join(store.folder, 'photos', 'mine.jpg'), 'photo')
    const folder = backUp(store, root)
    // A file where a folder should be, as after a copy that went wrong.
    rmSync(join(folder, 'photos'), { recursive: true })
    writeFileSync(join(folder, 'photos'), 'broken')
    store.addTrip({ ...TRIP, name: 'Second' })
    expect(() => restoreBackup(store, folder)).toThrow('trips are as they were')
    expect(store.trips().map((t) => t.name)).toEqual([trip.name, 'Second'])
    expect(readdirSync(join(store.folder, 'photos'))).toEqual(['mine.jpg'])
    expect(readdirSync(store.folder)).not.toContain('replaced')
  })

  it('leaves the data alone when the folder is not a good backup', () => {
    store.addTrip(TRIP)
    expect(() => restoreBackup(store, root)).toThrow('not a backup')
    writeFileSync(join(root, 'trips.db'), 'not a database')
    expect(() => restoreBackup(store, root)).toThrow('damaged')
    expect(store.trips()).toHaveLength(1)
  })
})

describe('calendar file', () => {
  // The flight has no arrival zone of its own, so it lands in the trip's.
  it('writes times in UTC, stays as whole days, and safe text', () => {
    const trip = store.addTrip(TRIP)
    store.addItem(trip.id, { kind: 'flight', title: 'Flight, outbound', booked: true, startDate: '2027-06-12', startTime: '10:40', startZone: 'Europe/Riga', endTime: '12:00', info: 'Line one\nLine two; bags '.repeat(5) })
    store.addItem(trip.id, { kind: 'stay', title: 'Guesthouse', place: 'Bled', startDate: '2027-06-12', endDate: '2027-06-15' })
    store.addItem(trip.id, { title: 'No day yet' })
    const file = toCalendarFile(trip, store.items())
    expect(file).toContain('DTSTART:20270612T074000Z\r\nDTEND:20270612T100000Z')
    expect(file).toContain('DTSTART;VALUE=DATE:20270612\r\nDTEND;VALUE=DATE:20270616')
    expect(file).toContain('SUMMARY:Flight\\, outbound')
    expect(file).toContain('SUMMARY:Stay: Guesthouse (planned)')
    expect(file.match(/BEGIN:VEVENT/g)).toHaveLength(2)
    expect(file.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)).toBe(true)
  })
})

describe('transport and memories', () => {
  const leg: Leg = {
    id: 'l1', from: 'Bled', to: 'Piran', day: '2027-06-14', way: 'train', name: '', needs: true, startTime: '10:05', endTime: '13:20', later: 0, price: 12, currency: 'EUR', basis: 'person',
    company: '', link: '', note: '', rentalId: null, itemId: null
  }
  it('puts a part of the way in the calendar only while it is booked, and brings its entry back', () => {
    const trip = store.addTrip(TRIP)
    store.saveTransport(trip.id, { legs: [leg], rentals: [], tickets: [] })
    expect(store.items()).toEqual([])
    const id = store.bookTransport(trip.id, 'l1', { kind: 'train', title: 'Train to Piran', startDate: '2027-06-14', price: 12 })
    expect(store.items()).toMatchObject([{ id, kind: 'train', booked: true }])
    // A new time that was put in the calendar stays.
    store.changeItem(id, { startTime: '11:05', reference: 'ABC' })
    store.unbookTransport(trip.id, 'l1')
    expect(store.items()).toEqual([])
    expect(store.transport(trip.id).legs).toMatchObject([{ startTime: '11:05', itemId: id }])
    expect(store.bookTransport(trip.id, 'l1', {})).toBe(id)
    expect(store.items()).toMatchObject([{ id, reference: 'ABC', booked: true }])
    expect(() => store.bookTransport(trip.id, 'other', {})).toThrow('no longer in the trip')
  })
  it('refuses transport and memories that make no sense', () => {
    const trip = store.addTrip(TRIP)
    expect(() => store.saveTransport(trip.id, { legs: [{ ...leg, way: 'rocket' as Leg['way'] }], rentals: [], tickets: [] })).toThrow()
    expect(() => store.saveMemories(trip.id, { ...NO_MEMORIES, places: [{ ...blankMemory('Bled'), rating: 9 }] })).toThrow()
    expect(store.snapshot()).toMatchObject({ transport: {}, memories: {} })
  })
  it('keeps the photos that a trip uses, also in a backup, and clears the others', () => {
    const trip = store.addTrip(TRIP)
    const photos = join(store.folder, 'photos')
    const [used, unused] = ['a', 'b'].map((c) => `${c.repeat(8)}-0000-4000-8000-000000000000.jpg`) as [string, string]
    for (const name of [used, unused]) writeFileSync(join(photos, name), name)
    store.saveMemories(trip.id, { ...NO_MEMORIES, who: 'Friends', places: [{ ...blankMemory('Bled'), rating: 4, photos: ['file:' + used] }] })
    store.sweepFiles()
    expect(readdirSync(photos)).toEqual([used])
    const copy = backUp(store, root)
    expect(readFileSync(join(copy, 'photos', used), 'utf8')).toBe(used)
  })
  it('keeps the places that an older version put on the map', () => {
    const trip = store.addTrip(TRIP)
    store.setPlace(trip.id, 'Bled', { lat: 46.4, lon: 14.1 })
    store.close()
    const file = join(root, 'data', 'trips.db')
    const old = new DatabaseSync(file)
    old.exec('DROP TABLE transport; DROP TABLE memories; DROP TABLE paths; ALTER TABLE places DROP COLUMN source; ' + ['category', 'subcategory', 'lat', 'lon', 'endLat', 'endLon', 'pin', 'behind', 'near'].map((c) => `ALTER TABLE items DROP COLUMN ${c};`).join('') + ' PRAGMA user_version = 3')
    old.close()
    store = new Store(join(root, 'data'))
    expect(store.places()).toMatchObject([{ name: 'Bled' }])
  })
})

it('gives memories of an older version room for frames', () => {
  const trip = store.addTrip(TRIP)
  const { frames: _, ...old } = { ...blankMemory('Bled'), rating: 4, photos: ['preset:hills'] }
  store.close()
  const file = new DatabaseSync(join(root, 'data', 'trips.db'))
  file.prepare('INSERT INTO memories (tripId, data) VALUES (?, ?)').run(trip.id, JSON.stringify({ ...NO_MEMORIES, places: [old] }))
  file.exec('ALTER TABLE items DROP COLUMN near; PRAGMA user_version = 6')
  file.close()
  store = new Store(join(root, 'data'))
  const saved = store.snapshot().memories[trip.id]!
  expect(saved.places).toEqual([{ ...old, frames: {} }])
  const framed = (rating: number, frame: unknown) => () => store.saveMemories(trip.id, { ...saved, places: [{ ...saved.places[0]!, rating, frames: { 'preset:hills': frame as 'whole' } }] })
  framed(3.5, { x: 20, y: 50, zoom: 1.5 })()
  framed(0.5, 'whole')()
  expect(store.snapshot().memories[trip.id]!.places[0]).toMatchObject({ rating: 0.5, frames: { 'preset:hills': 'whole' } })
  expect(framed(3.2, 'whole')).toThrow(/half/)
  expect(framed(3, { x: 20, y: 500, zoom: 1 })).toThrow(/frame/)
})

describe('the order in a day', () => {
  it('remembers where something was dragged, and forgets it on another day', () => {
    const trip = store.addTrip(TRIP)
    const add = (title: string, startTime: string | null) => store.addItem(trip.id, { title, startDate: TRIP.startDate, startTime })
    const [museum, shops, walk] = [add('Museum', '10:00'), add('Shops', null), add('Walk', null)]
    const place = (item: { id: string }, behind: string | null, near: string | null = null) => ({ id: item.id, startDate: TRIP.startDate, endDate: null, behind, near })
    store.placeItems([place(shops, museum.id), place(walk, shops.id)])
    const now = (id: string) => store.items().find((i) => i.id === id)!
    expect([now(shops.id).behind, now(walk.id).behind]).toEqual([museum.id, shops.id])
    expect(now(walk.id).updatedAt).toBe(walk.updatedAt)
    // What stood behind a removed one moves up, and back when it returns.
    store.removeItem(shops.id)
    expect(now(walk.id).behind).toBe(museum.id)
    store.restore('item', shops.id)
    expect(now(walk.id).behind).toBe(shops.id)
    store.changeItem(walk.id, { title: 'Long walk' })
    expect(now(walk.id).behind).toBe(shops.id)
    store.changeItem(walk.id, { startDate: TRIP.endDate })
    expect(now(walk.id).behind).toBeNull()
    expect(() => store.placeItems([place(museum, null)])).toThrow(/without a time/)
    // An hour stays on another day, until it gets a real time.
    store.placeItems([place(shops, null, '16:30')])
    store.changeItem(shops.id, { startDate: TRIP.endDate })
    expect(now(shops.id)).toMatchObject({ near: '16:30', startTime: null })
    store.changeItem(shops.id, { startTime: '12:00' })
    expect(now(shops.id).near).toBeNull()
    expect(() => store.placeItems([place(walk, null, '25:00')])).toThrow(/hour of the day/)
  })
})

describe('AI folder', () => {
  let ai: AiFolder
  let tripId: string
  const send = (name: string, data: unknown) => {
    writeFileSync(join(ai.folder, 'inbox', name), typeof data === 'string' ? data : JSON.stringify(data))
    expect(ai.scan()).toBeNull() // The first look only notes the file, in case it is still being written.
    const result = ai.scan()
    return { result, report: JSON.parse(readFileSync(join(ai.folder, 'results', name.replace('.json', '.result.json')), 'utf8')) }
  }
  beforeEach(() => {
    tripId = store.addTrip(TRIP).id
    ai = new AiFolder(store, join(root, 'ai'))
    ai.write()
  })
  const copies = () => readdirSync(join(ai.folder, 'trips')).map((f) => JSON.parse(readFileSync(join(ai.folder, 'trips', f), 'utf8')))

  it('accepts the example from its own guide', () => {
    const guide = readFileSync(join(ai.folder, 'READ ME FIRST.md'), 'utf8')
    const example = JSON.parse(guide.match(/```json\n([\s\S]+?)```/)![1]!)
    const { result, report } = send('example.json', { add: example.add })
    expect(report.problems).toEqual([])
    expect(result).toEqual({ added: 6, waiting: 0, problems: 0 })
    expect(store.items().every((i) => i.source === 'ai')).toBe(true)
    expect(existsSync(join(ai.folder, 'inbox', 'example.json'))).toBe(false)
  })

  it('adds the good entries and explains the bad ones', () => {
    const { report } = send('mix.json', {
      add: [
        { type: 'item', trip: 'sample TRIP', kind: 'hike', title: 'Lake walk', startDate: '2027-06-14' },
        { type: 'item', trip: 'Sample trip', kind: 'hike', title: 'Wrong year', startDate: '2026-06-14' },
        { type: 'item', trip: 'Nowhere', kind: 'hike', title: 'Lost' },
        { type: 'item', trip: tripId, kind: 'party', title: 'Odd', colour: 'red' },
        { type: 'item', trip: tripId, kind: 'hike', title: 'Lake walk', startDate: '2027-06-14' }
      ]
    })
    expect(report.added.map((a: { title: string }) => a.title)).toEqual(['Lake walk'])
    expect(report.skipped).toHaveLength(1)
    expect(report.problems.map((p: { problem: string }) => p.problem)).toEqual([
      expect.stringContaining('outside the trip'), expect.stringContaining('no trip called "Nowhere"'), expect.stringMatching(/"kind" must be one of.*"colour" is not a field/)
    ])
  })

  it('holds changes and removals until they are approved', () => {
    const item = store.addItem(tripId, { title: 'Castle', startDate: '2027-06-13' })
    const { report } = send('edit.json', { change: [{ id: item.id, set: { startTime: '10:00' } }], remove: [{ id: item.id }], add: [] })
    expect(report.waitingForApproval).toHaveLength(2)
    expect(store.items()[0]!.startTime).toBeNull()
    const [change, remove] = store.proposals()
    store.decideProposal(change!.id, true)
    expect(store.items()[0]!.startTime).toBe('10:00')
    store.decideProposal(remove!.id, false)
    expect(store.items()).toHaveLength(1)
    expect(store.proposals()).toEqual([])
  })

  it('adds stays to compare to the plan it names, and starts the next one', () => {
    const stay = { type: 'item', trip: tripId, kind: 'stay', title: 'Loft', place: 'Bled', startDate: '2027-06-12', endDate: '2027-06-15', price: 90, basis: 'night' }
    const { report } = send('plans.json', { add: [stay, stay, { ...stay, plan: 'b' }, { ...stay, plan: 'D' }, { ...stay, plan: 'A', booked: true }] })
    expect(report.added).toHaveLength(2)
    expect(report.skipped).toHaveLength(1)
    expect(report.problems.map((p: { problem: string }) => p.problem)).toEqual([
      '"plan" must be one of A, B, or C to start a new one', '"plan" is only for a stay that is not booked'
    ])
    ai.write()
    expect(copies()[0].stayPlans).toMatchObject([{ plan: 'A', stops: [{ place: 'Bled' }] }, { plan: 'B', stops: [{ place: 'Bled' }] }])
    expect(copies()[0].items.map((i: { plan: string }) => i.plan)).toEqual(['A', 'B'])
    store.undoBatch(store.snapshot().batches[0]!.id)
    expect(store.plans().flatMap((p) => p.stops)).toEqual([])
  })

  it('refuses a group price for anything but a stay', () => {
    const { report } = send('price.json', { add: [{ type: 'item', trip: tripId, kind: 'hike', title: 'Raft', price: 200, basis: 'total' }] })
    expect(report.problems[0].problem).toContain('not priced for the group')
  })

  it('undoes a file but keeps what was edited afterwards', async () => {
    send('two.json', { add: ['One', 'Two'].map((title) => ({ type: 'item', trip: tripId, kind: 'other', title })) })
    const two = store.items().find((i) => i.title === 'Two')!
    await new Promise((r) => setTimeout(r, 5))
    store.changeItem(two.id, { info: 'my note' })
    expect(store.undoBatch(store.snapshot().batches[0]!.id)).toBe(1)
    expect(store.items().map((i) => i.title)).toEqual(['Two'])
  })

  it('survives a broken file', () => {
    expect(send('broken.json', '{"add": [').report.problems[0].problem).toContain('not valid JSON')
    expect(send('list.json', []).report.problems[0].problem).toContain('one object')
    expect(store.snapshot().batches).toEqual([])
  })

  it('hides booking references unless they are shared', () => {
    store.addItem(tripId, { title: 'Flight', reference: 'SECRET1' })
    ai.write()
    expect(JSON.stringify(copies())).not.toContain('SECRET1')
    expect(copies()[0].items[0].hasReference).toBe(true)
    store.changeSettings({ aiShareReferences: true })
    ai.write()
    expect(copies()[0].items[0].reference).toBe('SECRET1')
  })

  it('drops the copy of a removed trip', () => {
    store.removeTrip(tripId)
    ai.write()
    expect(copies()).toEqual([])
  })
})

describe('cleaning up at the start', () => {
  const later = (days: number) => new Date(Date.now() + days * 86_400_000)
  const rows = (table: string) => { const db = new DatabaseSync(join(root, 'data', 'trips.db'), { readOnly: true }); try { return (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n } finally { db.close() } }

  it('deletes what was removed more than 30 days ago, and nothing else', () => {
    const trip = store.addTrip(TRIP), gone = store.addTrip({ ...TRIP, name: 'Old idea' })
    store.setPlace(gone.id, 'Bled', { lat: 46.4, lon: 14.1 })
    store.addItem(gone.id, { title: 'Castle' })
    store.addSpot(gone.id, { name: 'Lake', type: 'nature', kind: 'Other', note: '', link: '', lat: 46.4, lon: 14.1 })
    const [museum, shops, walk] = ['Museum', 'Shops', 'Walk'].map((title) => store.addItem(trip.id, { title, startDate: TRIP.startDate }))
    store.placeItems([{ id: walk!.id, startDate: TRIP.startDate, endDate: null, behind: shops!.id, near: null }, { id: shops!.id, startDate: TRIP.startDate, endDate: null, behind: museum!.id, near: null }])
    const ticket = join(root, 'ticket.pdf')
    writeFileSync(ticket, 'x')
    store.addTicket(shops!.id, ticket, 'ticket.pdf')
    const plan = store.plans().find((p) => p.tripId === trip.id)!.id
    const stop = store.addStop(plan, { place: 'Bled', startDate: TRIP.startDate, endDate: TRIP.endDate, lodging: 'room' })
    const [idea, booked] = [store.addOption(stop, { title: 'Loft' }), store.addOption(stop, { title: 'Hotel' })]
    store.changeItem(booked.id, { booked: true })
    store.removeStop(stop)
    store.removeItem(shops!.id)
    store.removeTrip(gone.id)

    store.clearOld(later(29))
    expect([rows('trips'), rows('items'), rows('stops')]).toEqual([2, 6, 1])
    store.clearOld(later(31))
    store.sweepFiles()
    expect([rows('trips'), rows('items'), rows('stops'), rows('spots'), rows('places'), rows('plans'), rows('tickets')]).toEqual([1, 3, 0, 0, 0, 1, 0])
    expect(readdirSync(join(store.folder, 'tickets'))).toEqual([])
    expect(store.items().map((i) => i.title).sort()).toEqual(['Hotel', 'Museum', 'Walk'])
    expect(store.items().find((i) => i.id === walk!.id)!.behind).toBe(museum!.id)
    expect(store.items().some((i) => i.id === idea.id)).toBe(false)
    // The booked stay can still be taken out of the calendar, and finds a stop to be compared in.
    store.changeItem(booked.id, { booked: false })
    expect(store.plans()[0]!.stops).toHaveLength(1)
  })

  it('keeps what the transport tab can still bring back', () => {
    const trip = store.addTrip(TRIP)
    const leg = { id: 'leg1', from: 'Bled', to: 'Bohinj', day: TRIP.startDate, way: 'bus' as const, name: '', needs: true, startTime: null, endTime: null, later: 0, price: null, currency: 'EUR', basis: 'person' as const, company: '', link: '', note: '', rentalId: null, itemId: null }
    store.saveTransport(trip.id, { ...NO_TRANSPORT, legs: [leg] })
    const id = store.bookTransport(trip.id, 'leg1', { kind: 'bus', title: 'Bus', startDate: TRIP.startDate })
    store.unbookTransport(trip.id, 'leg1')
    store.clearOld(later(400))
    expect(store.bookTransport(trip.id, 'leg1', { kind: 'bus', title: 'Bus', startDate: TRIP.startDate })).toBe(id)
  })

  it('keeps the last three safety copies and leaves other files alone', () => {
    for (const [sub, names] of [
      ['before-update', ['trips 2026-01-01T10-00-00-000Z v3.db', 'trips 2026-02-01T10-00-00-000Z v4.db', 'trips 2026-03-01T10-00-00-000Z v5.db', 'trips 2026-04-01T10-00-00-000Z v6.db', 'my own copy.db']],
      ['before-restore', ['Travel planner backup 2026-01-01 100000', 'Travel planner backup 2026-01-01 100001', 'Travel planner backup 2026-05-01 090000', 'Travel planner backup 2026-05-02 090000']]
    ] as const) {
      for (const name of names) mkdirSync(join(store.folder, sub, name), { recursive: true })
      store.clearOld()
      expect(readdirSync(join(store.folder, sub)).sort()).toEqual([...names].filter((n) => n !== names[0]).sort())
    }
  })
})

it('starts a trip with the nights in each place', () => {
  const trip = store.addTrip({ ...TRIP, destinations: 'Bled, Piran, Bohinj' }, undefined, [{ place: 'Bled', nights: 2 }, { place: 'Piran', nights: 0 }, { place: 'Bohinj', nights: 1 }])
  const [plan] = store.plans()
  expect(plan!.stops.map((s) => [s.place, s.startDate, s.endDate])).toEqual([['Bled', TRIP.startDate, addDays(TRIP.startDate, 2)], ['Bohinj', addDays(TRIP.startDate, 2), addDays(TRIP.startDate, 3)]])
  expect(store.plans().every((p) => p.tripId === trip.id)).toBe(true)
  expect(() => store.addTrip(TRIP, undefined, [{ place: 'Bled', nights: 99 }])).toThrow(/more nights/)
  expect(store.trips()).toHaveLength(1)
})
