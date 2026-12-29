import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { stayCost, summarise } from '../shared/costs'
import { rangeLabel } from '../shared/dates'
import type { Rates } from '../shared/money'
import { nightBlocks, outsideTrip } from '../shared/plan'
import { stretches } from '../shared/places'
import { newKind, sameName as same, type SpotFields } from '../shared/spots'
import { MAX_PLANS, planLetter } from '../shared/stays'
import { TAP, blankOffer, blankRental, extrasOf, openRentals, partsOf, rentalSpan, timingOf, wayName, type Offer, type Part, type Transport } from '../shared/transport'
import { SHARED_KINDS, type Item, type ItemFields, type Kind, type Plan, type Spot, type Trip, type TripFields } from '../shared/types'
import { ITEM_CHECKS, OFFER_CHECKS, SPOT_CHECKS, TRIP_CHECKS, blankItem, itemProblems, pick, problems, spotProblems, tripProblems } from '../shared/validate'
import guide from './ai-guide.md?raw'
import { knownZone } from './geo'
import type { Store } from './store'

const MAX_BYTES = 2_000_000
const COPY_NAME = /--[0-9a-f]{8}\.json$/

export interface ImportResult {
  added: number
  waiting: number
  problems: number
}

interface Report {
  file: string
  added: { id: string; title: string }[]
  waitingForApproval: string[]
  skipped: string[]
  problems: { entry: string; problem: string }[]
}

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const systemZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone

/**
 * The folder an AI chat can read and write. It gets a guide and readable
 * copies of the trips, and it leaves files in "inbox". The database itself
 * stays out of its reach.
 */
export class AiFolder {
  /** Size and time of inbox files at the last look, to skip files still being written. */
  private seen = new Map<string, string>()

  constructor(private store: Store, readonly folder: string) {}

  private at(...parts: string[]): string {
    return join(this.folder, ...parts)
  }

  /** Writes the guide and a fresh copy of every trip. */
  write(): void {
    for (const sub of ['trips', 'inbox', 'results', 'done']) mkdirSync(this.at(sub), { recursive: true })
    writeFileSync(this.at('READ ME FIRST.md'), guide)
    writeFileSync(this.at('CLAUDE.md'), 'Read "READ ME FIRST.md" in this folder before doing anything here.\n')
    const items = this.store.items()
    const plans = this.store.plans()
    const spots = this.store.spots()
    const { aiShareReferences: share, rates } = this.store.settings()
    const names = new Set<string>()
    for (const trip of this.store.trips()) {
      const slug = trip.name.normalize('NFKD').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 40) || 'trip'
      const name = `${slug}--${trip.id.slice(0, 8)}.json`
      names.add(name)
      writeFileSync(this.at('trips', name), JSON.stringify(readable(trip, ...([items, plans, spots].map((list) => list.filter((x) => x.tripId === trip.id)) as [Item[], Plan[], Spot[]]), this.store.transport(trip.id), share, rates), null, 2) + '\n')
    }
    for (const old of readdirSync(this.at('trips'))) {
      if (COPY_NAME.test(old) && !names.has(old)) rmSync(this.at('trips', old), { force: true })
    }
  }

  /** Takes in every finished file from the inbox. Call it every few seconds. */
  scan(): ImportResult | null {
    const inbox = this.at('inbox')
    if (!existsSync(inbox)) return null
    const total: ImportResult = { added: 0, waiting: 0, problems: 0 }
    let any = false
    const now = new Map<string, string>()
    for (const file of readdirSync(inbox)) {
      if (!file.toLowerCase().endsWith('.json')) continue
      const info = lstatSync(this.at('inbox', file), { throwIfNoEntry: false })
      if (!info?.isFile()) continue
      const state = `${info.size} ${info.mtimeMs}`
      if (this.seen.get(file) !== state) { now.set(file, state); continue }
      const report = info.size > MAX_BYTES ? failed(file, 'The file is larger than 2 MB. Split it up') : this.read(file)
      this.finish(file, report)
      any = true
      total.added += report.added.length
      total.waiting += report.waitingForApproval.length
      total.problems += report.problems.length
    }
    this.seen = now
    return any ? total : null
  }

  private read(file: string): Report {
    let data: unknown
    try {
      data = JSON.parse(readFileSync(this.at('inbox', file), 'utf8').replace(/^\uFEFF/, ''))
    } catch (error) {
      return failed(file, `This is not valid JSON: ${(error as Error).message}`)
    }
    if (!isObject(data)) return failed(file, 'The file must hold one object with "add", "change" or "remove"')
    const report: Report = { file, added: [], waitingForApproval: [], skipped: [], problems: [] }
    for (const key of Object.keys(data)) {
      if (!['add', 'change', 'remove'].includes(key)) report.problems.push({ entry: key, problem: 'Only "add", "change" and "remove" are understood' })
      else if (!Array.isArray(data[key])) report.problems.push({ entry: key, problem: 'must be a list' })
    }
    const list = (key: string): unknown[] => (Array.isArray(data[key]) ? (data[key] as unknown[]) : [])
    this.store.transaction(() => {
      const batch = randomUUID()
      this.store.addBatch(batch, file, 0)
      list('add').forEach((entry, i) => this.attempt(report, `add[${i}]`, entry, (e) => this.add(e, batch, report)))
      list('change').forEach((entry, i) => this.attempt(report, `change[${i}]`, entry, (e) => this.propose('change', e, batch, report)))
      list('remove').forEach((entry, i) => this.attempt(report, `remove[${i}]`, entry, (e) => this.propose('remove', e, batch, report)))
      this.store.closeBatch(batch, report.added.length, report.waitingForApproval.length > 0)
    })
    return report
  }

  private attempt(report: Report, where: string, entry: unknown, work: (entry: Json) => void): void {
    try {
      if (!isObject(entry)) throw new Error('must be an object')
      work(entry)
    } catch (error) {
      const label = isObject(entry) ? (entry.title ?? entry.name ?? entry.id) : null
      report.problems.push({ entry: typeof label === 'string' ? `${where} "${label.slice(0, 80)}"` : where, problem: (error as Error).message })
    }
  }

  private add(entry: Json, batchId: string, report: Report): void {
    const { type, trip: tripRef, plan: letter, ...fields } = entry
    const origin = { source: 'ai', batchId } as const
    if (type === 'trip') {
      const full = { destinations: '', people: 1, timeZone: '', notes: '', ...fields } as unknown as TripFields
      full.timeZone ||= knownZone(String(full.name), String(full.destinations))?.zone ?? systemZone()
      fail([...problems(TRIP_CHECKS, fields), ...missing(fields, ['name', 'startDate', 'endDate'])])
      fail(tripProblems(full))
      if (this.store.trips().some((t) => same(t.name, full.name) && t.startDate === full.startDate)) {
        report.skipped.push(`${full.name}: this trip is already in the app`)
        return
      }
      const made = this.store.addTrip(full, origin)
      report.added.push({ id: made.id, title: made.name })
      return
    }
    if (type === 'spot') {
      fail(missing(fields, ['name', 'category', 'kind', 'lat', 'lon']))
      const full = { note: '', link: '', ...asSpot(fields) } as unknown as SpotFields
      fail([...problems(SPOT_CHECKS, asSpot(fields)), ...spotProblems(full)])
      const { id: tripId, name: tripName } = this.findTrip(tripRef)
      const twin = this.store.spots().find((s) => s.tripId === tripId && same(s.name, full.name))
      if (twin) {
        report.skipped.push(`${full.name}: already on the map of ${tripName}, with id ${twin.id}`)
        return
      }
      const made = this.store.addSpot(tripId, full, null, origin)
      report.added.push({ id: made.id, title: made.name })
      return
    }
    if (type === 'rentalCar') {
      fail([...problems(OFFER_CHECKS, fields), ...missing(fields, ['company'])])
      const { id: tripId, name: tripName } = this.findTrip(tripRef)
      const transport = this.store.transport(tripId)
      const rental = openRentals(transport, this.store.items())[0] ?? blankRental(randomUUID())
      const offer: Offer = { ...blankOffer('EUR'), ...fields, id: randomUUID(), batchId }
      const twin = rental.offers.find((o) => same(o.company, offer.company) && o.size === offer.size && o.automatic === offer.automatic && o.price === offer.price)
      if (twin) {
        report.skipped.push(`${offer.company}: already with the rental cars of ${tripName}`)
        return
      }
      const next = { ...rental, offers: [...rental.offers, offer] }
      this.store.saveTransport(tripId, { ...transport, rentals: transport.rentals.includes(rental) ? transport.rentals.map((r) => (r === rental ? next : r)) : [...transport.rentals, next] })
      report.added.push({ id: offer.id, title: offer.company })
      return
    }
    if (type !== 'item') throw new Error('"type" must be "trip", "item", "spot" or "rentalCar"')
    fail([...problems(ITEM_CHECKS, fields), ...missing(fields, ['kind', 'title']), ...perPersonOnly(fields.kind, fields)])
    const trip = this.findTrip(tripRef)
    const full = { ...blankItem(fields.kind as Kind), ...fields } as ItemFields
    fail(itemProblems(full))
    if (outsideTrip(trip, full as Item)) {
      throw new Error(`The dates are outside the trip, which runs from ${rangeLabel(trip.startDate, trip.endDate)}`)
    }
    const plans = this.store.plans().filter((p) => p.tripId === trip.id)
    const option = full.kind === 'stay' && !full.booked
    if (letter !== undefined && !option) throw new Error('"plan" is only for a stay that is not booked')
    const at = letter === undefined ? 0 : plans.findIndex((_, i) => planLetter(i) === String(letter).toUpperCase())
    const isNext = letter !== undefined && at < 0 && plans.length < MAX_PLANS && planLetter(plans.length) === String(letter).toUpperCase()
    if (at < 0 && !isNext) {
      const more = plans.length < MAX_PLANS ? `, or ${planLetter(plans.length)} to start a new one` : ''
      throw new Error(`"plan" must be one of ${plans.map((_, i) => planLetter(i)).join(', ')}${more}`)
    }
    const plan = plans[at]
    // The same stay can be an option in several plans.
    const twin = this.store.items().find((i) =>
      i.tripId === trip.id && i.kind === full.kind && same(i.title, full.title) && i.startDate === full.startDate && i.startTime === full.startTime
      && (!option || !i.stopId || i.booked || plan?.stops.some((s) => s.id === i.stopId)))
    if (twin) {
      report.skipped.push(`${full.title}: already in ${trip.name}, with id ${twin.id}`)
      return
    }
    const made = this.store.addItem(trip.id, full, origin, isNext ? this.store.addPlan(trip.id) : plan?.id)
    report.added.push({ id: made.id, title: made.title })
  }

  private propose(action: 'change' | 'remove', entry: Json, batchId: string, report: Report): void {
    const { id, set, ...rest } = entry
    fail(Object.keys(rest).map((k) => `"${k}" is not understood here. Put new values inside "set"`))
    const trip = this.store.trips().find((t) => t.id === id)
    const item = this.store.items().find((i) => i.id === id)
    const spot = this.store.spots().find((s) => s.id === id)
    if (typeof id !== 'string' || !(trip || item || spot)) throw new Error('No trip, item or spot has this "id". Use the ids from the files in "trips"')
    const title = trip?.name ?? item?.title ?? spot!.name
    let changes: Json = {}
    if (action === 'change') {
      if (!isObject(set) || !Object.keys(set).length) throw new Error('"set" must hold the fields to change')
      changes = set
      if (trip) {
        fail(problems(TRIP_CHECKS, set))
        fail(tripProblems({ ...(pick(trip, TRIP_CHECKS) as unknown as TripFields), ...set }))
      } else if (item) {
        fail([...problems(ITEM_CHECKS, set), ...perPersonOnly(set.kind ?? item.kind, set)])
        fail(itemProblems({ ...(pick(item, ITEM_CHECKS) as unknown as ItemFields), ...set }))
      } else {
        changes = asSpot(set)
        fail([...problems(SPOT_CHECKS, changes), ...spotProblems({ ...spot!, ...changes })])
      }
    }
    this.store.addProposal(batchId, { action, target: trip ? 'trip' : item ? 'item' : 'spot', targetId: id, set: changes })
    report.waitingForApproval.push(action === 'remove' ? `Remove ${title}` : `Change ${title}: ${Object.keys(changes).join(', ')}`)
  }

  private findTrip(ref: unknown): Trip {
    if (typeof ref !== 'string' || !ref) throw new Error('"trip" must be the id or the exact name of a trip')
    const trips = this.store.trips()
    const byId = trips.find((t) => t.id === ref)
    if (byId) return byId
    const named = trips.filter((t) => same(t.name, ref))
    if (named.length > 1) throw new Error(`Several trips are called "${ref}". Use the id instead`)
    if (!named[0]) throw new Error(`There is no trip called "${ref}". The trips are: ${trips.map((t) => t.name).join(', ') || 'none yet'}`)
    return named[0]
  }

  /** Writes what happened next to the inbox and moves the file out of it. */
  private finish(file: string, report: Report): void {
    const when = new Date().toISOString()
    mkdirSync(this.at('results'), { recursive: true })
    mkdirSync(this.at('done'), { recursive: true })
    const base = file.replace(/\.json$/i, '')
    writeFileSync(this.at('results', `${base}.result.json`), JSON.stringify({ ...report, processedAt: when }, null, 2) + '\n')
    renameSync(this.at('inbox', file), this.at('done', `${when.replace(/[:.]/g, '-')} ${file}`))
  }
}

/** In the files a spot's type is called "category", because "type" already says what an entry is. */
const asSpot = ({ category, ...fields }: Json): Json => {
  if (category === undefined) return fields
  // An AI chat may still know the kinds of an older version.
  return typeof category === 'string' && typeof fields.kind === 'string' ? { ...fields, ...newKind(category, fields.kind, String(fields.name ?? '')) } : { ...fields, type: category }
}

const failed = (file: string, problem: string): Report => ({ file, added: [], waitingForApproval: [], skipped: [], problems: [{ entry: 'file', problem }] })
const missing = (fields: Json, keys: string[]): string[] => keys.filter((k) => fields[k] === undefined).map((k) => `"${k}" is missing`)
function perPersonOnly(kind: unknown, fields: Json): string[] {
  if (kind === 'stay') return []
  const bases = SHARED_KINDS.includes(kind as Kind) ? ['person', 'total'] : ['person']
  if (fields.basis !== undefined && !bases.includes(fields.basis as string)) {
    return [bases.length > 1 ? `"basis" of a ${kind} must be "person" or "total"` : 'This is not priced for the group. Give the price for one person, and leave out "basis"']
  }
  return fields.people !== undefined && fields.people !== null ? ['"people" is only for a stay. Leave it out'] : []
}
function fail(list: string[]): void {
  if (list.length) throw new Error([...new Set(list)].join('. '))
}

const STATE: Record<Part['state'], string> = { gap: 'no transport yet', picked: 'not booked yet', booked: 'booked', sorted: 'no booking needed' }

/** What the AI sees of a trip. Booking references stay out unless they are shared in the settings. */
function readable(trip: Trip, items: Item[], plans: Plan[], spots: Spot[], transport: Transport, shareReferences: boolean, rates: Rates | null): Json {
  const euros = { currency: 'EUR', rates }
  const list = stretches(trip, items, plans[0])
  const parts = partsOf(trip, list, items, transport)
  const costs = summarise(trip, items, euros, extrasOf(trip, list, parts, transport))
  return {
    id: trip.id,
    ...pick(trip, TRIP_CHECKS),
    summary: {
      bookedCostPerPersonEuros: costs.perPerson,
      plannedCostPerPersonEuros: costs.planned,
      bookedStaysForEveryoneEuros: costs.staysTotal,
      nightsWithoutBookedStay: nightBlocks(trip, items).filter((b) => !b.stay).map((b) => ({ arrive: b.from, leave: b.to }))
    },
    stayPlans: plans.map((plan, i) => ({
      plan: planLetter(i),
      stops: plan.stops.map(({ place, startDate, endDate, lodging, pickedId }) => ({ place, startDate, endDate, lodging, pickedStayId: pickedId }))
    })),
    gettingAround: parts.map((part) => {
      const { startDate, startTime, endDate, endTime } = timingOf(part)
      return {
        from: part.from, to: part.to, by: part.way ? wayName(part) : null, state: STATE[part.state], startDate, startTime, endDate, endTime,
        ...(part.leg && part.state !== 'booked' && !part.rental ? { price: part.leg.price, currency: part.leg.currency, basis: part.leg.basis, company: part.leg.company, link: part.leg.link, note: part.leg.note } : {}),
        inCalendarAs: part.items.map((i) => i.id)
      }
    }),
    rentalCars: transport.rentals.map((rental) => {
      const span = rentalSpan(rental, parts)
      return {
        pickUp: span?.from ?? null, dropOff: span?.to ?? null, days: span?.days ?? null, notes: rental.notes, inCalendarAs: rental.itemId,
        offers: rental.offers.map(({ id, batchId, ...offer }) => ({ ...offer, picked: id === rental.pickedId, addedByAi: batchId !== null }))
      }
    }),
    cityTickets: transport.tickets.map(({ on, passes, ...ticket }) => ({
      ...ticket, passes: passes.map(({ id: _, ...pass }) => pass), days: Object.entries(on).map(([day, { pass }]) => ({ day, ticket: pass === TAP ? 'Tap as you go' : passes.find((p) => p.id === pass)?.name ?? 'Single tickets' }))
    })),
    items: items.map((item) => {
      const { reference, ...fields } = pick(item, ITEM_CHECKS) as unknown as ItemFields
      const at = plans.findIndex((p) => p.stops.some((s) => s.id === item.stopId))
      return {
        id: item.id,
        ...fields,
        ...(item.kind === 'stay' && !item.booked && at >= 0 ? { plan: planLetter(at) } : {}),
        ...(shareReferences ? { reference } : { hasReference: Boolean(reference) }),
        hasTicketFile: item.tickets.length > 0,
        addedByAi: item.source === 'ai',
        ...(item.kind === 'stay' ? { costSplit: stayCost(item, trip.people, euros) } : {})
      }
    }),
    spots: spots.map((spot) => {
      const { type, ...fields } = pick(spot, SPOT_CHECKS)
      return { id: spot.id, category: type, ...fields, trailMeters: spot.trail?.meters ?? null, inCalendarAs: spot.itemId, addedByAi: spot.source === 'ai' }
    })
  }
}
