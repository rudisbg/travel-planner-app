import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { extname, join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { categoryOf } from '../shared/categories'
import { addDays, isTime } from '../shared/dates'
import { NO_TRANSPORT, type Transport } from '../shared/transport'
import { MAX_PLANS } from '../shared/stays'
import { sameName as same, type Point, type SpotFields } from '../shared/spots'
import type {
  Batch, Item, ItemFields, Memories, Path, Photo, PlaceAt, PlaceNights, Placing, Plan, Proposal, Removable, Settings, Snapshot, Source, Spot, Stop, StopFields, Ticket, Trail, Trip, TripFields
} from '../shared/types'
import { TRAVEL_KINDS } from '../shared/types'
import {
  ITEM_CHECKS, SPOT_CHECKS, STOP_CHECKS, TRIP_CHECKS, blankItem, itemProblems, memoryProblems, settle, spotProblems, stopProblems, transportProblems, tripProblems
} from '../shared/validate'
import { staysAndPricesPerPerson } from './migrate-2'
import { MAP_AND_CURRENCIES } from './migrate-3'
import { TRANSPORT_AND_MEMORIES } from './migrate-4'
import { pinsAndKinds } from './migrate-5'
import { ORDER_IN_A_DAY } from './migrate-6'
import { hoursAndFrames } from './migrate-7'
import { UserError } from './user-error'

/** Each entry moves the database one version up. Never change one that has shipped; add a new one. */
export const MIGRATIONS: (string | ((db: DatabaseSync) => void))[] = [
  `CREATE TABLE trips (
     id TEXT PRIMARY KEY, name TEXT NOT NULL, startDate TEXT NOT NULL, endDate TEXT NOT NULL,
     destinations TEXT NOT NULL, people INTEGER NOT NULL, timeZone TEXT NOT NULL, notes TEXT NOT NULL,
     cover TEXT NOT NULL, source TEXT NOT NULL, batchId TEXT,
     createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, deletedAt TEXT
   ) STRICT;
   CREATE TABLE items (
     id TEXT PRIMARY KEY, tripId TEXT NOT NULL REFERENCES trips(id), kind TEXT NOT NULL, title TEXT NOT NULL,
     booked INTEGER NOT NULL, startDate TEXT, startTime TEXT, endDate TEXT, endTime TEXT, startZone TEXT, endZone TEXT,
     place TEXT NOT NULL, endPlace TEXT NOT NULL, info TEXT NOT NULL, reference TEXT NOT NULL, link TEXT NOT NULL,
     price REAL, basis TEXT NOT NULL, people INTEGER, count INTEGER NOT NULL, deposit REAL,
     source TEXT NOT NULL, batchId TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, deletedAt TEXT
   ) STRICT;
   CREATE INDEX items_by_trip ON items(tripId);
   CREATE TABLE tickets (id TEXT PRIMARY KEY, itemId TEXT NOT NULL REFERENCES items(id), name TEXT NOT NULL, file TEXT NOT NULL) STRICT;
   CREATE TABLE batches (id TEXT PRIMARY KEY, file TEXT NOT NULL, createdAt TEXT NOT NULL, added INTEGER NOT NULL, undone INTEGER NOT NULL) STRICT;
   CREATE TABLE proposals (
     id TEXT PRIMARY KEY, batchId TEXT NOT NULL REFERENCES batches(id), createdAt TEXT NOT NULL,
     action TEXT NOT NULL, target TEXT NOT NULL, targetId TEXT NOT NULL, changes TEXT NOT NULL
   ) STRICT;
   CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;`,
  staysAndPricesPerPerson,
  MAP_AND_CURRENCIES,
  TRANSPORT_AND_MEMORIES,
  pinsAndKinds,
  ORDER_IN_A_DAY,
  hoursAndFrames
]

const DEFAULTS: Settings = {
  look: 'classic', colour: 'original',
  dateFormat: '31/12/2027', distance: 'km', currency: 'EUR', rates: null, textSize: 100, strongContrast: false,
  aiFolder: null, aiShareReferences: false, backupFolder: null, lastBackup: null, seenVersion: null
}
const COVERS = ['preset:hills', 'preset:fjord', 'preset:lake', 'preset:larches', 'preset:fuji', 'preset:canyon', 'preset:edinburgh', 'preset:poppies']

type Row = Record<string, SQLInputValue>
type Origin = { source: Source; batchId: string | null }
const YOU: Origin = { source: 'you', batchId: null }

const TRIP_KEYS = Object.keys(TRIP_CHECKS) as (keyof TripFields)[]
const ITEM_KEYS = Object.keys(ITEM_CHECKS) as (keyof ItemFields)[]
const STOP_KEYS = Object.keys(STOP_CHECKS) as (keyof StopFields)[]
const SPOT_KEYS = Object.keys(SPOT_CHECKS) as (keyof SpotFields)[]
const TABLES: Record<Removable, string> = { trip: 'trips', item: 'items', plan: 'plans', stop: 'stops', spot: 'spots' }
const only = <K extends string>(from: Partial<Record<K, unknown>>, keys: K[]): Row =>
  Object.fromEntries(keys.filter((k) => from[k] !== undefined).map((k) => {
    const v = from[k]
    return [k, (typeof v === 'boolean' ? Number(v) : v) as SQLInputValue]
  }))

/** What is kept as files beside the database. */
export const SUBFOLDERS = ['tickets', 'covers', 'photos']

/** How many safety copies are kept, and for how many days something that was removed. */
const COPIES = 3, KEPT_DAYS = 30

/** Holds all trip data: one SQLite file, with tickets and photos beside it. */
export class Store {
  private db!: DatabaseSync
  private detached = new Map<string, Row>()

  constructor(readonly folder: string) {
    this.open()
  }

  open(): void {
    for (const sub of SUBFOLDERS) mkdirSync(join(this.folder, sub), { recursive: true })
    this.db = new DatabaseSync(this.dbFile)
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number }
    if (version > MIGRATIONS.length) {
      this.db.close()
      throw new UserError('This trip data was saved by a newer version of the app. Install the newest version to open it.')
    }
    // Updates install by themselves, so the trips are copied before a new version changes how they are saved.
    if (version > 0 && version < MIGRATIONS.length) this.keepCopy(version)
    MIGRATIONS.slice(version).forEach((step, i) => {
      this.transaction(() => {
        if (typeof step === 'string') this.db.exec(step)
        else step(this.db)
        this.db.exec(`PRAGMA user_version = ${version + i + 1}`)
      })
    })
  }

  private keepCopy(version: number): void {
    const folder = join(this.folder, 'before-update')
    mkdirSync(folder, { recursive: true })
    this.copyDatabase(join(folder, `trips ${new Date().toISOString().replace(/[:.]/g, '-')} v${version}.db`))
  }

  close(): void {
    this.db.close()
  }

  get dbFile(): string {
    return join(this.folder, 'trips.db')
  }

  transaction<T>(work: () => T): T {
    if (this.db.isTransaction) return work()
    this.db.exec('BEGIN')
    try {
      const value = work()
      this.db.exec('COMMIT')
      return value
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  private all<T>(sql: string, ...values: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...values) as T[]
  }

  private insert(table: string, row: Row): void {
    const keys = Object.keys(row)
    this.db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...Object.values(row))
  }

  private update(table: string, id: string, row: Row): void {
    const keys = Object.keys(row)
    this.db.prepare(`UPDATE ${table} SET ${keys.map((k) => k + ' = ?').join(', ')} WHERE id = ?`).run(...Object.values(row), id)
  }

  // ---------- reading ----------

  trips(): Trip[] {
    return this.all<Trip & { deletedAt: null }>('SELECT * FROM trips WHERE deletedAt IS NULL ORDER BY startDate, createdAt')
      .map(({ deletedAt: _, ...trip }) => trip)
  }

  items(): Item[] {
    const tickets = new Map<string, Ticket[]>()
    for (const { id, itemId, name } of this.all<Ticket>('SELECT id, itemId, name FROM tickets ORDER BY rowid')) {
      tickets.set(itemId, [...(tickets.get(itemId) ?? []), { id, itemId, name }])
    }
    // What stood behind something that was removed stands behind the thing before it.
    const removed = new Map(this.all<Pick<Item, 'id' | 'behind'>>('SELECT id, behind FROM items WHERE deletedAt IS NOT NULL').map((i) => [i.id, i.behind]))
    const standsBehind = (id: string | null): string | null => {
      for (const seen = new Set<string>(); id && removed.has(id) && !seen.has(id); id = removed.get(id)!) seen.add(id)
      return id
    }
    return this.all<Omit<Item, 'booked' | 'tickets'> & { booked: number; deletedAt: null }>(
      `SELECT items.* FROM items JOIN trips ON trips.id = items.tripId
       LEFT JOIN stops ON stops.id = items.stopId LEFT JOIN plans ON plans.id = stops.planId
       WHERE items.deletedAt IS NULL AND trips.deletedAt IS NULL
         -- Options go away with their stop or plan. A booked stay never does.
         AND (items.booked = 1 OR items.stopId IS NULL OR (stops.deletedAt IS NULL AND plans.deletedAt IS NULL))
       ORDER BY items.startDate IS NULL, items.startDate, items.startTime IS NULL, items.startTime, items.createdAt`
    ).map(({ deletedAt: _, ...item }) => ({ ...item, booked: Boolean(item.booked), behind: standsBehind(item.behind), tickets: tickets.get(item.id) ?? [] }))
  }

  plans(): Plan[] {
    const stops = this.all<Stop>(
      `SELECT id, planId, place, startDate, endDate, lodging,
         (SELECT id FROM items WHERE items.id = pickedId AND items.stopId = stops.id AND items.deletedAt IS NULL) AS pickedId
       FROM stops WHERE deletedAt IS NULL ORDER BY startDate, createdAt, rowid`
    )
    return this.all<Omit<Plan, 'stops' | 'fresh'> & { fresh: number }>(
      `SELECT plans.id, plans.tripId, plans.fresh FROM plans JOIN trips ON trips.id = plans.tripId
       WHERE plans.deletedAt IS NULL AND trips.deletedAt IS NULL ORDER BY plans.createdAt, plans.rowid`
    ).map((p) => ({ ...p, fresh: Boolean(p.fresh), stops: stops.filter((s) => s.planId === p.id) }))
  }

  spots(): Spot[] {
    return this.all<Omit<Spot, 'trail'> & { trail: string | null; deletedAt: null }>(
      `SELECT spots.id, spots.tripId, spots.name, type, kind, lat, lon, note, link, trail, spots.source, spots.batchId, spots.createdAt, spots.updatedAt,
         (SELECT id FROM items WHERE items.id = spots.itemId AND items.deletedAt IS NULL) AS itemId
       FROM spots JOIN trips ON trips.id = spots.tripId WHERE spots.deletedAt IS NULL AND trips.deletedAt IS NULL ORDER BY spots.createdAt, spots.rowid`
    ).map((s) => ({ ...s, trail: s.trail ? JSON.parse(s.trail) as Trail : null }))
  }

  places(): PlaceAt[] {
    return this.all<PlaceAt>('SELECT tripId, name, lat, lon FROM places')
  }

  /** What a trip has saved in one of the tables that hold it whole. */
  private pieces<T>(table: 'transport' | 'memories'): Record<string, T> {
    return Object.fromEntries(this.all<{ tripId: string; data: string }>(
      `SELECT tripId, data FROM ${table} JOIN trips ON trips.id = tripId WHERE trips.deletedAt IS NULL`
    ).map((r) => [r.tripId, JSON.parse(r.data) as T]))
  }

  transport(tripId: string): Transport {
    return this.pieces<Transport>('transport')[tripId] ?? NO_TRANSPORT
  }

  settings(): Settings {
    const saved = Object.fromEntries(this.all<{ key: string; value: string }>('SELECT * FROM settings').map((s) => [s.key, JSON.parse(s.value)]))
    // Settings that older versions had, such as the 12-hour clock, are left out.
    return { ...DEFAULTS, ...Object.fromEntries(Object.entries(saved).filter(([key]) => Object.hasOwn(DEFAULTS, key))) } as Settings
  }

  snapshot(): Snapshot {
    return {
      trips: this.trips(),
      items: this.items(),
      plans: this.plans(),
      spots: this.spots(),
      places: this.places(),
      transport: this.pieces('transport'),
      memories: this.pieces('memories'),
      batches: this.all<Omit<Batch, 'undone'> & { undone: number }>('SELECT * FROM batches ORDER BY createdAt DESC, rowid DESC LIMIT 50')
        .map((b) => ({ ...b, undone: Boolean(b.undone) })),
      proposals: this.proposals(),
      settings: this.settings()
    }
  }

  proposals(): Proposal[] {
    return this.all<Omit<Proposal, 'set'> & { changes: string }>('SELECT * FROM proposals ORDER BY createdAt, rowid')
      .map(({ changes, ...p }) => ({ ...p, set: JSON.parse(changes) }))
  }

  private trip(id: string): Trip {
    const found = this.trips().find((t) => t.id === id)
    if (!found) throw new UserError('That trip is no longer here.')
    return found
  }

  private spot(id: string): Spot {
    const found = this.spots().find((s) => s.id === id)
    if (!found) throw new UserError('That place is no longer on the map.')
    return found
  }

  private item(id: string): Item {
    const found = this.items().find((i) => i.id === id)
    if (!found) throw new UserError('That is no longer in the trip.')
    return found
  }

  // ---------- trips and items ----------

  /** With the nights in each place, its first plan already has a stop for each. */
  addTrip(fields: TripFields, origin: Origin = YOU, stays: PlaceNights[] = []): Trip {
    refuse(tripProblems(fields))
    if (stays.some((s) => !Number.isInteger(s.nights) || s.nights < 0) || addDays(fields.startDate, stays.reduce((sum, s) => sum + s.nights, 0)) > fields.endDate) throw new UserError('That is more nights than the trip has.')
    const now = new Date().toISOString()
    const id = randomUUID()
    const cover = COVERS[this.all<{ n: number }>('SELECT count(*) AS n FROM trips')[0]!.n % COVERS.length]!
    return this.transaction(() => {
      this.insert('trips', { id, ...only(fields, TRIP_KEYS), name: fields.name.trim(), cover, ...origin, createdAt: now, updatedAt: now })
      const plan = this.insertPlan(id)
      let day = fields.startDate
      for (const { place, nights } of stays) {
        if (!nights) continue
        const startDate = day
        day = addDays(day, nights)
        this.insertStop(plan, { place, startDate, endDate: day, lodging: 'room' })
      }
      return this.trip(id)
    })
  }

  changeTrip(id: string, changes: Partial<TripFields>): void {
    const next = { ...this.trip(id), ...changes }
    refuse(tripProblems(next))
    this.update('trips', id, { ...only(changes, TRIP_KEYS), updatedAt: new Date().toISOString() })
  }

  /** Changes a trip, and moves everything in it that has a day along with it. */
  moveTrip(id: string, changes: Partial<TripFields>, days: number): void {
    if (!Number.isInteger(days) || Math.abs(days) > 40_000) throw new UserError('That is too far to move a trip.')
    this.transaction(() => {
      this.changeTrip(id, changes)
      // Also what was removed, so that bringing it back puts it where it belongs. Moving along is not an edit.
      const by = `${days >= 0 ? '+' : ''}${days} days`
      this.db.prepare('UPDATE items SET startDate = date(startDate, ?), endDate = date(endDate, ?) WHERE tripId = ?').run(by, by, id)
      this.db.prepare('UPDATE stops SET startDate = date(startDate, ?), endDate = date(endDate, ?) WHERE planId IN (SELECT id FROM plans WHERE tripId = ?)').run(by, by, id)
      const t = this.transport(id)
      if (t === NO_TRANSPORT) return
      this.saveTransport(id, {
        ...t, legs: t.legs.map((l) => ({ ...l, day: addDays(l.day, days) })),
        tickets: t.tickets.map((c) => ({ ...c, on: Object.fromEntries(Object.entries(c.on).map(([day, v]) => [addDays(day, days), { ...v, start: addDays(v.start, days) }])) }))
      })
    })
  }

  removeTrip(id: string): void {
    this.trip(id)
    this.update('trips', id, { deletedAt: new Date().toISOString() })
  }

  /** A stay that is not booked becomes an option in a plan: the given one, or else the first. */
  addItem(tripId: string, fields: Partial<ItemFields>, origin: Origin = YOU, planId?: string): Item {
    this.trip(tripId)
    const full = settle({ ...blankItem(fields.kind), ...fields })
    const guess = fields.category === undefined ? categoryOf(full) : null
    if (guess) Object.assign(full, { category: guess.type, subcategory: guess.kind })
    refuse(itemProblems(full))
    const now = new Date().toISOString()
    const id = randomUUID()
    this.insert('items', { id, tripId, ...only(full, ITEM_KEYS), title: full.title.trim(), ...origin, createdAt: now, updatedAt: now })
    this.settleStay(id, planId)
    return this.item(id)
  }

  changeItem(id: string, changes: Partial<ItemFields>): void {
    const old = this.item(id)
    const { stopId, tickets: _, ...next } = settle({ ...old, ...changes })
    // A pin belongs to the place it was found for. Another place, or another name for a pin that the app found, is looked up again.
    const same = (a: 'lat' | 'endLat', b: 'lon' | 'endLon'): boolean => next[a] === old[a] && next[b] === old[b]
    const travels = TRAVEL_KINDS.includes(next.kind)
    if (same('lat', 'lon') && (next.place.trim() !== old.place.trim() || (!travels && next.pin === 'found' && next.title.trim() !== old.title.trim()) || travels !== TRAVEL_KINDS.includes(old.kind))) {
      Object.assign(next, { lat: null, lon: null, pin: '' })
    }
    if (same('endLat', 'endLon') && next.endPlace.trim() !== old.endPlace.trim()) Object.assign(next, { endLat: null, endLon: null })
    refuse(itemProblems(next))
    this.update('items', id, { ...only(next, ITEM_KEYS), behind: next.startDate === old.startDate ? old.behind : null, near: next.startTime ? null : old.near, updatedAt: new Date().toISOString() })
    if (stopId && next.kind !== 'stay') this.update('items', id, { stopId: null })
    this.settleStay(id)
  }

  /** Puts things without a time on another spot in the calendar. Only another day counts as an edit. */
  placeItems(placings: Placing[]): void {
    this.transaction(() => {
      for (const { id, startDate, endDate, behind, near } of placings) {
        const old = this.item(id)
        if (old.startTime || (behind && this.item(behind).tripId !== old.tripId)) throw new UserError('Only things without a time can be moved in a day.')
        if (near !== null && !isTime(near)) throw new UserError('That is not an hour of the day.')
        refuse(itemProblems({ ...old, startDate, endDate }))
        this.update('items', id, { startDate, endDate, behind, near, ...(startDate === old.startDate ? {} : { updatedAt: new Date().toISOString() }) })
      }
    })
  }

  /** Remembers what was found out about where a plan is. That is not an edit, so taking back an AI file still removes it. */
  foundItem(id: string, found: Partial<Pick<ItemFields, 'lat' | 'lon' | 'endLat' | 'endLon' | 'pin' | 'category' | 'subcategory'>>): void {
    refuse(itemProblems({ ...this.item(id), ...found }))
    this.update('items', id, only(found, ITEM_KEYS))
  }

  removeItem(id: string): void {
    this.item(id)
    this.update('items', id, { deletedAt: new Date().toISOString() })
  }

  /** Brings back something that was just removed. */
  restore(target: Removable, id: string): void {
    this.update(TABLES[target], id, { deletedAt: null })
    if (target === 'item') this.settleStay(id)
  }

  // ---------- the map ----------

  addSpot(tripId: string, fields: SpotFields, trail: Trail | null = null, origin: Origin = YOU): Spot {
    this.trip(tripId)
    refuse(spotProblems(fields))
    const now = new Date().toISOString()
    const id = randomUUID()
    this.insert('spots', {
      id, tripId, ...only(fields, SPOT_KEYS), name: fields.name.trim(), trail: trail && JSON.stringify(trail), ...origin, createdAt: now, updatedAt: now
    })
    return this.spot(id)
  }

  changeSpot(id: string, changes: Partial<SpotFields>): void {
    const next = { ...this.spot(id), ...changes }
    refuse(spotProblems(next))
    this.update('spots', id, { ...only(next, SPOT_KEYS), name: next.name.trim(), updatedAt: new Date().toISOString() })
  }

  setTrail(id: string, trail: Trail | null): void {
    this.spot(id)
    this.update('spots', id, { trail: trail && JSON.stringify(trail), updatedAt: new Date().toISOString() })
  }

  removeSpot(id: string): void {
    this.spot(id)
    this.update('spots', id, { deletedAt: new Date().toISOString() })
  }

  /** Remembers which item in the calendar a place on the map belongs to. */
  linkSpot(id: string, itemId: string): void {
    const spot = this.spot(id)
    if (this.item(itemId).tripId !== spot.tripId) throw new UserError('That belongs to another trip.')
    this.update('spots', id, { itemId, updatedAt: new Date().toISOString() })
  }

  /** Remembers where a place that the trip goes through is on the map. */
  setPlace(tripId: string, name: string, at: Point, source: 'you' | 'found' = 'you'): void {
    this.trip(tripId)
    refuse(spotProblems({ name, type: 'nature', kind: 'Other', note: '', link: '', lat: at.lat, lon: at.lon }))
    const old = this.places().filter((p) => p.tripId === tripId && same(p.name, name))
    for (const p of old) this.db.prepare('DELETE FROM places WHERE tripId = ? AND name = ?').run(tripId, p.name)
    this.insert('places', { tripId, name: name.trim(), lat: at.lat, lon: at.lon, source })
  }

  /** A way over the map that was found before. */
  path(key: string): Path | undefined {
    const found = this.all<{ data: string }>('SELECT data FROM paths WHERE key = ?', key)[0]
    return found && JSON.parse(found.data) as Path
  }

  keepPath(key: string, path: Path): void {
    this.db.prepare('INSERT OR REPLACE INTO paths (key, data) VALUES (?, ?)').run(key, JSON.stringify(path))
  }

  // ---------- transport ----------

  saveTransport(tripId: string, transport: Transport): void {
    this.trip(tripId)
    refuse(transportProblems(transport))
    this.savePiece('transport', tripId, transport)
  }

  private savePiece(table: 'transport' | 'memories', tripId: string, data: object): void {
    this.db.prepare(`INSERT OR REPLACE INTO ${table} (tripId, data) VALUES (?, ?)`).run(tripId, JSON.stringify(data))
  }

  /** Puts a part of the way or a rental car in the calendar as booked. One that was booked before gets its old entry back, with its tickets. */
  bookTransport(tripId: string, id: string, fields: Partial<ItemFields>): string {
    return this.transaction(() => {
      const transport = this.transport(tripId)
      const what = [...transport.legs, ...transport.rentals].find((x) => x.id === id)
      if (!what) throw new UserError('That is no longer in the trip.')
      const before = what.itemId && this.all<{ id: string }>('SELECT id FROM items WHERE id = ? AND tripId = ?', what.itemId, tripId)[0]
      if (before) {
        this.update('items', before.id, { deletedAt: null })
        this.changeItem(before.id, { ...fields, booked: true })
        return before.id
      }
      what.itemId = this.addItem(tripId, { ...fields, booked: true }).id
      this.saveTransport(tripId, transport)
      return what.itemId
    })
  }

  /** Takes it out of the calendar again. What was changed there about the time and price is kept. */
  unbookTransport(tripId: string, id: string): void {
    this.transaction(() => {
      const transport = this.transport(tripId)
      const leg = transport.legs.find((l) => l.id === id)
      const itemId = (leg ?? transport.rentals.find((r) => r.id === id))?.itemId
      const item = this.items().find((i) => i.id === itemId)
      if (!item) return
      if (leg) {
        Object.assign(leg, { startTime: item.startTime, endTime: item.endTime, price: item.price, currency: item.currency, basis: item.basis === 'total' ? 'total' : 'person', link: item.link })
        this.saveTransport(tripId, transport)
      }
      this.removeItem(item.id)
    })
  }

  // ---------- memories ----------

  saveMemories(tripId: string, memories: Memories): void {
    this.trip(tripId)
    refuse(memoryProblems(memories))
    this.savePiece('memories', tripId, memories)
  }

  /**
   * Deletes what was removed more than 30 days ago and can't be brought back anymore, and all but the last few safety
   * copies. Runs at the start, before the files that nothing uses anymore go.
   */
  clearOld(now = new Date()): void {
    this.transaction(() => this.clearRemoved(new Date(now.getTime() - KEPT_DAYS * 86_400_000).toISOString()))
    this.dropCopies('before-update', /^trips \d{4}-\d\d-\d\dT[\dZ-]+ v\d+\.db$/)
    this.dropCopies('before-restore', /^Travel planner backup \d{4}-\d\d-\d\d \d{6}$/)
  }

  /** The names hold the date and time, so the last ones by name are the newest. Anything else in the folder stays. */
  private dropCopies(sub: string, name: RegExp): void {
    const folder = join(this.folder, sub)
    if (!existsSync(folder)) return
    for (const old of readdirSync(folder).filter((f) => name.test(f)).sort().slice(0, -COPIES)) rmSync(join(folder, old), { recursive: true, force: true })
  }

  private clearRemoved(before: string): void {
    const run = (sql: string, ...values: SQLInputValue[]): void => { this.db.prepare(sql).run(...values) }
    const old = 'deletedAt IS NOT NULL AND deletedAt < ?'
    const ids = (sql: string, ...values: SQLInputValue[]): string[] => this.all<{ id: string }>(sql, ...values).map((r) => r.id)
    const trips = ids(`SELECT id FROM trips WHERE ${old}`, before)
    // The transport tab gives something that was booked before its old entry back, with its tickets.
    const known = new Set(Object.values(this.pieces<Transport>('transport')).flatMap((t) => [...t.legs, ...t.rentals].flatMap((x) => x.itemId ?? [])))
    const items = [
      ...ids(`SELECT id FROM items WHERE ${old}`, before).filter((id) => !known.has(id)),
      // Stays to compare are never removed themselves, but go away with their stop or plan. A booked one stays.
      ...ids(`SELECT items.id FROM items JOIN stops ON stops.id = items.stopId JOIN plans ON plans.id = stops.planId
        WHERE items.booked = 0 AND items.deletedAt IS NULL AND (stops.deletedAt < ? OR plans.deletedAt < ?)`, before, before),
      ...trips.flatMap((id) => ids('SELECT id FROM items WHERE tripId = ?', id))
    ]
    for (const id of new Set(items)) {
      // What was dragged behind it stands behind the thing before it now.
      run('UPDATE items SET behind = (SELECT behind FROM items WHERE id = ?) WHERE behind = ?', id, id)
      run('UPDATE spots SET itemId = NULL WHERE itemId = ?', id)
      run('UPDATE stops SET pickedId = NULL WHERE pickedId = ?', id)
      run('DELETE FROM tickets WHERE itemId = ?', id)
      run('DELETE FROM proposals WHERE targetId = ?', id)
      run('DELETE FROM items WHERE id = ?', id)
    }
    for (const id of ids(`SELECT id FROM spots WHERE ${old}`, before)) {
      run('DELETE FROM proposals WHERE targetId = ?', id)
      run('DELETE FROM spots WHERE id = ?', id)
    }
    const plans = ids(`SELECT id FROM plans WHERE ${old}`, before)
    const stops = [...ids(`SELECT id FROM stops WHERE ${old}`, before), ...plans.flatMap((id) => ids('SELECT id FROM stops WHERE planId = ?', id))]
    for (const id of new Set(stops)) {
      run('UPDATE items SET stopId = NULL WHERE stopId = ?', id)
      run('DELETE FROM stops WHERE id = ?', id)
    }
    for (const id of plans) run('DELETE FROM plans WHERE id = ?', id)
    for (const id of trips) {
      run('DELETE FROM stops WHERE planId IN (SELECT id FROM plans WHERE tripId = ?)', id)
      for (const table of ['plans', 'spots', 'places', 'transport', 'memories']) run(`DELETE FROM ${table} WHERE tripId = ?`, id)
      run('DELETE FROM proposals WHERE targetId = ?', id)
      run('DELETE FROM trips WHERE id = ?', id)
    }
  }

  /** Deletes photos and tickets that nothing uses anymore. Taking one off leaves its file, so that can be undone until the next start. */
  sweepFiles(): void {
    const used = new Set(this.all<{ data: string }>('SELECT data FROM memories').flatMap((r) => (JSON.parse(r.data) as Memories).places.flatMap((p): Photo[] => p.photos)))
    const covers = new Set(this.all<{ cover: string }>('SELECT cover FROM trips').map((t) => t.cover))
    const tickets = new Set(this.all<{ file: string }>('SELECT file FROM tickets').map((t) => t.file))
    const sweep = (sub: string, keep: (file: string) => boolean): void => {
      for (const file of readdirSync(join(this.folder, sub))) if (!keep(file)) rmSync(join(this.folder, sub, file), { force: true })
    }
    sweep('photos', (file) => used.has('file:' + file))
    sweep('covers', (file) => covers.has('file:' + file))
    sweep('tickets', (file) => tickets.has(file))
  }

  // ---------- comparing stays ----------

  /**
   * Keeps every stay that is not booked in a stop with the same days, because
   * that is where stays are compared. Makes the stop when there is none yet.
   */
  private settleStay(id: string, planId?: string): void {
    // Its stop or plan may have been removed while the stay was booked.
    this.db.prepare(
      `UPDATE items SET stopId = NULL WHERE id = ? AND booked = 0 AND stopId NOT IN
         (SELECT stops.id FROM stops JOIN plans ON plans.id = stops.planId WHERE stops.deletedAt IS NULL AND plans.deletedAt IS NULL)`
    ).run(id)
    const stay = this.item(id)
    if (stay.kind !== 'stay' || stay.booked) return
    if (!stay.startDate || !stay.endDate) {
      this.update('items', id, { stopId: null })
      return
    }
    const plans = this.plans().filter((p) => p.tripId === stay.tripId)
    const now = plans.flatMap((p) => p.stops).find((s) => s.id === stay.stopId)
    const plan = plans.find((p) => p.id === (planId ?? now?.planId)) ?? plans[0]
    const fits = (s: Stop): boolean =>
      s.startDate === stay.startDate && s.endDate === stay.endDate && (!s.place.trim() || !stay.place.trim() || same(s.place, stay.place))
    const stop = (now && fits(now) ? now : plan?.stops.find(fits)) ?? null
    const stopId = stop?.id ?? this.insertStop(plan?.id ?? this.insertPlan(stay.tripId), {
      place: stay.place, startDate: stay.startDate, endDate: stay.endDate, lodging: now?.lodging ?? 'room'
    }, stay.batchId)
    if (stop && !stop.place.trim() && stay.place.trim()) this.update('stops', stop.id, { place: stay.place })
    this.update('items', id, { stopId, place: stay.place.trim() ? stay.place : (stop?.place ?? '') })
  }

  private insertPlan(tripId: string, fresh = false): string {
    const id = randomUUID()
    this.insert('plans', { id, tripId, fresh: Number(fresh), createdAt: new Date().toISOString() })
    return id
  }

  private insertStop(planId: string, fields: StopFields, batchId: string | null = null): string {
    refuse(stopProblems(fields))
    const id = randomUUID()
    this.insert('stops', { id, planId, ...only(fields, STOP_KEYS), batchId, createdAt: new Date().toISOString() })
    return id
  }

  private stop(id: string): Stop {
    const found = this.plans().flatMap((p) => p.stops).find((s) => s.id === id)
    if (!found) throw new UserError('That stop is no longer in the plan.')
    return found
  }

  /**
   * Starts an empty plan with every night free, or a copy of another. Stays are booked once, so a copy counts with
   * the same booked ones instead of holding its own.
   */
  addPlan(tripId: string, copyOf: string | null = null): string {
    this.trip(tripId)
    const plans = this.plans().filter((p) => p.tripId === tripId)
    if (plans.length >= MAX_PLANS) throw new UserError(`A trip can have ${MAX_PLANS} plans. Remove one first.`)
    return this.transaction(() => {
      const from = plans.find((p) => p.id === copyOf)
      const id = this.insertPlan(tripId, from ? from.fresh : true)
      const items = this.items()
      for (const stop of from?.stops ?? []) {
        const stays = items.filter((i) => i.stopId === stop.id)
        // The copy of a fresh plan would not know a stay that was booked in the first one, so it gets the stop to plan again.
        if (stays.some((i) => i.booked) && !from!.fresh) continue
        const stopId = this.insertStop(id, stop)
        for (const stay of stays) {
          const now = new Date().toISOString()
          const copy = randomUUID()
          this.insert('items', { id: copy, tripId, ...only(stay, ITEM_KEYS), booked: 0, stopId, source: stay.source, createdAt: now, updatedAt: now })
          if (stop.pickedId === stay.id) this.update('stops', stopId, { pickedId: copy })
        }
      }
      return id
    })
  }

  /** Counts the stays that are booked elsewhere into a plan, or leaves them out again. */
  setPlanFresh(id: string, fresh: boolean): void {
    if (!this.plans().some((p) => p.id === id)) throw new UserError('That plan is no longer here.')
    this.update('plans', id, { fresh: Number(fresh) })
  }

  removePlan(id: string): void {
    const plan = this.plans().find((p) => p.id === id)
    if (!plan) return
    if (this.plans().filter((p) => p.tripId === plan.tripId).length < 2) throw new UserError('A trip keeps at least one plan.')
    this.update('plans', id, { deletedAt: new Date().toISOString() })
  }

  addStop(planId: string, fields: StopFields): string {
    if (!this.plans().some((p) => p.id === planId)) throw new UserError('That plan is no longer here.')
    return this.insertStop(planId, fields)
  }

  changeStops(changes: { id: string; set: Partial<StopFields> }[]): void {
    this.transaction(() => {
      for (const { id, set } of changes) {
        const old = this.stop(id)
        const next = { ...old, ...set }
        refuse(stopProblems(next))
        this.update('stops', id, only(next, STOP_KEYS))
        for (const stay of this.items().filter((i) => i.stopId === id && !i.booked)) {
          const place = !stay.place.trim() || same(stay.place, old.place) ? next.place : stay.place
          this.update('items', stay.id, { startDate: next.startDate, endDate: next.endDate, place, updatedAt: new Date().toISOString() })
        }
      }
    })
  }

  removeStop(id: string): void {
    this.stop(id)
    this.update('stops', id, { deletedAt: new Date().toISOString() })
  }

  pickStay(stopId: string, itemId: string | null): void {
    this.stop(stopId)
    if (itemId && this.item(itemId).stopId !== stopId) throw new UserError('That stay belongs to another stop.')
    this.update('stops', stopId, { pickedId: itemId })
  }

  addOption(stopId: string, fields: Partial<ItemFields>): Item {
    const { planId, place, startDate, endDate } = this.stop(stopId)
    const { tripId } = this.plans().find((p) => p.id === planId)!
    const full = settle({ ...blankItem('stay'), ...fields, kind: 'stay', booked: false, place, startDate, endDate })
    refuse(itemProblems(full))
    const now = new Date().toISOString()
    const id = randomUUID()
    this.insert('items', { id, tripId, stopId, ...only(full, ITEM_KEYS), title: full.title.trim(), ...YOU, createdAt: now, updatedAt: now })
    return this.item(id)
  }

  // ---------- files ----------

  addTicket(itemId: string, source: string, name: string): void {
    this.item(itemId)
    const id = randomUUID()
    const file = id + extname(name).toLowerCase()
    copyFileSync(source, join(this.folder, 'tickets', file))
    this.insert('tickets', { id, itemId, name, file })
    this.update('items', itemId, { updatedAt: new Date().toISOString() })
  }

  ticketFile(id: string): string {
    const found = this.all<{ file: string }>('SELECT file FROM tickets WHERE id = ?', id)[0]
    const path = found && join(this.folder, 'tickets', found.file)
    if (!path || !existsSync(path)) throw new UserError('That ticket file is missing from the data folder.')
    return path
  }

  /** Takes a ticket off. Its file stays until the next start, so it can be put back. */
  removeTicket(id: string): void {
    const found = this.all<Row>('SELECT rowid, id, itemId, name, file FROM tickets WHERE id = ?', id)[0]
    if (!found) return
    this.detached.set(id, found)
    this.db.prepare('DELETE FROM tickets WHERE id = ?').run(id)
  }

  restoreTicket(id: string): void {
    const found = this.detached.get(id)
    if (!found) throw new UserError('That ticket is no longer here.')
    this.insert('tickets', found)
    this.detached.delete(id)
  }

  setCover(tripId: string, cover: string): void {
    this.trip(tripId)
    this.update('trips', tripId, { cover, updatedAt: new Date().toISOString() })
  }

  changeSettings(changes: Partial<Settings>): void {
    for (const [key, value] of Object.entries(changes)) {
      if (!Object.hasOwn(DEFAULTS, key)) throw new UserError(`Unknown setting: ${key}`)
      this.db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value))
    }
  }

  // ---------- additions from an AI chat ----------

  addBatch(id: string, file: string, added: number): void {
    this.insert('batches', { id, file, createdAt: new Date().toISOString(), added, undone: 0 })
  }

  /** Notes how many things were added, or forgets the batch if nothing came of it. */
  closeBatch(id: string, added: number, hasProposals: boolean): void {
    if (added || hasProposals) this.update('batches', id, { added })
    else this.db.prepare('DELETE FROM batches WHERE id = ?').run(id)
  }

  addProposal(batchId: string, p: Pick<Proposal, 'action' | 'target' | 'targetId' | 'set'>): void {
    this.insert('proposals', {
      id: randomUUID(), batchId, createdAt: new Date().toISOString(),
      action: p.action, target: p.target, targetId: p.targetId, changes: JSON.stringify(p.set)
    })
  }

  decideProposal(id: string, approve: boolean): void {
    const p = this.proposals().find((x) => x.id === id)
    if (!p) throw new UserError('That suggestion has already been handled.')
    this.transaction(() => {
      if (approve) {
        if (p.action === 'remove') p.target === 'trip' ? this.removeTrip(p.targetId) : p.target === 'spot' ? this.removeSpot(p.targetId) : this.removeItem(p.targetId)
        else if (p.target === 'spot') this.changeSpot(p.targetId, p.set)
        else if (p.target === 'trip') this.changeTrip(p.targetId, p.set)
        else this.changeItem(p.targetId, p.set)
      }
      this.db.prepare('DELETE FROM proposals WHERE id = ?').run(id)
    })
  }

  /**
   * Takes back everything one AI file added. Anything edited since then is
   * kept, because it holds the person's own work. Returns how many were kept.
   */
  undoBatch(id: string): number {
    return this.transaction(() => {
      const now = new Date().toISOString()
      const untouched = `batchId = ? AND deletedAt IS NULL AND updatedAt = createdAt`
      this.db.prepare(`UPDATE items SET deletedAt = ? WHERE ${untouched}`).run(now, id)
      this.db.prepare(`UPDATE spots SET deletedAt = ? WHERE ${untouched}`).run(now, id)
      this.db.prepare(
        `UPDATE stops SET deletedAt = ? WHERE batchId = ? AND deletedAt IS NULL
         AND NOT EXISTS (SELECT 1 FROM items WHERE items.stopId = stops.id AND items.deletedAt IS NULL)`
      ).run(now, id)
      this.db.prepare(
        `UPDATE trips SET deletedAt = ? WHERE ${untouched}
         AND NOT EXISTS (SELECT 1 FROM items WHERE items.tripId = trips.id AND items.deletedAt IS NULL)
         AND NOT EXISTS (SELECT 1 FROM spots WHERE spots.tripId = trips.id AND spots.deletedAt IS NULL)`
      ).run(now, id)
      this.db.prepare('DELETE FROM proposals WHERE batchId = ?').run(id)
      for (const [tripId, t] of Object.entries(this.pieces<Transport>('transport'))) {
        const goes = (r: Transport['rentals'][number], offer: { id: string; batchId: string | null }): boolean => offer.batchId === id && r.pickedId !== offer.id
        if (t.rentals.some((r) => r.offers.some((o) => goes(r, o)))) this.savePiece('transport', tripId, { ...t, rentals: t.rentals.map((r) => ({ ...r, offers: r.offers.filter((o) => !goes(r, o)) })) })
      }
      this.update('batches', id, { undone: 1 })
      const left = (table: string): number =>
        this.all<{ n: number }>(`SELECT count(*) AS n FROM ${table} WHERE batchId = ? AND deletedAt IS NULL`, id)[0]!.n
      return left('items') + left('spots') + left('trips')
    })
  }

  /** Writes a complete copy of the database, safe to do while the app is running. */
  copyDatabase(to: string): void {
    this.db.prepare('VACUUM INTO ?').run(to)
  }
}

function refuse(list: string[]): void {
  if (list.length) throw new UserError(list.map((p) => p + '.').join(' '))
}
