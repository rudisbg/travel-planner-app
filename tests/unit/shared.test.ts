import { afterEach, describe, expect, it } from 'vitest'
import { personCost, stayCost, summarise } from '../../src/shared/costs'
import { fullDay, isDay, listDays, longDay, rangeLabel, readDay, writeDatesAs, zonedInstant } from '../../src/shared/dates'
import { convert, inCurrency, money, type Exchange } from '../../src/shared/money'
import { calendarPages, calendarRows, endsAtNight, entriesOn, nightBlocks, placings, todos } from '../../src/shared/plan'
import { coverage, moveStop, nextStop, openStops, planCost, searchLinks, withAirBaltic } from '../../src/shared/stays'
import type { Item, Plan, Stop, Trip } from '../../src/shared/types'

export const trip: Trip = {
  id: 't1', name: 'Sample trip', startDate: '2027-06-12', endDate: '2027-06-19', destinations: '', people: 4,
  timeZone: 'Europe/Vienna', notes: '', cover: 'preset:hills', source: 'you', batchId: null,
  createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z'
}
let n = 0
export const item = (over: Partial<Item>): Item => ({
  id: 'i' + ++n, tripId: 't1', kind: 'activity', title: 'Thing', booked: false, startDate: null, startTime: null,
  endDate: null, endTime: null, startZone: null, endZone: null, place: '', endPlace: '', info: '', reference: '',
  link: '', price: null, currency: 'EUR', basis: over.kind === 'stay' ? 'total' : 'person', people: null, deposit: null, rating: '', payment: '', category: '', subcategory: '', lat: null, lon: null, endLat: null, endLon: null, pin: '', stopId: null, behind: null, near: null, tickets: [], source: 'you', batchId: null,
  createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z', ...over
})

describe('costs', () => {
  const stay = { kind: 'stay', startDate: '2027-06-12', endDate: '2027-06-15' } as const
  it('splits a stay total by nights and people', () => {
    expect(stayCost(item({ ...stay, price: 480 }), 8)).toMatchObject({ total: 480, nights: 3, perNight: 160, perPerson: 60, perPersonNight: 20 })
  })
  it('works back from a price per person or per night', () => {
    expect(stayCost(item({ ...stay, price: 20, basis: 'person' }), 8)!.total).toBe(160)
    expect(stayCost(item({ ...stay, price: 100, basis: 'night' }), 8)!.total).toBe(300)
  })
  it('lets fewer people share a stay than are on the trip', () => {
    expect(stayCost(item({ ...stay, price: 60, people: 3 }), 8)!.perPerson).toBe(20)
  })
  it('leaves everything else as it was typed, for one person', () => {
    expect(personCost(item({ kind: 'flight', price: 95 }), 8)).toEqual({ amount: 95, currency: 'EUR' })
    expect(stayCost(item({ kind: 'flight', price: 95 }), 8)).toBeNull()
  })
  it('splits a car or a ticket for the group, and nothing else', () => {
    expect(personCost(item({ kind: 'car', price: 200, basis: 'total' }), 4)!.amount).toBe(50)
    expect(personCost(item({ kind: 'train', price: 60, basis: 'total' }), 4)!.amount).toBe(15)
  })
  it('adds up what one person pays for what is booked', () => {
    const items = [
      item({ kind: 'stay', booked: true, price: 400, startDate: '2027-06-12', endDate: '2027-06-14' }),
      item({ kind: 'stay', price: 999, startDate: '2027-06-14', endDate: '2027-06-16' }),
      item({ kind: 'flight', booked: true, price: 90 }),
      item({ price: 30 })
    ]
    expect(summarise(trip, items)).toEqual({
      rows: [{ category: 'Stays', perPerson: 100 }, { category: 'Flights', perPerson: 90 }], perPerson: 190, planned: 30, staysTotal: 400, unknown: 0
    })
  })
})

describe('currencies', () => {
  const rates = { day: '2027-06-11', fetched: '2027-06-11T16:00:00.000Z', perEuro: { USD: 1.25, JPY: 160 } }
  const dollars: Exchange = { currency: 'USD', rates }
  it('writes amounts', () => {
    expect(money(1960, 'EUR')).toBe('€1\u00a0960')
    expect(money(60.625, 'EUR')).toBe('€60,63')
    expect(money(12.5, 'EUR')).toBe('€12,50')
    expect(money(12000.4, 'JPY')).toBe('JP¥12\u00a0000')
  })
  it('converts through the euro, both ways', () => {
    expect(convert(100, 'EUR', 'USD', rates)).toBe(125)
    expect(convert(1600, 'JPY', 'EUR', rates)).toBe(10)
    expect(convert(1600, 'JPY', 'USD', rates)).toBe(12.5)
    expect(convert(5, 'CHF', 'CHF', null)).toBe(5)
    expect(convert(5, 'CHF', 'USD', rates)).toBeNull()
  })
  it('keeps the price as entered when there is no rate', () => {
    expect(inCurrency({ price: 50, currency: 'CHF' }, dollars)).toEqual({ price: 50, currency: 'CHF' })
    expect(inCurrency({ price: 100, currency: 'EUR' }, dollars)).toEqual({ price: 125, currency: 'USD' })
  })
  it('adds up in one currency and says what it had to leave out', () => {
    const items = [
      item({ kind: 'stay', booked: true, price: 64000, currency: 'JPY', startDate: '2027-06-12', endDate: '2027-06-14' }),
      item({ kind: 'flight', booked: true, price: 100 }), item({ kind: 'food', booked: true, price: 20, currency: 'CHF' })
    ]
    expect(summarise(trip, items, dollars)).toEqual({
      rows: [{ category: 'Stays', perPerson: 125 }, { category: 'Flights', perPerson: 125 }], perPerson: 250, planned: 0, staysTotal: 500, unknown: 1
    })
    // Splitting happens after converting, so a yen price is not rounded to whole yen first.
    expect(stayCost(item({ kind: 'stay', price: 1000, currency: 'JPY', startDate: '2027-06-12', endDate: '2027-06-13' }), 3, dollars)).toMatchObject({ total: 7.81, perPerson: 2.6 })
  })
})

describe('dates', () => {
  afterEach(() => writeDatesAs('31/12/2027'))
  it('knows real days', () => {
    expect(isDay('2027-02-29')).toBe(false)
    expect(isDay('2028-02-29')).toBe(true)
  })
  it('writes day/month/year', () => {
    expect(longDay('2027-06-02')).toBe('Wed 02/06')
    expect(rangeLabel('2026-12-28', '2027-01-03')).toBe('28/12/2026 to 03/01/2027')
    expect(rangeLabel('2027-06-12', '2027-06-12')).toBe('12/06/2027')
  })
  it('reads a typed day/month/year', () => {
    for (const typed of ['02/06/2027', '2/6/2027', '2.6.2027', ' 02-06-2027 ']) expect(readDay(typed)).toBe('2027-06-02')
    for (const typed of ['', '02/06', '02/06/202', '31/06/2027', '06/13/2027', '2027-13-02']) expect(readDay(typed)).toBeNull()
    expect(readDay('2027-06-02')).toBe('2027-06-02')
    for (const typed of ['2 june 2027', '2nd Jun 2027', 'june 2, 2027']) expect(readDay(typed), typed).toBe('2027-06-02')
    // Without a year it is the one within the trip, also over new year.
    for (const typed of ['2/6', '02.06', '2 june', 'jun 2', '2/6/27', '02/06/']) expect(readDay(typed, ['2027-05-20', '2027-06-10']), typed).toBe('2027-06-02')
    expect(readDay('2/1', ['2026-12-28', '2027-01-04'])).toBe('2027-01-02')
    expect(readDay('2', ['2027-05-20', '2027-06-10'])).toBeNull()
  })
  it('writes and reads the other formats from the settings', () => {
    writeDatesAs('12/31/2027')
    expect(longDay('2027-06-02')).toBe('Wed 06/02')
    expect(readDay('06/02/2027')).toBe('2027-06-02')
    writeDatesAs('31.12.2027')
    expect(fullDay('2027-06-02')).toBe('02.06.2027')
    expect(readDay('02.06.2027')).toBe('2027-06-02')
    writeDatesAs('2027-12-31')
    expect(rangeLabel('2027-06-02', '2027-06-04')).toBe('2027-06-02 to 2027-06-04')
  })
  it('lists days, with a range for three or more in a row', () => {
    expect(listDays(['2027-06-12'])).toBe('12/06')
    expect(listDays(['2027-06-29', '2027-06-30', '2027-07-01', '2027-07-03'])).toBe('29/06 to 01/07 and 03/07')
    expect(listDays(['2027-06-12', '2027-06-13', '2027-06-20'])).toBe('12/06, 13/06 and 20/06')
  })
  it('follows summer time', () => {
    expect(zonedInstant('2027-06-12', '10:40', 'Europe/Vienna').toISOString()).toBe('2027-06-12T08:40:00.000Z')
    expect(zonedInstant('2027-12-12', '10:40', 'Europe/Vienna').toISOString()).toBe('2027-12-12T09:40:00.000Z')
    expect(zonedInstant('2027-03-28', '03:30', 'Europe/Riga').toISOString()).toBe('2027-03-28T01:30:00.000Z')
  })
})

describe('trip plan', () => {
  const bled = item({ kind: 'stay', title: 'Guesthouse', place: 'Bled', booked: true, startDate: '2027-06-12', endDate: '2027-06-15' })
  it('finds nights without a stay', () => {
    expect(nightBlocks(trip, [bled]).map((b) => [b.from, b.to, b.stay?.place ?? null])).toEqual([
      ['2027-06-12', '2027-06-15', 'Bled'], ['2027-06-15', '2027-06-19', null]
    ])
    expect(todos(trip, [bled])[0]).toMatchObject({ title: 'Four nights without a booked stay', detail: '15/06 to 18/06, after Bled' })
  })
  it('leaves out a stay that is still being compared', () => {
    expect(nightBlocks(trip, [{ ...bled, booked: false }])).toMatchObject([{ from: '2027-06-12', to: '2027-06-19', stay: null }])
  })
  it('reminds about items outside the trip, not about tickets', () => {
    const flight = item({ kind: 'flight', title: 'Flight home', booked: true, startDate: '2027-06-19' })
    const late = item({ title: 'Museum', startDate: '2027-06-21' })
    expect(todos(trip, [bled, flight, late]).map((t) => t.title)).toEqual(['Four nights without a booked stay', 'Museum is outside the trip dates'])
  })
  it('shows a car on the day it goes back', () => {
    const car = item({ kind: 'car', title: 'Pick up the car', startDate: '2027-06-12', startTime: '12:00', endDate: '2027-06-19', endTime: '15:00' })
    expect(entriesOn([car], '2027-06-19')).toMatchObject([{ part: 'end', time: '15:00', title: 'Return the car' }])
  })
  describe('things without a time', () => {
    const day = '2027-06-14'
    const on = (title: string, startTime: string | null, over: Partial<Item> = {}): Item => item({ title, startTime, startDate: day, createdAt: `2027-01-01T00:00:${String(n % 60).padStart(2, '0')}.000Z`, ...over })
    const order = (items: Item[], d = day): string[] => entriesOn(items, d).map((e) => e.title)
    const drop = (items: Item[], what: Item, behind: Item | null | '', d = day): Item[] => {
      const changes = placings(items, what, d, behind === '' || behind === null ? behind : behind.id)
      return items.map((i) => ({ ...i, ...changes.find((c) => c.id === i.id) }))
    }
    it('puts meals where they usually are, and the rest before the evening', () => {
      const items = [on('Dinner', null), on('Shopping', null), on('Museum', '10:00'), on('Fish market lunch', null), on('Boat tour', '13:00'), on('Breakfast', null), on('Late concert', '21:00')]
      expect(order(items)).toEqual(['Breakfast', 'Museum', 'Fish market lunch', 'Boat tour', 'Shopping', 'Dinner', 'Late concert'])
      expect(order([on('Bar', '23:00'), on('Shopping', null), on('Museum', '17:30')])).toEqual(['Museum', 'Shopping', 'Bar'])
      expect(entriesOn(items, day)[0]!.time).toBeNull()
      expect(order([on('Breakfast', '11:30'), on('Museum', '10:00')])).toEqual(['Museum', 'Breakfast'])
    })
    it('keeps what was dragged behind the same thing, also when that gets another time', () => {
      const [museum, boat, lunch, shops, walk] = [on('Museum', '10:00'), on('Boat tour', '15:00'), on('Lunch', null), on('Shops', null), on('Walk', null)]
      let items = drop([museum, boat, lunch, shops, walk], lunch, boat)
      expect(order(items)).toEqual(['Museum', 'Boat tour', 'Lunch', 'Shops', 'Walk'])
      items = drop(items, walk, museum)
      items = drop(items, items[3]!, museum)
      expect(order(items)).toEqual(['Museum', 'Shops', 'Walk', 'Boat tour', 'Lunch'])
      expect(order(items.map((i) => (i.id === museum.id ? { ...i, startTime: '18:00' } : i)))).toEqual(['Boat tour', 'Lunch', 'Museum', 'Shops', 'Walk'])
      // Taking one away leaves the others where they are.
      items = drop(items, items[3]!, '')
      expect(order(items)).toEqual(['Shops', 'Museum', 'Walk', 'Boat tour', 'Lunch'])
    })
    it('moves to another day with its last day', () => {
      const [fair, museum, shops] = [on('Fair', null, { endDate: '2027-06-15' }), on('Museum', '10:00', { startDate: '2027-06-16' }), on('Shops', null)]
      const items = drop([fair, museum, shops], fair, museum, '2027-06-16')
      expect(items[0]).toMatchObject({ startDate: '2027-06-16', endDate: '2027-06-17' })
      expect(order(items)).toEqual(['Shops'])
      expect(order(items, '2027-06-16')).toEqual(['Museum', 'Fair'])
    })
    it('stands at the hour it was dragged to, also between things with a time', () => {
      const [museum, dinner, shops, walk] = [on('Museum', '10:00'), on('Dinner', null), on('Shops', null), on('Walk', null)]
      const all = [museum, dinner, shops, walk]
      const at = (items: Item[], what: Item, near: string, d = day): Item[] => items.map((i) => ({ ...i, ...placings(items, what, d, null, near).find((c) => c.id === i.id) }))
      let items = at(all, shops, '09:15')
      expect(order(items)).toEqual(['Shops', 'Museum', 'Walk', 'Dinner'])
      expect(entriesOn(items, day)[0]).toMatchObject({ time: null, item: { startTime: null, near: '09:15' } })
      items = at(items, dinner, '08:00')
      expect(order(items)[0]).toBe('Dinner')
      items = at(items, items[2]!, '12:00', '2027-06-15')
      expect(items[2]).toMatchObject({ startDate: '2027-06-15', near: '12:00' })
      // Dropping it behind something in the other look takes the hour away.
      expect(drop(items, items[1]!, museum)[1]).toMatchObject({ behind: museum.id, near: null })
    })
    it('never loses anything when two stand behind each other', () => {
      const [a, b] = [on('A', null), on('B', null)]
      expect(order([{ ...a, behind: b.id }, { ...b, behind: a.id }]).sort()).toEqual(['A', 'B'])
    })
  })
  it('keeps a trip of up to 8 days in one row', () => {
    expect(calendarRows(trip).map((r) => r.length)).toEqual([8])
  })
  it('splits a longer trip into weeks from Monday to Sunday', () => {
    // Tuesday 1 June to Monday 14 June
    const long = { startDate: '2027-06-01', endDate: '2027-06-14' }
    expect(calendarRows(long).map((r) => [r[0], r.length, r.at(-1)])).toEqual([['2027-05-31', 7, '2027-06-06'], ['2027-06-07', 7, '2027-06-13'], ['2027-06-14', 7, '2027-06-20']])
  })
  it('starts the weeks of the Map look on the first day, and ends the pages by the hour with the last', () => {
    // Friday 4 June to Sunday 13 June
    const long = { startDate: '2027-06-04', endDate: '2027-06-13' }
    expect(calendarRows(long, true).map((r) => [r[0], r.at(-1)])).toEqual([['2027-06-04', '2027-06-10'], ['2027-06-11', '2027-06-17']])
    expect(calendarPages(long).map((r) => [r[0], r.at(-1)])).toEqual([['2027-06-04', '2027-06-10'], ['2027-06-07', '2027-06-13']])
    expect(calendarPages(trip)).toEqual(calendarRows(trip))
  })
  it('counts the end of a late evening to that evening', () => {
    const party = { startDate: '2027-06-12', startTime: '22:00', endDate: '2027-06-13', endTime: '01:30' }
    expect(endsAtNight(party)).toBe(true)
    expect(endsAtNight({ ...party, endTime: '06:30' })).toBe(false)
    expect(endsAtNight({ ...party, endDate: '2027-06-14' })).toBe(false)
  })
})

describe('comparing stays', () => {
  const stop = (id: string, place: string, from: number, to: number, pickedId: string | null = null): Stop =>
    ({ id, planId: 'p1', place, startDate: `2027-06-${from}`, endDate: `2027-06-${to}`, lodging: 'room', pickedId })
  const plan = (...stops: Stop[]): Plan => ({ id: 'p1', tripId: 't1', stops, fresh: false })
  const option = (id: string, s: Stop, over: Partial<Item> = {}): Item =>
    item({ id, kind: 'stay', stopId: s.id, startDate: s.startDate, endDate: s.endDate, price: 100, basis: 'night', ...over })

  it('counts only what is picked', () => {
    const bled = stop('a', 'Bled', 12, 15, 'x'), piran = stop('b', 'Piran', 15, 19)
    const items = [option('x', bled), option('y', bled, { price: 50 }), option('z', piran)]
    expect(planCost(plan(bled, piran), items, 4)).toEqual({ total: 300, perPerson: 75, picked: 1, unknown: 0 })
    expect(planCost(plan({ ...bled, pickedId: null }, piran), items, 4)).toEqual({ total: 0, perPerson: 0, picked: 0, unknown: 0 })
  })
  it('settles a stop once one of its stays is booked', () => {
    const bled = stop('a', 'Bled', 12, 15, 'x')
    const items = [option('x', bled, { booked: true }), option('y', bled)]
    expect(openStops(plan(bled), items)).toEqual([])
    expect(coverage(trip, plan(bled), items)).toEqual({ gaps: ['2027-06-15', '2027-06-16', '2027-06-17', '2027-06-18'], twice: [] })
    expect(nextStop(trip, plan(bled), items)).toEqual({ startDate: '2027-06-15', endDate: '2027-06-19' })
  })
  it('leaves out what is booked elsewhere from a fresh plan', () => {
    const bled = stop('a', 'Bled', 12, 15)
    const items = [option('x', bled, { booked: true }), item({ kind: 'stay', booked: true, startDate: '2027-06-15', endDate: '2027-06-19' })]
    expect(coverage(trip, plan(), items).gaps).toEqual([])
    expect(coverage(trip, { ...plan(), fresh: true }, items).gaps).toHaveLength(7)
    expect(nextStop(trip, { ...plan(), fresh: true }, items)).toEqual({ startDate: '2027-06-12', endDate: '2027-06-19' })
    // A stay that was booked from this plan counts here.
    expect(coverage(trip, { ...plan(bled), fresh: true }, items).gaps).toHaveLength(4)
  })
  it('offers the same nights again when all are covered', () => {
    const all = stop('a', 'Bled', 12, 19)
    expect(nextStop(trip, plan(all), [])).toEqual({ startDate: '2027-06-12', endDate: '2027-06-19' })
    expect(coverage(trip, plan(all, stop('b', 'Piran', 17, 19)), []).twice).toEqual(['2027-06-17', '2027-06-18'])
  })
  it('moves the next stop along when it began on the day the last one ended', () => {
    const stops = [stop('a', 'Bled', 12, 15), stop('b', 'Piran', 15, 19)]
    expect(moveStop(trip, stops, 'a', '2027-06-12', '2027-06-16')).toEqual([
      { id: 'a', set: { startDate: '2027-06-12', endDate: '2027-06-16' } }, { id: 'b', set: { startDate: '2027-06-16', endDate: '2027-06-19' } }
    ])
    expect(moveStop(trip, [stops[0]!, stop('b', 'Piran', 16, 19)], 'a', '2027-06-12', '2027-06-14')).toHaveLength(1)
  })
  it('keeps every stop inside the trip with at least one night', () => {
    const stops = [stop('a', 'Bled', 12, 15), stop('b', 'Piran', 15, 19)]
    const moved = moveStop(trip, stops, 'a', '2027-06-11', '2027-06-22')
    expect(moved.map((m) => m.set)).toEqual([{ startDate: '2027-06-12', endDate: '2027-06-19' }, { startDate: '2027-06-18', endDate: '2027-06-19' }])
  })
  it('fills in the search links', () => {
    const [booking, airbnb] = searchLinks(stop('a', 'Šmarna gora', 12, 15), 8)
    expect(Object.fromEntries(new URL(booking!.url).searchParams)).toMatchObject({ ss: 'Šmarna gora', checkin: '2027-06-12', checkout: '2027-06-15', group_adults: '8' })
    expect(airbnb!.url).toContain('adults=8')
    expect(searchLinks(stop('a', ' ', 12, 15), 8)).toEqual([])
  })
  it('opens Booking.com the way airBaltic does, and leaves other links alone', () => {
    const [booking, airbnb] = searchLinks(stop('a', 'Bled', 12, 15), 8)
    expect(Object.fromEntries(new URL(booking!.url).searchParams)).toMatchObject({ aid: '381407', label: 'abaltic-hp-navtab', ss: 'Bled' })
    expect(airbnb!.url).not.toContain('aid=')
    const copied = new URL(withAirBaltic('https://www.booking.com/hotel/si/sample.html?aid=1;label=other;checkin=2027-06-12#map'))
    expect(Object.fromEntries(copied.searchParams)).toEqual({ aid: '381407', label: 'abaltic-hp-navtab', checkin: '2027-06-12' })
    expect(copied.hash).toBe('#map')
    for (const link of ['https://notbooking.com/?a=1', 'https://example.com/booking.com', 'not a link']) expect(withAirBaltic(link)).toBe(link)
  })
})
