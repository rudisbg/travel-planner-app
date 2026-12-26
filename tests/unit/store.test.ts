import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AiFolder } from '../../src/main/aifolder'
import { backUp, restoreBackup } from '../../src/main/backup'
import { Store } from '../../src/main/store'
import { toCalendarFile } from '../../src/shared/ics'
import type { TripFields } from '../../src/shared/types'

const TRIP: TripFields = {
  name: 'Sample trip', startDate: '2027-06-12', endDate: '2027-06-19', destinations: 'Lakes', people: 4, timeZone: 'Europe/Vienna', notes: ''
}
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

  it('keeps ticket files with their item', () => {
    const item = store.addItem(store.addTrip(TRIP).id, { title: 'Flight' })
    const pdf = join(root, 'my ticket.PDF')
    writeFileSync(pdf, 'ticket')
    store.addTicket(item.id, pdf, 'my ticket.PDF')
    const ticket = store.items()[0]!.tickets[0]!
    expect(ticket.name).toBe('my ticket.PDF')
    expect(readFileSync(store.ticketFile(ticket.id), 'utf8')).toBe('ticket')
    store.removeTicket(ticket.id)
    expect(readdirSync(join(store.folder, 'tickets'))).toEqual([])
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
    store.changeSettings({ time24: false })
    restoreBackup(store, folder)
    expect(store.trips().map((t) => t.name)).toEqual(['Sample trip'])
    expect(readFileSync(store.ticketFile(store.items()[0]!.tickets[0]!.id), 'utf8')).toBe('ticket')
    expect(store.settings().time24).toBe(false)
    expect(readdirSync(join(store.folder, 'before-restore'))).toHaveLength(1)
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
    expect(result).toEqual({ added: 4, waiting: 0, problems: 0 })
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
