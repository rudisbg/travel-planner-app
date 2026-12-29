import { describe, expect, it } from 'vitest'
import { lineOf, type Bed, type Ride } from '../../src/shared/line'
import { calendarRows } from '../../src/shared/plan'

const trip = { startDate: '2027-03-05', endDate: '2027-03-13' }
const ride = (key: string, day: string, start: string | null, end: string | null, from: string, to: string, endDay = day): Ride => ({ key, day, start, endDay, end, from, to, name: 'Any time' })
const beds: Bed[] = [{ key: 'l', name: 'Lisbon', from: '2027-03-05', to: '2027-03-08' }, { key: 'c', name: 'Coimbra', from: '2027-03-08', to: '2027-03-10' }, { key: 'p', name: 'Porto', from: '2027-03-10', to: '2027-03-13' }]
const rides = [
  ride('there', '2027-03-05', '17:00', '20:10', 'Riga', 'Lisbon'), ride('train', '2027-03-08', '09:53', '13:11', 'Lisbon', 'Coimbra'),
  ride('bus', '2027-03-10', '10:10', '11:40', 'Coimbra', 'Porto'), ride('home', '2027-03-13', '17:55', '21:30', 'Porto', '')
]
const draw = (r = rides, b = beds, t = trip) => lineOf(t, calendarRows(t), { across: calendarRows(t)[0]!.length, width: 1180 }, r, b)

describe('the line through a trip', () => {
  const weeks = draw()
  it('starts and ends each place at the train or flight', () => {
    const [flight] = weeks[0]!.squares
    const lisbon = weeks[0]!.pieces.find((p) => p.bed?.key === 'l')!
    expect(flight!.from).toBeCloseTo(4 + 11 / 18, 2)
    expect(lisbon.from).toBeCloseTo(flight!.to, 5)
    expect(lisbon.to).toBe(7)
  })
  it('writes the name of a place once, also when it goes on in the next week', () => {
    expect(weeks.map((w) => w.pieces.filter((p) => p.bed?.key === 'l').map((p) => Boolean(p.name)))).toEqual([[true], [false]])
  })
  it('writes from when to when under each square', () => {
    expect(weeks.flatMap((w) => w.labels.map((l) => l.text))).toEqual(['17:00 – 20:10', '09:53 – 13:11', '10:10 – 11:40', '17:55 – 21:30'])
  })
  it('names a place in the next week when there is no room in this one', () => {
    const late = draw([ride('late', '2027-03-07', '21:00', '22:30', 'Riga', 'Lisbon')], [{ ...beds[0]!, from: '2027-03-07', to: '2027-03-10' }])
    expect(late.map((w) => w.pieces.filter((p) => p.bed && p.name).length)).toEqual([0, 1])
  })
  it('puts trains side by side when they are close, with one time for both', () => {
    const [, week] = draw([ride('a', '2027-03-08', '08:05', '08:31', 'Lisbon', 'Pombal'), ride('b', '2027-03-08', '09:05', '11:47', 'Pombal', 'Coimbra')])
    expect(week!.squares[1]!.from).toBeCloseTo(week!.squares[0]!.to, 5)
    expect(week!.labels.map((l) => l.text)).toEqual(['08:05 – 11:47'])
    expect(week!.pieces.find((p) => p.bed?.key === 'c')!.from).toBeCloseTo(week!.squares[1]!.to, 5)
  })
  it('gives times that would overlap their own row', () => {
    const [, week] = draw([ride('a', '2027-03-09', '09:00', '09:30', 'Coimbra', 'Aveiro'), ride('b', '2027-03-09', '19:00', '19:30', 'Aveiro', 'Coimbra')])
    expect(week!.labels.map((l) => l.row)).toEqual([0, 1])
  })
  it('keeps every square inside its week', () => {
    for (const time of ['06:00', '12:00', '23:50']) for (const week of draw([ride('x', '2027-03-07', time, null, 'Lisbon', 'Sintra'), ride('y', '2027-03-07', time, null, 'Sintra', 'Lisbon'), ride('z', '2027-03-13', null, null, 'Porto', '')])) {
      for (const s of week.squares) { expect(s.from).toBeGreaterThanOrEqual(0); expect(s.to).toBeLessThanOrEqual(7.0001); expect(s.icon).toBe(true) }
    }
  })
  it('follows a night train into the next week', () => {
    const weeks = draw([ride('night', '2027-03-07', '15:00', '14:00', 'Lisbon', 'Coimbra', '2027-03-08')])
    expect(weeks.map((w) => w.squares.map((s) => [s.icon, s.cutLeft, s.cutRight]))).toEqual([[[true, false, true]], [[false, true, false]]])
  })
  it('fills the whole trip when nothing says when you travel', () => {
    const [week] = draw([], [{ key: 'a', name: 'Oslo', from: '2027-03-01', to: '2027-03-03' }, { key: 'b', name: 'Bergen', from: '2027-03-03', to: '2027-03-06' }], { startDate: '2027-03-01', endDate: '2027-03-06' })
    expect(week!.pieces.map((p) => [p.from, p.to, p.divided])).toEqual([[0, 2.5, false], [2.5, 6, true]])
  })
})
