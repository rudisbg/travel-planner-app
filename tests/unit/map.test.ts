import { describe, expect, it, vi } from 'vitest'
import { Geo, knownZone } from '../../src/main/geo'
import { fetchRates, ratesAreOld } from '../../src/main/rates'
import { openAt } from '../../src/main/window-place'
import { toMapFile } from '../../src/shared/kml'
import { stretches } from '../../src/shared/places'
import { distance, height, makeTrail, metersBetween, nearest, routeOf, together } from '../../src/shared/spots'
import type { Spot } from '../../src/shared/types'
import { item, trip } from './shared.test'

const BLED = { lat: 46.369, lon: 14.114 }, PIRAN = { lat: 45.528, lon: 13.568 }
const spot = (over: Partial<Spot>): Spot => ({
  id: 's1', tripId: 't1', name: 'Waterfall', type: 'nature', kind: 'Waterfall', lat: 46.4, lon: 14.1, note: '', link: '', itemId: null, trail: null,
  source: 'you', batchId: null, createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z', ...over
})

describe('measuring', () => {
  it('knows distances over the ground', () => {
    expect(metersBetween(BLED, PIRAN) / 1000).toBeCloseTo(102.5, 0)
    expect(metersBetween(BLED, BLED)).toBe(0)
  })
  it('writes them in the chosen unit', () => {
    expect(distance(847, 'km')).toBe('850 m')
    expect(distance(4210, 'km')).toBe('4,2 km')
    expect(distance(26_600, 'km')).toBe('27 km')
    expect(distance(1609.344, 'miles')).toBe('1 mile')
    expect(distance(8046.72, 'miles')).toBe('5 miles')
    expect(height(1000, 'miles')).toBe('3\u00a0281 ft')
  })
  it('measures a trail and its climb without counting small jumps', () => {
    const up = [500, 502, 499, 540, 530, 560]
    const trail = makeTrail([up.map((h, i) => ({ lat: 46 + i * 0.001, lon: 14, up: h }))])!
    expect(trail.meters).toBeCloseTo(556, -1)
    expect(trail.climb).toBe(71)
    expect(trail.lines[0]![0]).toEqual([14, 46])
    expect(makeTrail([[{ lat: 46, lon: 14, up: null }]])).toBeNull()
  })
  it('keeps a long recording light, with its first and last point', () => {
    const trail = makeTrail([Array.from({ length: 20_000 }, (_, i) => ({ lat: 46 + i * 1e-5, lon: 14, up: null }))])!
    expect(trail.lines[0]!.length).toBeLessThan(1600)
    expect(trail.lines[0]!.at(-1)).toEqual([14, 46.19999])
    expect(trail.climb).toBeNull()
  })
})

describe('the route', () => {
  const items = [
    item({ kind: 'stay', title: 'Guesthouse', place: 'Bled', booked: true, startDate: '2027-06-12', endDate: '2027-06-15' }),
    item({ kind: 'bus', title: 'Bus', place: 'Bled', endPlace: 'Piran', startDate: '2027-06-15' })
  ]
  const list = stretches({ ...trip, destinations: 'Bled, Piran' }, items, undefined)
  const places = [{ tripId: 't1', name: 'piran', ...PIRAN }, { tripId: 't1', name: 'Bled', ...BLED }]
  it('goes through the places in order and knows what is settled', () => {
    expect(routeOf(list, places)).toMatchObject([{ name: 'Bled', booked: true }, { name: 'Piran', booked: false }])
    expect(routeOf(list, places.slice(1)).map((s) => s.name)).toEqual(['Bled'])
    expect(nearest(routeOf(list, places), spot({}))!.name).toBe('Bled')
  })
  it('makes a file that Google My Maps reads', () => {
    const file = toMapFile(trip, [spot({ name: 'Fish & chips <best>', note: 'Go early', trail: { lines: [[[14, 46], [14.1, 46.1]]], meters: 4200, climb: 300 } })], [{ ...item({ title: 'Boat trip', category: 'adventure', subcategory: 'Other' }), ...PIRAN }])
    expect(file).toContain('<name>Fish &amp; chips &lt;best&gt;</name>')
    expect(file).toContain('<coordinates>14.100000,46.400000,0</coordinates>')
    expect(file).toContain('14.000000,46.000000,0 14.100000,46.100000,0')
    expect(file).toContain('Trail: 4,2 km, 300 m up')
    expect(file.match(/<Placemark>/g)).toHaveLength(3)
    expect(file).toContain('<name>Boat trip</name>')
    expect(file).not.toContain('Guesthouse')
  })
})

describe('time zones from names', () => {
  it.each([
    ['Norway by train', '', 'Europe/Oslo'], ['Weekend in Edinburgh', '', 'Europe/London'], ['Japan 2027', '', 'Asia/Tokyo'],
    ['Road trip in the USA', 'Los Angeles, Las Vegas', 'America/Los_Angeles'], ['Slovēnija', '', 'Europe/Ljubljana'], ['Uz Slovēniju', '', 'Europe/Ljubljana'],
    ['Birthday trip', 'Porto, Lisbon', 'Europe/Lisbon'], ['Bali', '', 'Asia/Makassar'], ['London, Canada', '', 'America/Toronto'], ['Nice weekend', 'Riga', 'Europe/Riga'],
    ['New York', '', 'America/New_York']
  ])('%s (%s)', (name, places, zone) => { expect(knownZone(name, places)?.zone).toBe(zone) })
  it('says when a country has several', () => {
    expect(knownZone('Australia', '')).toMatchObject({ several: true })
    expect(knownZone('Australia', 'Perth')).toMatchObject({ zone: 'Australia/Perth', several: false })
  })
  it('leaves a name without a place alone', () => {
    for (const name of ['', 'Summer holiday', 'Best trip of the year', 'Family week']) expect(knownZone(name, '')).toBeNull()
  })
})

describe('finding places', () => {
  const answer = (...features: [name: string, lon: number, lat: number, more?: object][]) => vi.fn(async () => ({
    ok: true, json: async () => ({ features: features.map(([name, lon, lat, more]) => ({ geometry: { coordinates: [lon, lat] }, properties: { name, country: 'Slovenia', ...more } })) })
  }))
  it('knows cities without internet and picks the one in the time zone of the trip', async () => {
    const fetch = answer()
    const geo = new Geo(fetch)
    expect((await geo.locate('Vienna', 'Europe/Vienna', []))!.lat).toBeCloseTo(48.2, 0)
    expect((await geo.locate('London', 'America/Toronto', []))!.lon).toBeCloseTo(-81.2, 0)
    expect(fetch).not.toHaveBeenCalled()
  })
  it('looks up smaller places, and takes no other name for them', async () => {
    const geo = new Geo(answer(['Bledec', 1, 1], ['Bled', 14.114, 46.369]))
    expect(await geo.locate('Bled', 'Europe/Ljubljana', [])).toEqual(BLED)
    expect(await new Geo(answer(['Something else', 1, 1])).locate('Upper hut', 'Europe/Vienna', [])).toBeNull()
  })
  it('does not send the name of a trip anywhere to find it', async () => {
    const fetch = answer(['Private name', 1, 1])
    expect(await new Geo(fetch).locate('Private name', 'Europe/Vienna', [], false)).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })
  it('says what kind of place it found', async () => {
    const [found] = await new Geo(answer(['Slap Savica', 13.79, 46.29, { osm_key: 'waterway', osm_value: 'waterfall', state: 'Upper Carniola' }])).search('Savica')
    expect(found).toEqual({ name: 'Slap Savica', detail: 'Upper Carniola, Slovenia', lat: 46.29, lon: 13.79, type: 'nature', kind: 'Waterfall', town: null })
  })
  const place = (value: string): object => ({ osm_key: 'place', osm_value: value })
  it('puts a trip in the town and not on the mountain of the same name', async () => {
    const fetch = vi.fn(async (url: string) => (await answer(...(url.includes('osm_tag=place')
      ? [['Kranjska Gora', 13.79, 46.42, place('municipality')], ['Kranjska Gora', 13.786, 46.485, place('town')]] as [string, number, number, object][]
      : [['Kranjska Gora', 13.7, 46.4, { osm_key: 'natural', osm_value: 'peak' }]] as [string, number, number, object][]))()))
    expect(await new Geo(fetch).locate('kranjska gora', 'Europe/Ljubljana', [])).toEqual({ lat: 46.485, lon: 13.786 })
  })
  it('suggests towns while typing, each of them once', async () => {
    const found = await new Geo(answer(['Bled', 14.114, 46.369, place('town')], ['Bled', 14.115, 46.369, place('town')], ['Farm', 1, 1, place('farm')], ['Bledlow', -0.8, 51.7, place('village')], ['Bled', 14.05, 46.35, place('municipality')])).suggestTowns('Bled')
    expect(found.map((f) => [f.name, f.town, f.detail])).toEqual([['Bled', 'town', 'Slovenia'], ['Bledlow', 'village', 'Slovenia']])
  })
  it('explains when the search can not be reached', async () => {
    await expect(new Geo(async () => { throw new Error('offline') }).search('Bled')).rejects.toThrow('is not answering')
  })
})

describe('exchange rates', () => {
  const rate = (quote: string, value: unknown, date = '2027-06-11') => ({ base: 'EUR', quote, rate: value, date })
  const answers = (list: unknown, ok = true) => async () => ({ ok, status: ok ? 200 : 500, json: async () => list })
  it('keeps the good ones', async () => {
    const rates = await fetchRates(answers([rate('USD', 1.1), rate('JPY', 160, '2027-06-10'), rate('GBP', -1), rate('XXX', 2)]), new Date('2027-06-11T18:00:00Z'))
    expect(rates).toEqual({ day: '2027-06-11', fetched: '2027-06-11T18:00:00.000Z', perEuro: { USD: 1.1, JPY: 160 } })
    expect(ratesAreOld(rates, new Date('2027-06-12T05:00:00Z'))).toBe(false)
    expect(ratesAreOld(rates, new Date('2027-06-12T07:00:00Z'))).toBe(true)
    expect(ratesAreOld(null)).toBe(true)
  })
  it('never says that the rates are from tomorrow', async () => {
    expect((await fetchRates(answers([rate('USD', 1.1, '2027-06-14')]), new Date('2027-06-13T08:00:00Z'))).day).toBe('2027-06-13')
  })
  it('refuses an answer without rates', async () => {
    await expect(fetchRates(answers([]))).rejects.toThrow('empty')
    await expect(fetchRates(answers([], false))).rejects.toThrow('500')
  })
})

describe('a search service that is not always there', () => {
  const BLED_TOWN = { ok: true, json: async () => ({ features: [{ geometry: { coordinates: [14.114, 46.369] }, properties: { name: 'Bled', country: 'Slovenia', osm_key: 'place', osm_value: 'town' } }] }) }
  const make = (fetch: (url: string) => Promise<typeof BLED_TOWN>, online = true): Geo => new Geo(fetch, undefined, () => online, 0)
  it('asks a second time before it gives up', async () => {
    const fetch = vi.fn(async (_: string) => BLED_TOWN).mockRejectedValueOnce(new Error('reset'))
    expect((await make(fetch).search('Bled'))[0]).toMatchObject({ name: 'Bled' })
    expect(fetch).toHaveBeenCalledTimes(2)
  })
  it('only blames the internet when there is none', async () => {
    const down = async (): Promise<never> => { throw new Error('reset') }
    await expect(make(down).search('Bled')).rejects.toThrow('is not answering right now')
    await expect(make(down, false).search('Bled')).rejects.toThrow('There is no internet')
  })
  it('still knows larger cities while the service is down', async () => {
    const down = async (): Promise<never> => { throw new Error('reset') }
    expect((await make(down).search('Lisbon'))[0]).toMatchObject({ name: 'Lisbon', detail: 'Portugal' })
    expect((await make(down).suggestTowns('Lisb'))[0]).toMatchObject({ name: 'Lisbon' })
    expect((await make(down).suggestStops('Porto'))[0]).toMatchObject({ name: 'Porto', detail: 'Portugal' })
  })
  it('knows a city without asking anybody', async () => {
    const fetch = vi.fn(async (_: string) => BLED_TOWN)
    expect((await make(fetch).suggestTowns('Vienna', BLED))[0]).toMatchObject({ name: 'Vienna', town: 'city' })
    expect(fetch).not.toHaveBeenCalled()
  })
  it('asks little: two questions for a place close by, and the same one only once', async () => {
    const fetch = vi.fn(async (_: string) => BLED_TOWN)
    const geo = make(fetch)
    const trip = [BLED, { lat: 48.2, lon: 16.4 }, { lat: 41.4, lon: 2.2 }]
    await Promise.all([geo.search('Bled', trip), geo.search('Bled', trip)])
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

describe('pins that would cover each other', () => {
  it('go together, and the others stay apart', () => {
    expect(together([{ x: 0, y: 0 }, { x: 10, y: 8 }, { x: 200, y: 0 }], { x: 28, y: 34 })).toEqual([[0, 1], [2]])
    expect(together([], { x: 28, y: 34 })).toEqual([])
  })
})

describe('where the window opens', () => {
  const screen = { x: 0, y: 0, width: 1920, height: 1040 }
  it('opens where it was', () => {
    expect(openAt({ x: 300, y: 60, width: 1300, height: 900, full: false }, [screen])).toEqual({ x: 300, y: 60, width: 1300, height: 900 })
    expect(openAt(null, [screen])).toEqual({ width: 1320, height: 900 })
  })
  it('comes back when its screen is gone, and never opens larger than the screen', () => {
    expect(openAt({ x: 2500, y: 60, width: 1300, height: 900, full: false }, [screen])).toEqual({ width: 1300, height: 900 })
    expect(openAt({ x: 1500, y: 500, width: 1300, height: 900, full: false }, [screen])).toEqual({ x: 620, y: 140, width: 1300, height: 900 })
    expect(openAt({ x: 0, y: 0, width: 2500, height: 1400, full: true }, [{ x: 0, y: 0, width: 1280, height: 680 }])).toEqual({ x: 0, y: 0, width: 1280, height: 680 })
  })
})
