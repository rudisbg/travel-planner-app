import { describe, expect, it } from 'vitest'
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
    ['dinner in Piran friday 19:30 €40', { kind: 'food', title: 'Dinner in Piran', place: 'Piran', startDate: '2027-06-18', startTime: '19:30', price: 40 }],
    ['flight from Riga to Vienna 12.06 at 10:40', { kind: 'flight', place: 'Riga', endPlace: 'Vienna', startDate: '2027-06-12', startTime: '10:40', title: 'Flight from Riga to Vienna' }],
    ['museum on june 14th at 2pm', { title: 'Museum', startDate: '2027-06-14', startTime: '14:00' }],
    ['castle tour 2027-06-16 at 11.30', { title: 'Castle tour', startDate: '2027-06-16', startTime: '11:30' }],
    ['swim day 3', { title: 'Swim', startDate: '2027-06-14' }],
    ['boat tour jun 15 10:00-12:30', { startTime: '10:00', endTime: '12:30', endDate: null }],
    ['night bus jun 15 22:00 to 6:30', { kind: 'bus', startTime: '22:00', endTime: '06:30', endDate: '2027-06-16' }],
    ['picnic at Šmarna gora sat', { title: 'Picnic at Šmarna gora', place: 'Šmarna gora', startDate: '2027-06-12' }]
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
    expect(read(sentence)).toMatchObject({ title: 'Festival in Bled', place: 'Bled', startDate: '2027-06-12', endDate: '2027-06-15', problem: '' })
  })

  it.each(['hotel in Bled jun 12-15 €240 for 4', 'cabin jun 14 2 nights €80', 'camping jun 14', 'airbnb in Bled jun 12 15:00 to jun 14 10:00'])('leaves stays to the Stays tab: %s', (sentence) => {
    expect(read(sentence).problem).toBe('Add places to sleep in the Stays tab.')
  })

  it.each([
    ['dinner at the hotel jun 14 19:30', { kind: 'food', title: 'Dinner at the hotel' }],
    ['bus to the campsite jun 14', { kind: 'bus', endPlace: 'The campsite' }],
    ['check in at the hotel jun 12 15:00', { kind: 'activity', title: 'Check in at the hotel' }]
  ])('takes a plan that only mentions one: %s', (sentence, want) => {
    expect(read(sentence)).toMatchObject({ ...want, problem: '' })
  })

  it('reads a car rental with both days and times', () => {
    expect(read('car rental jun 12 10:00 to jun 19 12:00 €56.25 per day booked')).toMatchObject({
      kind: 'car', title: 'Car rental', startDate: '2027-06-12', startTime: '10:00', endDate: '2027-06-19', endTime: '12:00',
      price: 450, booked: true, hint: '€56.25 a day for 8 days.'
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
})
