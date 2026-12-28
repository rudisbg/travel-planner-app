import { addDays, today } from '../../shared/dates'
import type { SpotFields } from '../../shared/spots'
import { blankOffer, blankRental, needsBooking, type Leg, type Offer, type Transport, type Way } from '../../shared/transport'
import type { ItemFields, Lodging, Memories, TripFields } from '../../shared/types'
import type { AppContext } from './app-context'

/** First and last day, counted from the start of the trip. */
type Days = [from: number, to: number]
type Option = Partial<ItemFields> & { title: string; picked?: boolean }
interface Sample {
  cover: string
  /** What there is to see in it. */
  about: string
  trip: Omit<TripFields, 'startDate' | 'endDate' | 'notes'>
  start: () => string
  /** Days after the first one. 0 is a day trip. */
  length: number
  items: (Partial<ItemFields> & { on?: number; until?: number })[]
  /** Where the places of the trip are, so its map works without internet. */
  at: Record<string, [lat: number, lon: number]>
  spots?: (Omit<SpotFields, 'note' | 'link'> & { note?: string })[]
  /** The stops of plan A, plan B and so on, with the stays to compare. */
  plans?: { place: string; days: Days; lodging?: Lodging; options: Option[] }[][]
  transport?: (day: (n: number) => string) => Transport
  memories?: Memories
}

const leg = (from: string, to: string, day: string, way: Way, more: Partial<Leg> = {}): Leg => ({
  id: crypto.randomUUID(), from, to, day, way, name: '', needs: needsBooking(way), startTime: null, endTime: null, later: 0, price: null, currency: 'EUR', basis: 'person', company: '',
  link: '', note: '', rentalId: null, itemId: null, ...more
})
const car = (company: string, more: Partial<Offer>): Offer => ({ ...blankOffer('EUR'), id: crypto.randomUUID(), company, ...more })

const inDays = (n: number) => (): string => addDays(today(), n)
const nextNewYear = (): string => {
  const day = `${today().slice(0, 4)}-12-28`
  return day > today() ? day : `${Number(day.slice(0, 4)) + 1}-12-28`
}

/** Invented trips to look around in. Each one shows the app in a different situation. */
export const SAMPLES: Sample[] = [
  {
    cover: 'fjord', about: '7 days, 4 people, one stay still to choose', start: inDays(60), length: 6,
    trip: { name: 'Norway by train (sample)', destinations: 'Bergen, Flåm, Oslo', people: 4, timeZone: 'Europe/Oslo' },
    at: { Bergen: [60.39, 5.32], Flåm: [60.86, 7.11], Oslo: [59.91, 10.75] },
    spots: [
      { name: 'Fish market', type: 'food', kind: 'Street food', lat: 60.394, lon: 5.325, note: 'Go before noon.' },
      { name: 'Mount Fløyen', type: 'nature', kind: 'Viewpoint', lat: 60.394, lon: 5.343, note: 'The funicular is quicker than the stairs.' },
      { name: 'Steinsdalsfossen', type: 'nature', kind: 'Waterfall', lat: 60.372, lon: 6.1, note: 'A path goes behind the water.' },
      { name: 'Stegastein', type: 'nature', kind: 'Viewpoint', lat: 60.909, lon: 7.213 },
      { name: 'Borgund stave church', type: 'cultural', kind: 'Architecture or ruins', lat: 61.047, lon: 7.812 },
      { name: 'Opera house roof', type: 'cultural', kind: 'Architecture or ruins', lat: 59.907, lon: 10.753 }
    ],
    items: [
      { kind: 'flight', title: 'Flight to Bergen', booked: true, on: 0, startTime: '10:40', endTime: '12:05', endPlace: 'Bergen', price: 95, reference: 'SAMPLE1', info: 'Bag drop closes 40 minutes before.' },
      { kind: 'stay', title: 'Harbour apartment', place: 'Bergen', booked: true, on: 0, until: 2, price: 520, reference: 'SAMPLE2' },
      { title: 'Fish market lunch', place: 'Bergen', on: 1, startTime: '12:30' },
      { kind: 'train', title: 'Train to Flåm', booked: true, on: 2, startTime: '08:35', endTime: '12:10', place: 'Bergen', endPlace: 'Flåm', price: 45 },
      { kind: 'hike', title: 'Waterfall trail', place: 'Flåm', on: 3, startTime: '10:00', info: 'Good shoes for the wet part.' },
      { kind: 'concert', title: 'Concert', place: 'Oslo', booked: true, on: 5, startTime: '20:00', price: 60 },
      { kind: 'flight', title: 'Flight home', booked: true, on: 6, startTime: '17:20', place: 'Oslo', price: 80 },
      { kind: 'food', title: 'Cinnamon buns somewhere good', place: 'Bergen' }
    ],
    plans: [[
      { place: 'Flåm', days: [2, 4], options: [
        { title: 'Fjord cabin', price: 380, rating: '9.1 / 10', payment: 'online' },
        { title: 'Rooms above the bakery', price: 145, basis: 'night', rating: '8.4 / 10', payment: 'arrival' }
      ] }
    ]]
  },
  {
    cover: 'lake', about: '8 days, 4 people, rental cars to compare and city tickets', start: inDays(75), length: 7,
    trip: { name: 'Slovenia by car (sample)', destinations: 'Ljubljana, Bled, Kranjska Gora', people: 4, timeZone: 'Europe/Ljubljana' },
    at: { Ljubljana: [46.05, 14.506], Bled: [46.369, 14.114], 'Kranjska Gora': [46.485, 13.786] },
    items: [
      { kind: 'flight', title: 'Flight to Ljubljana', booked: true, on: 0, startTime: '08:45', endTime: '10:00', endPlace: 'Ljubljana', price: 85 },
      { kind: 'stay', title: 'Flat by the river', place: 'Ljubljana', booked: true, on: 0, until: 2, price: 240 },
      { kind: 'stay', title: 'Guesthouse with a lake view', place: 'Bled', booked: true, on: 2, until: 4, price: 310 },
      { kind: 'hike', title: 'Walk around the lake', place: 'Bled', on: 3, startTime: '09:30' },
      { kind: 'stay', title: 'Mountain apartment', place: 'Kranjska Gora', booked: true, on: 4, until: 6, price: 280 },
      { kind: 'stay', title: 'Room near the station', place: 'Ljubljana', booked: true, on: 6, until: 7, price: 130 },
      { kind: 'flight', title: 'Flight home', booked: true, on: 7, startTime: '18:05', endTime: '19:20', place: 'Ljubljana', price: 90 }
    ],
    transport: (day) => {
      const cars = [
        car('Green Fox Cars', { seats: 5, price: 29, partial: 12, full: 21, insurance: 'partial', risk: { none: 1500, partial: 400, full: 0 }, deposit: 800, abroad: false, where: 'Slovenia only', distance: 'No km limit', note: 'Needs 2 credit cards in the driver’s name.' }),
        car('Blue Lake Rental', { size: 'Estate', seats: 5, automatic: true, price: 38, partial: 14, full: 24, insurance: 'partial', risk: { none: 1800, partial: 500, full: 0 }, deposit: 600, abroad: true, where: 'Austria, Italy, Croatia', distance: '200 km a day', note: 'Debit card is fine. Driver 21 or older.' }),
        car('Three Peaks Cars', { size: 'Small', seats: 4, price: 27, partial: 10, full: 19, insurance: 'full', risk: { none: 1200, partial: 350, full: 0 }, deposit: 1200, abroad: true, where: 'EU, €25 extra', distance: '250 km a day', note: 'One credit card. Driver 25 or older.' })
      ]
      const rental = { ...blankRental(crypto.randomUUID()), startTime: '11:00', notes: 'Two drivers, 4 people and 3 big bags.', offers: cars, pickedId: cars[1]!.id }
      return {
        legs: [leg('Ljubljana', 'Bled', day(2), 'car', { rentalId: rental.id }), leg('Bled', 'Kranjska Gora', day(4), 'car', { rentalId: rental.id })],
        rentals: [rental],
        tickets: [{
          city: 'Ljubljana', currency: 'EUR', single: 1.3, rides: 4, passes: [{ id: 'day', name: 'Day pass', price: 4.5, days: 1, people: 1 }],
          on: { [day(0)]: { pass: 'day', start: day(0) }, [day(1)]: { pass: 'day', start: day(1) } }, bought: false, note: ''
        }]
      }
    }
  },
  {
    cover: 'fuji', about: 'A whole month, 2 people, half the stays booked and two plans for the rest', start: inDays(95), length: 30,
    trip: { name: 'A month in Japan (sample)', destinations: 'Tokyo, Hakone, Kyoto, Hiroshima, Osaka', people: 2, timeZone: 'Asia/Tokyo' },
    at: { Tokyo: [35.68, 139.69], Hakone: [35.23, 139.02], Kyoto: [35.01, 135.77], Hiroshima: [34.39, 132.46], Osaka: [34.69, 135.5] },
    spots: [
      { name: 'Nikko', type: 'cultural', kind: 'Architecture or ruins', lat: 36.757, lon: 139.6 },
      { name: 'Lake Ashi', type: 'swimming', kind: 'Lake', lat: 35.205, lon: 139.0 },
      { name: 'Fushimi Inari', type: 'nature', kind: 'Hike', lat: 34.967, lon: 135.773, note: 'Early, before the crowds.' },
      { name: 'Himeji castle', type: 'cultural', kind: 'Architecture or ruins', lat: 34.839, lon: 134.694 },
      { name: 'Miyajima', type: 'nature', kind: 'Viewpoint', lat: 34.296, lon: 132.32 },
      { name: 'Dotonbori', type: 'food', kind: 'Street food', lat: 34.669, lon: 135.501 }
    ],
    items: [
      { kind: 'flight', title: 'Flight to Tokyo', booked: true, on: 0, startTime: '13:15', endPlace: 'Tokyo', price: 610, reference: 'SAMPLE3' },
      { kind: 'stay', title: 'Small hotel by the park', place: 'Tokyo', booked: true, on: 0, until: 6, price: 780 },
      { kind: 'food', title: 'Ramen street', place: 'Tokyo', on: 1, startTime: '19:00' },
      { title: 'Museum of everyday things', place: 'Tokyo', on: 3, startTime: '11:00', price: 9 },
      { kind: 'train', title: 'Train to Hakone', on: 6, startTime: '09:30', place: 'Tokyo', endPlace: 'Hakone', price: 16 },
      { kind: 'stay', title: 'Inn with a hot spring', place: 'Hakone', booked: true, on: 6, until: 8, price: 210, basis: 'night' },
      { kind: 'hike', title: 'Old forest road', place: 'Hakone', on: 7, startTime: '09:00' },
      { kind: 'train', title: 'Fast train to Kyoto', booked: true, on: 8, startTime: '10:05', place: 'Hakone', endPlace: 'Kyoto', price: 78 },
      { kind: 'stay', title: 'Wooden townhouse', place: 'Kyoto', booked: true, on: 8, until: 16, price: 1040 },
      { title: 'Tea class', place: 'Kyoto', booked: true, on: 10, startTime: '14:00', price: 35 },
      { kind: 'concert', title: 'Evening of drums', place: 'Kyoto', booked: true, on: 13, startTime: '18:30', price: 42 },
      { kind: 'ferry', title: 'Ferry to the island', on: 18, startTime: '10:20', price: 6 },
      { kind: 'car', title: 'Rental car', place: 'Hiroshima', on: 19, startTime: '09:00', until: 21, endTime: '18:00', price: 65, deposit: 200 },
      { kind: 'food', title: 'Street food tour', place: 'Osaka', on: 26, startTime: '18:00', price: 48 },
      { kind: 'flight', title: 'Flight home', booked: true, on: 30, startTime: '11:50', place: 'Osaka', price: 590 },
      { title: 'A day with no plans at all' }
    ],
    plans: [
      [
        { place: 'Hiroshima', days: [16, 22], options: [
          { title: 'Riverside apartment', price: 95, basis: 'night', rating: '8.8 / 10', payment: 'online', picked: true },
          { title: 'Hotel at the station', price: 640, rating: '8.1 / 10', payment: 'arrival' }
        ] },
        { place: 'Osaka', days: [22, 30], options: [
          { title: 'Tiny flat near the canal', price: 720, rating: '8.6 / 10', payment: 'online' },
          { title: 'Capsule hotel', price: 38, basis: 'night', rating: '7.9 / 10', payment: 'arrival' },
          { title: 'Tower hotel', price: 560, basis: 'person', rating: '9.3 / 10', payment: 'online' }
        ] }
      ],
      [{ place: 'Osaka', days: [16, 30], options: [{ title: 'Two weeks in one flat', price: 1190, rating: '8.9 / 10', payment: 'online', picked: true }] }]
    ]
  },
  {
    cover: 'edinburgh', about: 'A weekend alone with everything booked', start: inDays(25), length: 2,
    trip: { name: 'Weekend in Edinburgh (sample)', destinations: 'Edinburgh', people: 1, timeZone: 'Europe/London' },
    at: { Edinburgh: [55.95, -3.19] },
    items: [
      { kind: 'flight', title: 'Flight to Edinburgh', booked: true, on: 0, startTime: '07:10', endPlace: 'Edinburgh', price: 64 },
      { kind: 'stay', title: 'Room on the old street', place: 'Edinburgh', booked: true, on: 0, until: 2, price: 190 },
      { title: 'Castle', place: 'Edinburgh', booked: true, on: 1, startTime: '10:30', price: 21.5 },
      { kind: 'food', title: 'Dinner with a view', place: 'Edinburgh', booked: true, on: 1, startTime: '19:30', price: 45 },
      { kind: 'flight', title: 'Flight home', booked: true, on: 2, startTime: '21:40', place: 'Edinburgh', price: 58 }
    ]
  },
  {
    cover: 'larches', about: '9 days, 8 people, huts and campsites with nothing chosen', start: inDays(150), length: 8,
    trip: { name: 'Hut to hut in the Alps (sample)', destinations: 'Innsbruck, Mayrhofen', people: 8, timeZone: 'Europe/Vienna' },
    at: { Mayrhofen: [47.17, 11.86], 'Upper hut': [47.03, 11.81], Innsbruck: [47.27, 11.39] },
    items: [
      { kind: 'drive', title: 'Drive to the valley', on: 0, startTime: '08:00', endPlace: 'Mayrhofen' },
      { kind: 'hike', title: 'First climb', on: 2, startTime: '07:30', info: 'Six hours. Carry two litres of water.' },
      { kind: 'hike', title: 'Ridge walk', on: 4, startTime: '08:00' },
      { kind: 'bus', title: 'Bus back to the car', on: 6, startTime: '15:45', price: 7 }
    ],
    plans: [[
      { place: 'Mayrhofen', days: [0, 2], lodging: 'camp', options: [
        { title: 'Campsite by the stream', price: 96, basis: 'night', rating: '4.5 / 5', payment: 'arrival' },
        { title: 'Free meadow for tents', price: 0, payment: 'free' }
      ] },
      { place: 'Upper hut', days: [2, 4], lodging: 'hut', options: [{ title: 'Bunk room', price: 44, basis: 'person', payment: 'arrival' }] },
      { place: 'Innsbruck', days: [5, 8], options: [] }
    ]]
  },
  {
    cover: 'hills', about: 'A single day, 6 people, no stay needed', start: inDays(12), length: 0,
    trip: { name: 'Day in Tallinn (sample)', destinations: 'Tallinn', people: 6, timeZone: 'Europe/Tallinn' },
    at: { Tallinn: [59.44, 24.75] },
    items: [
      { kind: 'bus', title: 'Bus to Tallinn', booked: true, on: 0, startTime: '06:30', endTime: '10:55', endPlace: 'Tallinn', price: 17 },
      { title: 'Old town walk', place: 'Tallinn', on: 0, startTime: '11:30' },
      { kind: 'food', title: 'Lunch in a cellar', place: 'Tallinn', on: 0, startTime: '14:00', price: 18 },
      { kind: 'bus', title: 'Bus home', booked: true, on: 0, startTime: '18:00', endTime: '22:25', place: 'Tallinn', price: 17 }
    ]
  },
  {
    cover: 'lake', about: 'Runs over New Year, 3 people, two nights without a stay', start: nextNewYear, length: 6,
    trip: { name: 'New Year in Vienna (sample)', destinations: 'Vienna, Bratislava', people: 3, timeZone: 'Europe/Vienna' },
    at: { Vienna: [48.21, 16.37], Bratislava: [48.15, 17.11] },
    items: [
      { kind: 'train', title: 'Night train to Vienna', booked: true, on: 0, startTime: '21:15', until: 1, endTime: '08:40', endPlace: 'Vienna', price: 79 },
      { kind: 'stay', title: 'Flat near the market', place: 'Vienna', booked: true, on: 1, until: 5, price: 690 },
      { kind: 'concert', title: 'Waltz evening', place: 'Vienna', booked: true, on: 4, startTime: '19:00', price: 85 },
      { kind: 'ferry', title: 'Boat to Bratislava', on: 5, startTime: '10:00', place: 'Vienna', endPlace: 'Bratislava', price: 32 }
    ]
  },
  {
    cover: 'poppies', about: 'Already over, for the past trips', start: inDays(-60), length: 4,
    trip: { name: 'Lisbon last season (sample)', destinations: 'Lisbon, Sintra', people: 2, timeZone: 'Europe/Lisbon' },
    at: { Lisbon: [38.72, -9.14], Sintra: [38.8, -9.38] },
    items: [
      { kind: 'flight', title: 'Flight to Lisbon', booked: true, on: 0, startTime: '06:45', endPlace: 'Lisbon', price: 120 },
      { kind: 'stay', title: 'Tiled apartment', place: 'Lisbon', booked: true, on: 0, until: 4, price: 460 },
      { title: 'Palace on the hill', place: 'Sintra', booked: true, on: 2, startTime: '10:00', price: 20 },
      { kind: 'food', title: 'Custard tarts, twice', place: 'Lisbon', booked: true, on: 3, startTime: '11:00', price: 8 },
      { kind: 'flight', title: 'Flight home', booked: true, on: 4, startTime: '15:30', place: 'Lisbon', price: 110 }
    ],
    memories: {
      who: 'Marta', best: 'The first tram up the hill\nSunset from the poppy field', next: 'Stay a night in Sintra\nBring better shoes for the stairs', folder: null,
      places: [
        { name: 'Lisbon', rating: 4, story: 'Steep streets, good coffee and laundry in every window. We walked more than planned and did not mind.', photos: ['preset:poppies', 'preset:edinburgh'], main: 'preset:poppies' },
        { name: 'Sintra', rating: 5, story: 'We were there before the buses and had the garden to ourselves.', photos: ['preset:hills'], main: null }
      ]
    }
  }
]

/** Adds a sample trip and gives its id. */
export async function addSampleTrip(act: AppContext['act'], sample: Sample): Promise<string | undefined> {
  const start = sample.start()
  const day = (n: number): string => addDays(start, n)
  const made = await act('addTrip', { ...sample.trip, startDate: start, endDate: day(sample.length), notes: 'An invented trip to try things on. Remove it under Edit trip.' })
  if (!made) return undefined
  const trip = made.value
  await act('setPresetCover', trip, sample.cover)
  for (const { on, until, ...fields } of sample.items) {
    await act('addItem', trip, { ...fields, startDate: on === undefined ? null : day(on), endDate: until === undefined ? null : day(until) })
  }
  for (const [name, [lat, lon]] of Object.entries(sample.at)) await act('setPlace', trip, name, { lat, lon })
  for (const spot of sample.spots ?? []) await act('addSpot', trip, { note: '', link: '', ...spot }, null)
  if (sample.transport) await act('saveTransport', trip, sample.transport(day))
  if (sample.memories) await act('saveMemories', trip, sample.memories)
  const first = (await act('load'))?.value.plans.find((p) => p.tripId === trip)?.id
  for (const [i, stops] of (sample.plans ?? []).entries()) {
    const plan = i ? (await act('addPlan', trip, null))?.value : first
    if (!plan) break
    // Plan B plans around the same booked stays.
    if (i) await act('setPlanFresh', plan, false)
    for (const { place, days, lodging = 'room', options } of stops) {
      const stop = await act('addStop', plan, { place, lodging, startDate: day(days[0]), endDate: day(days[1]) })
      if (!stop) continue
      for (const { picked, ...fields } of options) {
        const option = await act('addOption', stop.value, fields)
        if (picked && option) await act('pickStay', stop.value, option.value)
      }
    }
  }
  return trip
}
