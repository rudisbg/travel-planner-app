import { describe, expect, it, vi } from 'vitest'
import { Geo } from '../../src/main/geo'
import { categoryOf, guessCategory } from '../../src/shared/categories'
import { inWholes, summarise } from '../../src/shared/costs'
import { googleLinkIn, isShortLink, readGoogleLink } from '../../src/shared/google-link'
import { toCalendarFile } from '../../src/shared/ics'
import { isZone } from '../../src/shared/dates'
import { sameTown } from '../../src/shared/names'
import { stretches } from '../../src/shared/places'
import { newKind } from '../../src/shared/spots'
import { moveNight, shareNights } from '../../src/shared/stays'
import { legItem, NO_TRANSPORT, partsOf } from '../../src/shared/transport'
import { minutesUnderway, planPins, spell, sureZones, zonesOf } from '../../src/shared/where'
import { findZones, zoneText } from '../../src/shared/zones'
import { transportProblems } from '../../src/shared/validate'
import { homeHops, homeOf, hopsOf } from '../../src/shared/hops'
import { item, trip } from './shared.test'

const BLED = { lat: 46.369, lon: 14.114 }
const at = (name: string, lat: number, lon: number) => ({ tripId: 't1', name, lat, lon })

describe('links from Google Maps', () => {
  it('takes the pin itself, and not the middle of the view', () => {
    expect(readGoogleLink('https://www.google.com/maps/place/Vintgar+Gorge/@46.3936,14.0835,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d46.3933!4d14.0857!16s%2Fg%2F1'))
      .toEqual({ name: 'Vintgar Gorge', address: '', at: { lat: 46.3933, lon: 14.0857 }, near: { lat: 46.3936, lon: 14.0835 }, about: null })
  })
  it('knows a link that only has a name and address', () => {
    expect(readGoogleLink('https://www.google.com/maps/place/Caf%C3%A9+Central,+Herrengasse+14,+1010+Wien/data=!4m2!3m1!1s0x0:0x0'))
      .toEqual({ name: 'Café Central', address: 'Herrengasse 14, 1010 Wien', at: null, near: null, about: null })
    expect(readGoogleLink('https://maps.google.com?q=Caf%C3%A9+Central,+Herrengasse+14&ftid=0x0:0x0')).toMatchObject({ name: 'Café Central', at: null })
  })
  it.each([
    // As Google writes them for places that were shared from a phone.
    ['https://maps.google.com?q=Collegio%20Borromeo,%20Piazza%20del%20Collegio%20Borromeo,%209,%2027100%20Pavia%20PV&ftid=0x47872640a51fd051:0x1f667bf3d67b1269&entry=gps&lucs=,94246480&g_st=com.google.maps.preview.copy', 'Collegio Borromeo', 45.182, 9.163],
    ['https://maps.google.com?q=City%20Mall,%20%C5%9Eht.%20%C4%B0brahim%20Kaz%C4%B1m%20Cd,%20Gazima%C4%9Fusa%2099450&ftid=0x14dfc9c8574dd179:0xa7392eff52e0b638&entry=gps', 'City Mall', 35.13, 33.92],
    ['https://www.google.com/maps/place/Akamai+Technologies,+7+Air+St,+London+W1B+5AD,+United+Kingdom/data=!4m2!3m1!1s0x487604d41862febd:0x7da7ebf049766eb!18m1!1e1?utm_source=mstt_1&entry=gps', 'Akamai Technologies', 51.51, -0.137]
  ])('knows about where a shared place is: %s', (link, name, lat, lon) => {
    const read = readGoogleLink(googleLinkIn(link)!)!
    expect(read).toMatchObject({ name, at: null })
    expect(Math.abs(read.about!.lat - lat)).toBeLessThan(0.01)
    expect(Math.abs(read.about!.lon - lon)).toBeLessThan(0.015)
  })
  it('knows a dropped pin', () => {
    expect(readGoogleLink('https://www.google.com/maps/search/?api=1&query=46.369,14.114')).toMatchObject({ name: '', at: BLED })
    expect(readGoogleLink('https://www.google.com/maps/place/46%C2%B022\'07.0%22N+14%C2%B005\'44.6%22E/@46.3686,14.0957,17z/data=!4m4!3m3!8m2!3d46.3686!4d14.0957')).toMatchObject({ name: '', at: { lat: 46.3686, lon: 14.0957 } })
  })
  it('finds the link in a text that a phone shares, and says when there is none', () => {
    expect(googleLinkIn('Café Central https://maps.app.goo.gl/AbCdEf123?g_st=ic')).toBe('https://maps.app.goo.gl/AbCdEf123')
    expect(isShortLink('https://maps.app.goo.gl/AbCdEf123')).toBe(true)
    for (const text of ['Vintgar gorge', 'https://example.com/maps/place/x', 'https://www.google.com/search?q=bled', 'https://maps.google.com.example.com/maps/place/x']) expect(googleLinkIn(text)).toBeNull()
    expect(readGoogleLink('https://www.google.com/maps/dir/Bled/Piran')).toBeNull()
    expect(readGoogleLink('https://www.google.com/maps/@46.3,14.1,10z')).toBeNull()
  })
  it('goes past the question about cookies', () => {
    expect(readGoogleLink('https://consent.google.com/m?continue=https%3A%2F%2Fwww.google.com%2Fmaps%2Fplace%2FBled%2Bcastle%2Fdata%3D!3d46.37!4d14.1&gl=SI')).toMatchObject({ name: 'Bled castle', at: { lat: 46.37, lon: 14.1 } })
  })
})

describe('what something is', () => {
  it.each([
    ['Vintgar Gorge', 'nature', 'Gorge'], ['Rijksmuseum', 'cultural', 'Museum'], ['Concert at the old castle', 'entertainment', 'Concert'], ['Roman ruins', 'cultural', 'Ruins'],
    ['Predjama castle', 'cultural', 'Castle'], ['Coffee with a view', 'food', 'Café'], ['Heineken brewery tour', 'drinks', 'Brewery'], ['Königssee', 'swimming', 'Lake']
  ])('%s', (name, type, kind) => expect(guessCategory(name)).toEqual({ type, kind }))
  it('leaves it open when the words do not say', () => {
    for (const name of ['Meet Anna', 'Bryggen', 'Free afternoon', 'Barcelona', 'Spare time']) expect(guessCategory(name)).toBeNull()
  })
  it('knows that dinner by the lake is food', () => {
    expect(categoryOf({ kind: 'food', title: 'Dinner by the lake', place: 'Bled' })).toEqual({ type: 'food', kind: 'Restaurant' })
    expect(categoryOf({ kind: 'train', title: 'Train to the museum', place: '' })).toBeNull()
  })
  it('sorts places of an older version into the new kinds', () => {
    expect(newKind('drinks', 'Coffee or tea', 'Old corner')).toEqual({ type: 'food', kind: 'Café' })
    expect(newKind('cultural', 'Architecture or ruins', 'Roman wall')).toEqual({ type: 'cultural', kind: 'Ruins' })
    expect(newKind('cultural', 'Architecture or ruins', 'Town hall')).toEqual({ type: 'cultural', kind: 'Architecture' })
    expect(newKind('nature', 'Hike', 'Zoo path')).toEqual({ type: 'nature', kind: 'Hike' })
  })
})

describe('local times', () => {
  const places = [at('Riga', 56.95, 24.1), at('Barcelona', 41.39, 2.17)]
  const flight = item({ kind: 'flight', title: 'Flight to Barcelona', booked: true, startDate: '2027-06-12', startTime: '10:00', endTime: '11:30', place: 'Riga', endPlace: 'Barcelona El Prat' })
  it('takes the time zones from the places', () => {
    const zones = zonesOf(flight, trip, places)
    expect(zones).toEqual({ start: 'Europe/Riga', end: 'Europe/Madrid' })
    expect(sureZones(flight, places)).toBe(true)
    expect(spell(minutesUnderway(flight, zones)!)).toBe('2 h 30 min')
    expect(zonesOf({ ...flight, startZone: 'Europe/London' }, trip, places).start).toBe('Europe/London')
    expect(sureZones(flight, [])).toBe(false)
  })
  it('puts them in the calendar file', () => {
    const file = toCalendarFile(trip, [flight], places)
    expect(file).toContain('DTSTART:20270612T070000Z')
    expect(file).toContain('DTEND:20270612T093000Z')
  })
  it('knows the town of a station', () => {
    expect(sameTown('Barcelona central', 'Barcelona')).toBe(true)
    expect(sameTown('Tarragona central', 'Barcelona')).toBe(false)
    expect(sameTown('', '')).toBe(false)
  })
})

describe('pins of plans', () => {
  const plan = item({ title: 'Castle', ...BLED, pin: 'found' })
  const saved = { id: 's', tripId: 't1', itemId: null as string | null, name: 'Castle', type: 'cultural' as const, kind: 'Castle', lat: 40, lon: 10, note: '', link: '', trail: null, source: 'you' as const, batchId: null, createdAt: '', updatedAt: '' }
  it('leaves out what has a pin already, and what was taken off', () => {
    expect(planPins([plan], [saved])).toHaveLength(1)
    expect(planPins([plan], [{ ...saved, itemId: plan.id }])).toEqual([])
    expect(planPins([plan], [{ ...saved, ...BLED }])).toEqual([])
    expect(planPins([{ ...plan, pin: 'none' }, item({ title: 'Somewhere' }), item({ kind: 'train', ...BLED })], [])).toEqual([])
  })
})

describe('a change of train', () => {
  const over = { ...trip, destinations: 'Girona, Valencia' }
  const items = [
    item({ kind: 'stay', title: 'Inn', place: 'Girona', booked: true, startDate: '2027-06-12', endDate: '2027-06-15' }),
    item({ kind: 'stay', title: 'Flat', place: 'Valencia', booked: true, startDate: '2027-06-15', endDate: '2027-06-19' }),
    item({ kind: 'train', title: 'To Barcelona', booked: true, startDate: '2027-06-15', startTime: '08:05', place: 'Girona', endPlace: 'Barcelona Sants' }),
    item({ kind: 'bus', title: 'To Valencia', booked: true, startDate: '2027-06-15', startTime: '09:05', place: 'Barcelona Sants', endPlace: 'Valencia' }),
    item({ kind: 'train', title: 'Back from a day out', booked: true, startDate: '2027-06-17', startTime: '19:00', place: 'Sagunto', endPlace: 'Valencia' })
  ]
  const [, part] = partsOf(over, stretches(over, items, undefined), items, NO_TRANSPORT)
  const [a, b] = [{ lat: 41.98, lon: 2.82 }, { lat: 39.47, lon: -0.38 }]
  it('belongs to the same part of the way, and a day out later does not', () => {
    expect(part!.items.map((i) => i.title)).toEqual(['To Barcelona', 'To Valencia'])
    expect(part!.state).toBe('booked')
  })
  it('goes through the place of the change, each train in its own way', () => {
    expect(hopsOf(part!, a, b, [at('Barcelona', 41.39, 2.17)]).map((h) => [h.from, h.to, h.way])).toEqual([['Girona', 'Barcelona Sants', 'train'], ['Barcelona Sants', 'Valencia', 'bus']])
  })
  it('goes straight on when it does not know where the change is', () => {
    expect(hopsOf(part!, a, b, []).map((h) => [h.from, h.to])).toEqual([['Girona', 'Valencia']])
  })
})

describe('a flight from or to home', () => {
  const TURKU = { lat: 60.51, lon: 22.26 }, OSLO = { lat: 59.91, lon: 10.75 }, BERGEN = { lat: 60.39, lon: 5.32 }
  const north = { ...trip, destinations: 'Bergen' }
  const items = [
    item({ kind: 'stay', title: 'Inn', place: 'Bergen', booked: true, startDate: trip.startDate, endDate: trip.endDate }),
    item({ kind: 'flight', title: 'Flight there', booked: true, startDate: trip.startDate, place: 'Turku', endPlace: 'Oslo', ...TURKU, endLat: OSLO.lat, endLon: OSLO.lon }),
    item({ kind: 'flight', title: 'Flight home', booked: true, startDate: trip.endDate, place: 'Bergen' })
  ]
  const [there, back] = partsOf(north, stretches(north, items, undefined), items, NO_TRANSPORT)
  const places = [at('Bergen', BERGEN.lat, BERGEN.lon)]
  it('knows home from itself or from another flight', () => {
    expect(homeOf(there!, [])).toEqual({ name: 'Turku', at: TURKU })
    expect(homeOf(back!, [])).toBeNull()
    expect(homeOf(back!, [there!])).toEqual({ name: 'Turku', at: TURKU })
  })
  it('goes from home to where it lands, and all the way back', () => {
    const home = { name: 'Turku', at: TURKU }
    expect(homeHops(there!, home, BERGEN, places)).toEqual([{ from: 'Turku', to: 'Oslo', a: TURKU, b: OSLO, way: 'flight' }])
    expect(homeHops(back!, home, BERGEN, places)).toMatchObject([{ from: 'Bergen', to: 'Turku', b: TURKU }])
    const leg = { id: 'l', from: '', to: 'Bergen', day: trip.startDate, way: 'flight' as const, name: '', home: 'Turku', needs: true, startTime: null, endTime: null, later: 0, price: null, currency: 'EUR', basis: 'person' as const, company: '', link: '', note: '', rentalId: null, itemId: null }
    const [picked] = partsOf(north, stretches(north, items.slice(0, 1), undefined), items.slice(0, 1), { ...NO_TRANSPORT, legs: [leg] })
    expect(homeOf(picked!, [])).toEqual({ name: 'Turku', at: null })
    expect(homeHops(picked!, home, BERGEN, places)).toMatchObject([{ a: TURKU, b: BERGEN, way: 'flight' }])
    expect(legItem(picked!, leg)).toMatchObject({ title: 'Flight to Bergen', place: 'Turku', endPlace: 'Bergen' })
    // One that was saved before there was a field for home is still fine.
    expect(transportProblems({ ...NO_TRANSPORT, legs: [leg, { ...leg, home: undefined }] })).toEqual([])
    const { home: _, ...older } = leg
    expect(transportProblems({ ...NO_TRANSPORT, legs: [older] })).toEqual([])
  })
})

describe('whole euros in the recap', () => {
  it('still add up to the total', () => {
    const costs = summarise({ people: 1 }, [['flight', 97.5], ['stay', 196.71], ['train', 40.15], ['activity', 131.95]].map(([kind, price]) => item({ kind: kind as 'flight', price: price as number, booked: true, startDate: '2027-06-12', endDate: kind === 'stay' ? '2027-06-13' : null })))
    const { rows, perPerson } = inWholes(costs)
    expect(perPerson).toBe(466)
    expect(Object.fromEntries(rows.map((r) => [r.category, r.perPerson]))).toEqual({ Stays: 197, Flights: 97, 'Other transport': 40, Activities: 132 })
  })
})

describe('searching for places', () => {
  type Feature = [name: string, lon: number, lat: number, more?: object]
  const reply = (features: Feature[]) => ({
    ok: true, url: '', json: async () => ({ features: features.map(([name, lon, lat, more]) => ({ geometry: { coordinates: [lon, lat] }, properties: { name, ...more } })) })
  }) as unknown as Response
  const cafe = { osm_key: 'amenity', osm_value: 'cafe' }
  it('puts what is close to the trip first and keeps what is far away', async () => {
    const geo = new Geo(vi.fn(async () => reply([['Blue Cafe', 2.35, 48.85, cafe], ['Blue Cafe', 2.17, 41.39, { ...cafe, city: 'Barcelona' }]])))
    const found = await geo.search('blue cafe', [{ lat: 41.98, lon: 2.82 }])
    expect(found.map((f) => Math.round(f.lat))).toEqual([41, 49])
    expect(found[0]).toMatchObject({ type: 'food', kind: 'Café' })
    const inView = await geo.search('blue cafe', [{ lat: 41.98, lon: 2.82 }], { lat: 48.85, lon: 2.3, zoom: 13 })
    expect(inView.map((f) => Math.round(f.lat))).toEqual([49, 41])
  })
  it('only sends what is looked for and roughly where', async () => {
    const fetch = vi.fn(async (_: string) => reply([]))
    await new Geo(fetch).search('Blue cafe', [{ lat: 52.306123, lon: 4.690456 }])
    for (const [url] of fetch.mock.calls) expect(url).not.toMatch(/52\.306|4\.690/)
  })
  it('pins a plan only at something with that name', async () => {
    const towns = [{ name: 'Bled', ...BLED }]
    const plan = (title: string, place: string, ...features: Feature[]) => new Geo(vi.fn(async () => reply(features))).locatePlan(title, place, [BLED], towns)
    const gorge: Feature = ['Vintgar Gorge', 14.0857, 46.3933, { osm_key: 'natural', osm_value: 'gorge', city: 'Gorje' }]
    expect(await plan('Vintgar Gorge', 'Bled', gorge)).toMatchObject({ lat: 46.3933 })
    expect(await plan('Morning hike', 'Vintgar Gorge, Bled', gorge)).toMatchObject({ lat: 46.3933 })
    expect(await plan('Dinner', 'Bled', ['Dinner', 14.11, 46.37])).toBeNull()
    expect(await plan('Vintgar Gorge', 'Bled', ['Hotel Vintgar', 14.08, 46.39, { osm_key: 'tourism', osm_value: 'hotel' }])).toBeNull()
    expect(await plan('Vintgar Gorge', 'Bled', ['Vintgar Gorge', 2.3, 48.8])).toBeNull()
  })
  it('knows the towns of stations without internet, and never guesses', async () => {
    const down = vi.fn(async () => { throw new Error('offline') })
    expect(await new Geo(down).locateStop('Riga', 'flight', 'Europe/Vienna', [], false)).toMatchObject({ lat: expect.closeTo(56.95, 1) })
    expect(await new Geo(down).locateStop('Nowhere at all', 'train', 'Europe/Vienna', [], false)).toBeNull()
    expect(down).not.toHaveBeenCalled()
  })
  it('opens a short link and looks up one that only holds an address', async () => {
    const long = 'https://www.google.com/maps/place/Blue+Cafe,+Canal+1,+08002+Barcelona/data=!4m2!3m1!1s0x0:0x0'
    const fetch = vi.fn(async () => reply([['Blue Cafe', 2.17, 41.39, { ...cafe, city: 'Barcelona' }]]))
    expect(await new Geo(fetch, async () => long).fromLink('https://maps.app.goo.gl/AbC', [])).toMatchObject({ name: 'Blue Cafe', lat: 41.39, type: 'food', check: true, link: 'https://maps.app.goo.gl/AbC' })
  })
  it('puts a shared place on the map that the search does not know, and uses the exact spot of one it does', async () => {
    const long = 'https://maps.google.com?q=Collegio%20Borromeo,%20Piazza%20del%20Collegio%20Borromeo,%209,%2027100%20Pavia%20PV&ftid=0x47872640a51fd051:0x1f667bf3d67b1269&entry=gps'
    const answer = (found: Parameters<typeof reply>[0]) => new Geo(async () => reply(found), async () => long).fromLink('https://maps.app.goo.gl/AbC')
    expect(await answer([])).toMatchObject({ name: 'Collegio Borromeo', lat: expect.closeTo(45.18, 1), check: true, link: 'https://maps.app.goo.gl/AbC' })
    const exact = await answer([['Collegio Borromeo', 9.1631, 45.1819, { osm_key: 'building', osm_value: 'yes' }]])
    expect(exact).toMatchObject({ lat: 45.1819, lon: 9.1631 })
    expect(exact.check).toBeUndefined()
  })
  it('uses the pin of a link when the search is down', async () => {
    const offline = async (): Promise<never> => { throw new Error('offline') }
    const geo = new Geo(offline, offline)
    expect(await geo.fromLink('https://www.google.com/maps/place/Old+brewery/data=!3d52.1!4d4.5')).toMatchObject({ name: 'Old brewery', lat: 52.1, lon: 4.5, type: 'drinks', kind: 'Brewery' })
    await expect(geo.fromLink('https://maps.app.goo.gl/AbC')).rejects.toThrow('could not be opened')
  })
})

describe('nights in each place', () => {
  it('shares them out, and one more here is one less in the next', () => {
    expect(shareNights(7, 3)).toEqual([3, 2, 2])
    expect(shareNights(2, 3)).toEqual([1, 1, 0])
    expect(moveNight([3, 2, 2], 0, 1)).toEqual([4, 1, 2])
    expect(moveNight([5, 0, 2], 0, 1)).toEqual([6, 0, 1])
    expect(moveNight([3, 2, 2], 2, 1)).toEqual([3, 1, 3])
    expect(moveNight([3, 2, 2], 2, -1)).toEqual([3, 3, 1])
    expect(moveNight([0, 7], 0, -1)).toEqual([0, 7])
    expect(moveNight([7, 0], 0, 1)).toEqual([7, 0])
  })
})

describe('time zones', () => {
  it('have the names of today, with the same country first', () => {
    expect(findZones('calcutta', 'Europe/Oslo').map((z) => z.zone)).toEqual(['Asia/Kolkata'])
    expect(findZones('kolk', 'Europe/Oslo').map((z) => z.zone)).toEqual(['Asia/Kolkata'])
    expect(findZones('kyiv', 'Europe/Oslo')).toHaveLength(1)
    expect(findZones('', 'Europe/Oslo')[0]!.zone).toBe('Europe/Oslo')
    expect(zoneText('America/New_York')).toBe('America/New York')
    expect(findZones('', 'Europe/Oslo').every((z) => isZone(z.zone))).toBe(true)
    if ('getTimeZones' in Intl.Locale.prototype) {
      expect(findZones('india', 'Europe/Oslo').map((z) => z.zone)).toContain('Asia/Kolkata')
      expect(findZones('', 'America/Chicago').slice(0, 20).every((z) => z.country === 'United States')).toBe(true)
    }
  })
})
