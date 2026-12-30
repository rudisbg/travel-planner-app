import { describe, expect, it } from 'vitest'
import { addDays, today } from '../../src/shared/dates'
import { toNumber } from '../../src/shared/money'
import { parseQuickAdd } from '../../src/shared/quickadd'

const june = { startDate: '2027-06-12', endDate: '2027-06-19' }
const read = (s: string, trip = june) => parseQuickAdd(s, trip)!

describe('quick add', () => {
  it('reads the sentence from the original request', () => {
    expect(read('concert nov 22 20:00', { startDate: '2027-11-20', endDate: '2027-11-25' })).toMatchObject({
      kind: 'concert', title: 'Concert', startDate: '2027-11-22', startTime: '20:00', endDate: null, problem: ''
    })
  })

  it.each([
    ['concert jun 17 20:00', { title: 'Concert', startDate: '2027-06-17', startTime: '20:00' }],
    ['train to Koper 17 june 9:15', { kind: 'train', title: 'Train to Koper', endPlace: 'Koper', startDate: '2027-06-17', startTime: '09:15' }],
    ['dinner in Piran friday 19:30 €40', { kind: 'food', title: 'Dinner', place: 'Piran', startDate: '2027-06-18', startTime: '19:30', price: 40 }],
    ['flight from Riga to Vienna 12.06 at 10:40', { kind: 'flight', place: 'Riga', endPlace: 'Vienna', startDate: '2027-06-12', startTime: '10:40', title: 'Flight from Riga to Vienna' }],
    ['museum on june 14th at 2pm', { title: 'Museum', startDate: '2027-06-14', startTime: '14:00' }],
    ['castle tour 2027-06-16 at 11.30', { title: 'Castle tour', startDate: '2027-06-16', startTime: '11:30' }],
    ['swim day 3', { title: 'Swim', startDate: '2027-06-14' }],
    ['boat tour jun 15 10:00-12:30', { startTime: '10:00', endTime: '12:30', endDate: null }],
    ['night bus jun 15 22:00 to 6:30', { kind: 'bus', startTime: '22:00', endTime: '06:30', endDate: '2027-06-16' }],
    ['picnic at Šmarna gora sat', { title: 'Picnic', place: 'Šmarna gora', startDate: '2027-06-12' }]
  ])('%s', (sentence, want) => {
    expect(read(sentence)).toMatchObject({ ...want, problem: '' })
  })

  it.each([
    'festival in Bled jun 12-15',
    'festival in Bled 12 to 15 june',
    'festival in Bled 12.06 - 15.06',
    'festival in Bled 12/06/2027 to 15/06/2027',
    'festival in Bled june 12 to june 15',
    'festival in Bled jun 12 3 nights'
  ])('reads the first and last day: %s', (sentence) => {
    expect(read(sentence)).toMatchObject({ title: 'Festival', place: 'Bled', startDate: '2027-06-12', endDate: '2027-06-15', problem: '' })
  })

  it.each(['hotel in Bled jun 12-15 €240 for 4', 'cabin jun 14 2 nights €80', 'camping jun 14', 'airbnb in Bled jun 12 15:00 to jun 14 10:00'])('leaves stays to the Stays tab: %s', (sentence) => {
    expect(read(sentence).problem).toBe('Add places to sleep in the Stays tab.')
  })

  it.each([
    ['dinner at the hotel jun 14 19:30', { kind: 'food', title: 'Dinner', place: 'The hotel' }],
    ['bus to the campsite jun 14', { kind: 'bus', endPlace: 'The campsite' }],
    ['check in at the hotel jun 12 15:00', { kind: 'activity', title: 'Check in', place: 'The hotel' }]
  ])('takes a plan that only mentions one: %s', (sentence, want) => {
    expect(read(sentence)).toMatchObject({ ...want, problem: '' })
  })

  it.each([
    ['open air concert at The Old Mill jun 14 19:00', { kind: 'concert', title: 'Open air concert', place: 'The Old Mill' }],
    ['breakfast at Cafe Luna jun 14', { kind: 'food', title: 'Breakfast', place: 'Cafe Luna' }],
    ['kayaking near Bled jun 14 €30', { title: 'Kayaking', place: 'Bled' }],
    ['walk in the evening jun 14', { title: 'Walk in the evening', place: '' }],
    ['bus from Bled to Bohinj jun 14', { title: 'Bus from Bled to Bohinj', place: 'Bled', endPlace: 'Bohinj' }]
  ])('keeps the place out of the name: %s', (sentence, want) => {
    expect(read(sentence)).toMatchObject({ ...want, problem: '' })
  })

  it('reads a car rental with both days and times', () => {
    expect(read('car rental jun 12 10:00 to jun 19 12:00 €56.25 per day booked')).toMatchObject({
      kind: 'car', title: 'Car rental', startDate: '2027-06-12', startTime: '10:00', endDate: '2027-06-19', endTime: '12:00',
      price: 450, booked: true, hint: '€56,25 a day for 8 days.'
    })
  })

  it('reads prices for one person', () => {
    expect(read('rafting jun 14 €45 each')).toMatchObject({ price: 45, title: 'Rafting' })
    expect(read('museum jun 14 12,50 € pp')).toMatchObject({ price: 12.5, title: 'Museum' })
    expect(read('dinner for 2 jun 14 €40')).toMatchObject({ price: 40, title: 'Dinner for 2' })
  })

  it('picks the right year when a trip crosses new year', () => {
    const trip = { startDate: '2026-12-28', endDate: '2027-01-03' }
    expect(read('dinner jan 2', trip).startDate).toBe('2027-01-02')
    expect(read('dinner dec 30', trip).startDate).toBe('2026-12-30')
  })

  it('says what is missing or wrong', () => {
    expect(read('concert').problem).toMatch(/Add a day/)
    expect(read('concert nov 22 20:00').problem).toBe('22/11 is outside this trip, which runs from 12/06/2027 to 19/06/2027.')
    expect(read('jun 14 20:00').problem).toMatch(/Add what it is/)
    expect(read('concert friday', { startDate: '2027-06-12', endDate: '2027-06-15' }).problem).toMatch(/weekday is not on this trip/)
    expect(parseQuickAdd('   ', june)).toBeNull()
  })

  it('points out a weekday that comes up twice', () => {
    expect(read('market friday', { startDate: '2027-06-12', endDate: '2027-06-28' })).toMatchObject({ startDate: '2027-06-18', hint: expect.stringMatching(/2 times/) })
  })

  const winter = { startDate: '2026-11-24', endDate: '2026-12-03' }
  it.each([
    'museum 12.50€ 28.11', 'museum 12.50 € 28.11', 'museum €12.50 28.11', 'museum € 12,50 28.11', 'museum 12.50 eur 28 nov', 'museum eur 12.50 28 nov', 'museum 28 nov 12.50 eur',
    'museum 28.11 € 12.50', 'museum 28.11 12.50€', 'museum 12.50 nov 28', 'museum 12,50 nov 28', 'museum 12.50 28.11', 'museum 28.11 12.50', 'museum 28 nov 12.50', 'museum nov 28 12,50', '12.50 museum 28/11', 'museum saturday 12.50'
  ])('tells the price from the day: %s', (sentence) => {
    expect(read(sentence, winter)).toMatchObject({ title: 'Museum', price: 12.5, currency: 'EUR', startDate: '2026-11-28', startTime: null, endDate: null, problem: '' })
  })
  it.each([
    ['museum 12.10 nov 28', { price: 12.1, startDate: '2026-11-28' }],
    ['museum 12.5 28.11', { price: 12.5, startDate: '2026-11-28' }],
    ['museum 1.12', { price: null, startDate: '2026-12-01' }],
    ['museum 28.11 1.200 eur', { price: 1200, startDate: '2026-11-28' }],
    ['museum 28.11 €1,250.50', { price: 1250.5, startDate: '2026-11-28' }],
    ['museum 28.11 20.00 €9', { price: 9, startDate: '2026-11-28', startTime: '20:00' }],
    ['museum 28 nov 20.00', { price: null, startDate: '2026-11-28', startTime: '20:00' }],
    ['museum 28 nov 10.30 €9,50', { price: 9.5, startDate: '2026-11-28', startTime: '10:30' }],
    ['museum 28 nov 10.00 - 13.10 12.50', { price: 12.5, startDate: '2026-11-28', startTime: '10:00', endTime: '13:10' }]
  ])('%s', (sentence, want) => {
    expect(read(sentence, winter)).toMatchObject({ title: 'Museum', problem: '', ...want })
  })
  it.each([
    ['train lisbon to porto jun 14 9:15', { title: 'Train lisbon to porto', place: 'Lisbon', endPlace: 'Porto', startTime: '09:15' }],
    ['night bus Riga to Vilnius jun 14 22:00', { place: 'Riga', endPlace: 'Vilnius' }],
    ['bus tickets to Porto jun 14', { place: '', endPlace: 'Porto' }],
    ['bus 28 to Alfama jun 14', { place: '', endPlace: 'Alfama' }],
    ['dinner at 8 jun 14', { title: 'Dinner', startTime: '20:00' }],
    ['dinner 7-9 jun 14', { startTime: '19:00', endTime: '21:00' }],
    ['dinner 7:30 jun 14', { startTime: '19:30' }],
    ['dinner 07:30 jun 14', { startTime: '07:30' }],
    ['lunch at 1 jun 14', { startTime: '13:00' }],
    ['breakfast at 8 jun 14', { startTime: '08:00' }],
    ['concert 11:00 jun 14', { startTime: '11:00' }],
    ['boat tour jun 14 14h30', { title: 'Boat tour', startTime: '14:30' }],
    ['museum 14/06/27', { title: 'Museum', startDate: '2027-06-14' }],
    ['museum 14.6.27 15:00', { title: 'Museum', startDate: '2027-06-14', startTime: '15:00' }],
    ['visit 9/11 memorial 14 jun', { title: 'Visit 9/11 memorial', startDate: '2027-06-14' }],
    ['check in jun 14 15:00', { title: 'Check in', startTime: '15:00' }],
    ['market on the 14th', { title: 'Market', startDate: '2027-06-14' }],
    ['walk to the 5th bridge jun 14', { title: 'Walk to the 5th bridge', startDate: '2027-06-14' }],
    ['harbour tour jun 14 free', { title: 'Harbour tour', price: 0 }],
    ['free walking tour jun 14', { title: 'Free walking tour', price: null }]
  ])('understands the way people write: %s', (sentence, want) => {
    expect(read(sentence)).toMatchObject({ startDate: '2027-06-14', ...want, problem: '' })
  })
  it('splits a price for everyone', () => {
    const four = { ...june, people: 4 }
    for (const words of ['€60 total', '€60 in total', '60 eur for everyone', '€60 together']) {
      expect(read(`boat tour jun 14 ${words}`, four), words).toMatchObject({ title: 'Boat tour', price: 15, hint: expect.stringContaining('€60 for 4 people') })
    }
    expect(read('boat tour jun 14 €60', four)).toMatchObject({ price: 60, hint: '' })
  })
  it('knows today and tomorrow', () => {
    const now = today()
    const trip = { startDate: addDays(now, -2), endDate: addDays(now, 5) }
    expect(read('museum tomorrow 10:00', trip)).toMatchObject({ title: 'Museum', startDate: addDays(now, 1), startTime: '10:00', problem: '' })
    expect(read('concert tonight at 9', trip)).toMatchObject({ title: 'Concert', startDate: now, startTime: '21:00', problem: '' })
  })
  it('leaves a distance in the name', () => {
    expect(read('hike 12,5 km 28 nov', winter)).toMatchObject({ title: 'Hike 12,5 km', price: null })
  })

  it.each([
    '10:00 - 13:10', '10:00-13:10', 'from 10:00 to 13:10', '10.00 - 13.10', '10.00-13.10', 'from 10.00 to 13.10', '10:00 to 13.10', '10:00 – 13:10', 'between 10:00 and 13:10', '10am - 1:10pm', 'at 10.00 - 13.10'
  ])('reads from and to times: %s', (times) => {
    const want = { title: 'Flight to Vienna', startDate: '2026-11-28', startTime: '10:00', endDate: null, endTime: '13:10', price: null, problem: '' }
    for (const s of [`flight to Vienna 28.11 ${times}`, `flight to Vienna ${times} 28.11`, `flight to Vienna ${times} nov 28`, `flight to Vienna 28 nov ${times}`, `flight to Vienna sat ${times}`]) {
      expect(read(s, winter), s).toMatchObject(want)
    }
  })
  it.each(['10-13', '10 - 13', '10 to 13', 'from 10 to 13', '10 till 13', '10:00-13', '10.00 to 13'])('reads whole hours: %s', (times) => {
    const want = { title: 'Museum', startDate: '2026-11-28', startTime: '10:00', endDate: null, endTime: '13:00', price: null, problem: '' }
    for (const s of [`museum 28.11 ${times}`, `museum ${times} 28.11`, `museum ${times} nov 28`, `museum 28 nov ${times}`, `museum ${times} €12.50 saturday`]) {
      expect(read(s, winter), s).toMatchObject({ ...want, ...(s.includes('€') ? { price: 12.5 } : {}) })
    }
  })
  it('does not take other numbers for times', () => {
    expect(read('dinner for 2-4 people 28 nov', winter)).toMatchObject({ title: 'Dinner for 2-4 people', startTime: null })
    expect(read('festival 27.11 - 30.11', winter)).toMatchObject({ startDate: '2026-11-27', endDate: '2026-11-30', startTime: null, price: null })
    expect(read('festival 1.12 - 3.12', winter)).toMatchObject({ startDate: '2026-12-01', endDate: '2026-12-03', startTime: null })
    expect(read('night bus 28.11 22-6', winter)).toMatchObject({ startTime: '22:00', endTime: '06:00', endDate: '2026-11-29' })
    expect(read('dinner at 8 nov 28', winter)).toMatchObject({ startDate: '2026-11-28', startTime: '20:00', title: 'Dinner' })
    expect(read('car rental 28.11 10:00 - 30.11 12:00', winter)).toMatchObject({ startDate: '2026-11-28', startTime: '10:00', endDate: '2026-11-30', endTime: '12:00' })
  })
})

describe('times without a colon', () => {
  it.each([
    ['flight home 1005 jun 14', { kind: 'flight', title: 'Flight home', startTime: '10:05' }],
    ['flight jun 14 1005 to 1320 45 euro', { title: 'Flight', startTime: '10:05', endTime: '13:20', price: 45 }],
    ['flight to Riga jun 14 1005 1320', { title: 'Flight to Riga', endPlace: 'Riga', startTime: '10:05', endTime: '13:20' }],
    ['flight to LA 1005 jun 14', { endPlace: 'LA', startTime: '10:05' }],
    ['museum 930 jun 14', { title: 'Museum', startTime: '09:30' }],
    ['museum jun 14 930-1120', { startTime: '09:30', endTime: '11:20' }],
    ['dinner 730 jun 14', { title: 'Dinner', startTime: '19:30' }],
    ['dinner 0730 jun 14', { startTime: '07:30' }],
    ['breakfast at 815 jun 14', { title: 'Breakfast', startTime: '08:15', place: '' }],
    ['concert at Old Mill jun 14 2030', { title: 'Concert', place: 'Old Mill', startTime: '20:30' }],
    ['night bus jun 14 2200 to 630', { startTime: '22:00', endTime: '06:30', endDate: '2027-06-15' }],
    ['car rental jun 14 1000 to jun 19 1200', { startTime: '10:00', endDate: '2027-06-19', endTime: '12:00' }],
    ['boat jun 14 10:00 to 1230', { startTime: '10:00', endTime: '12:30' }],
    ['concert 14.06. 2000 1005 euro', { title: 'Concert', startTime: '20:00', price: 1005 }]
  ])('%s', (sentence, want) => {
    expect(read(sentence)).toMatchObject({ startDate: '2027-06-14', ...want, problem: '' })
  })
  it.each([
    ['museum jun 14 1005 euro', { title: 'Museum', price: 1005 }],
    ['museum jun 14 2027', { title: 'Museum' }],
    ['museum 14.06.2027', { title: 'Museum' }],
    ['museum 2027-06-14', { title: 'Museum' }],
    ['expo 2027 jun 14', { title: 'Expo 2027' }],
    ['flight BT 1005 jun 14', { title: 'Flight BT 1005' }],
    ['flight BT1005 jun 14', { title: 'Flight BT1005' }],
    ['tram 930 jun 14', { title: 'Tram 930' }],
    ['climb 1500 m jun 14', { title: 'Climb 1500 m' }],
    ['climb 1000 steps jun 14', { title: 'Climb 1000 steps' }],
    ['top 100 bar jun 14', { title: 'Top 100 bar' }],
    ['route 1005 jun 14', { title: 'Route 1005' }]
  ])('leaves other numbers alone: %s', (sentence, want) => {
    expect(read(sentence)).toMatchObject({ startDate: '2027-06-14', startTime: null, endTime: null, ...want, problem: '' })
  })
})

describe('amounts', () => {
  it.each([['12.50', 12.5], ['12,50', 12.5], ['12,5', 12.5], ['1200', 1200], ['1,200', 1200], ['1.200', 1200], ['1.200,50', 1200.5], ['1,200.50', 1200.5], ['1 200,50 €', 1200.5], ['45 euro', 45], ['45,50 euros', 45.5], ['EUR 45', 45], ['neuro 4', NaN], ['0,125', 0.125], ['', null], ['abc', NaN]])('%s', (typed, n) => {
    expect(toNumber(typed)).toEqual(n)
  })
})
