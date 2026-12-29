import { daysBetween } from './dates'
import { sameTown } from './names'

/** The line through a trip: where you stay, with a square for everything that takes you further, at its real time. */

/** Where a time lies in its day. The day is drawn from 6 in the morning to midnight, because little happens before. */
export const hourOf = (time: string): number => {
  const [h, m] = time.split(':').map(Number)
  return Math.min(1, Math.max(0, (h! + m! / 60 - 6) / 18))
}

/** A flight, train or bus, or a part of the way that has nothing yet. */
export interface Ride {
  key: string
  day: string
  start: string | null
  endDay: string
  end: string | null
  from: string
  to: string
  /** What is written under it when it has no time. */
  name: string
}
export interface Bed {
  key: string; name: string; from: string; to: string
  /** Where it is, when its name is something else. */
  place?: string
}
/** A rental car. A day without a known time counts as a whole one, and is drawn as not sure. */
export interface Wheels { key: string; from: string; start: string | null; to: string; end: string | null; sure: boolean }

/** Something in one week, in days since the first one of that week. */
interface Span { from: number; to: number }
export interface Square extends Span { ride: Ride; icon: boolean; cutLeft: boolean; cutRight: boolean }
export interface Piece extends Span {
  /** Null for the way between two places. */
  bed: Bed | null
  /** Where the name goes, as part of the piece. Null when it is written in another week. */
  name: Span | null
  /** Nothing on the line tells it apart from the place before. */
  divided: boolean
}
export interface Label { key: string; text: string; row: number; left: number | null; right: number | null }
export interface CarBar extends Span { wheels: Wheels; row: number; sure: Span | null; words: boolean; cutLeft: boolean; cutRight: boolean }
export interface Week { squares: Square[]; pieces: Piece[]; labels: Label[]; cars: CarBar[]; rows: ('label' | 'car')[] }

export interface LineSize {
  /** Days in one row, and how wide all of them are together in pixels. */
  across: number
  width: number
  /** How a time is written. */
  time?: (time: string) => string
}

/** Sizes in pixels, as the styles draw them. */
const SQUARE = 38, LETTER = 9.4, LABEL_LETTER = 8.2, TINY = 0.004

interface Placed { ride: Ride; from: number; to: number; long: boolean }

/** Puts the squares side by side when they would overlap, and keeps each one in its week. */
function place(rides: Ride[], at: (day: string) => number, trip: { startDate: string; endDate: string }, { across }: LineSize, min: number): Placed[] {
  const all = rides.map((ride): Placed => {
    const day = at(ride.day)
    if (!ride.start) {
      const from = ride.day === trip.startDate ? day : ride.day === trip.endDate ? day + 1 - min : day + 0.5 - min / 2
      return { ride, from, to: from + min, long: false }
    }
    let from = day + hourOf(ride.start)
    const to = Math.max(from + min, ride.end ? at(ride.endDay) + hourOf(ride.end) : 0)
    const edge = (Math.floor(from / across) + 1) * across
    const long = to > edge && to - from > 2 * min
    if (to > edge && !long) from = edge - (to - from)
    return { ride, from, to: long ? to : Math.min(to, edge), long }
  }).sort((a, b) => a.from - b.from || a.to - b.to)
  all.forEach((p, i) => {
    const before = all[i - 1]
    if (before && p.from < before.to) { const by = before.to - p.from; p.from += by; p.to += by }
  })
  for (let i = all.length - 1; i >= 0; i--) {
    const p = all[i]!, after = all[i + 1]
    if (p.long) continue
    const row = Math.floor(at(p.ride.day) / across)
    const over = p.to - Math.min((row + 1) * across, after ? after.from : Infinity)
    if (over > TINY) { p.from -= over; p.to -= over }
  }
  return all
}

/** Works out what to draw for each week. */
export function lineOf(trip: { startDate: string; endDate: string }, weeks: string[][], size: LineSize, rides: Ride[], beds: Bed[], cars: Wheels[] = []): Week[] {
  const first = weeks[0]![0]!, { across, width, time = (t: string) => t } = size
  const pixels = (n: number): number => (n * across) / width
  const at = (day: string): number => daysBetween(first, day)
  const placed = place(rides, at, trip, size, pixels(SQUARE))

  // ---- where each place begins and ends
  const on = (day: string): Placed[] => placed.filter((p) => p.ride.day === day || p.ride.endDay === day)
  const town = (bed: Bed): string => bed.place ?? bed.name
  const spans = beds.map((bed, i) => {
    const before = beds[i - 1], next = beds[i + 1]
    const come = on(bed.from).filter((p) => sameTown(p.ride.to, town(bed)) || !sameTown(p.ride.from, town(bed)))
    const arrival = come.findLast((p) => sameTown(p.ride.to, town(bed))) ?? come.at(-1)
    const leave = on(bed.to).filter((p) => sameTown(p.ride.from, town(bed)) || !sameTown(p.ride.to, town(bed)))
    const nextArrival = next && leave.findLast((p) => sameTown(p.ride.to, town(next)))
    const departure = leave.findLast((p) => sameTown(p.ride.from, town(bed)) && (!nextArrival || p.from <= nextArrival.from)) ?? leave[0]
    return {
      bed, from: arrival?.to ?? at(bed.from) + (before || bed.from > trip.startDate ? 0.5 : 0), to: departure?.from ?? at(bed.to) + (next || bed.to < trip.endDate ? 0.5 : 1),
      divided: Boolean(before) && !arrival, came: come[0]?.from ?? null, left: leave.at(-1)?.to ?? null
    }
  })
  const pieces: { bed: Bed | null; from: number; to: number; divided: boolean }[] = []
  spans.forEach((s, i) => {
    const before = spans[i - 1]
    const from = before ? before.to : s.came
    if (from !== null && s.from > from + TINY) pieces.push({ bed: null, from, to: s.from, divided: false })
    const to = Math.max(s.to, s.from)
    if (to > s.from + TINY) pieces.push({ bed: s.bed, from: s.from, to, divided: s.divided })
    if (i === spans.length - 1 && s.left !== null && s.left > to + TINY) pieces.push({ bed: null, from: to, to: s.left, divided: false })
  })

  // ---- the name of a place is written once, in the first open stretch that is wide enough
  const names = new Map<Bed, Span>()
  for (const { bed, from, to } of pieces) {
    if (!bed) continue
    const open: Span[] = []
    for (let row = Math.floor(from / across); row * across < to; row++) {
      let left = Math.max(from, row * across)
      const end = Math.min(to, (row + 1) * across)
      for (const p of placed.filter((x) => x.to > left && x.from < end)) {
        if (p.from > left) open.push({ from: left, to: p.from })
        left = Math.max(left, p.to)
      }
      if (end > left) open.push({ from: left, to: end })
    }
    const needed = pixels(bed.name.length * LETTER + 22)
    const best = open.find((s) => s.to - s.from >= needed) ?? open.sort((a, b) => b.to - b.from - (a.to - a.from))[0]
    if (best) names.set(bed, best)
  }

  return weeks.map((days, w): Week => {
    const start = w * across, end = start + days.length
    const cut = (s: Span): Span | null => { const a = Math.max(s.from, start), b = Math.min(s.to, end); return b - a > TINY ? { from: a - start, to: b - start } : null }
    const squares = placed.flatMap((p): Square[] => {
      const span = cut(p)
      if (!span) return []
      // One that runs into the next week has its picture in the larger part.
      const rest = p.to - p.from - (span.to - span.from)
      return [{ ...span, ride: p.ride, icon: span.to - span.from >= rest, cutLeft: p.from < start - TINY, cutRight: p.to > end + TINY }]
    })

    // ---- times under the squares, and the cars, in as many rows as it takes
    const taken: Span[][] = []
    const rows: Week['rows'] = []
    const settle = (span: Span, kind: 'label' | 'car'): number => {
      let row = taken.findIndex((spans) => spans.every((s) => span.from >= s.to + pixels(6) || span.to <= s.from - pixels(6)))
      if (row < 0) { row = taken.length; taken.push([]); rows.push(kind) }
      taken[row]!.push(span)
      if (kind === 'car') rows[row] = 'car'
      return row
    }
    const labels: Label[] = []
    const mine = placed.filter((p) => { const span = cut(p); return span && squares.some((s) => s.ride === p.ride && s.icon) })
    for (let i = 0; i < mine.length; i++) {
      const group = [mine[i]!]
      // Squares that touch, as with a change of train, share their time from the first to the last.
      while (mine[i + 1] && mine[i + 1]!.from - group.at(-1)!.to < TINY) group.push(mine[++i]!)
      const [a, b] = [group[0]!, group.at(-1)!]
      const fromTo = (start: string | null, end: string | null): string => [start, end].flatMap((t) => (t ? [time(t)] : [])).join(' – ')
      const text = group.every((p) => p.ride.start) ? fromTo(a.ride.start, b.ride.end ?? (group.length > 1 ? b.ride.start : null))
        : [...new Set(group.map((p) => (p.ride.start ? fromTo(p.ride.start, p.ride.end) : p.ride.name)))].join(', ')
      const long = pixels(text.length * LABEL_LETTER + 8)
      const left = Math.max(a.from, start) - start, right = Math.min(b.to, end) - start
      const flip = (left + long > days.length || a.ride.day === trip.endDate) && right - long >= 0
      const span = flip ? { from: right - long, to: right } : { from: left, to: left + long }
      labels.push({ key: a.ride.key, text, row: settle(span, 'label'), left: flip ? null : left, right: flip ? right : null })
    }
    const bars = cars.flatMap((wheels): CarBar[] => {
      const a = at(wheels.from) + (wheels.start ? hourOf(wheels.start) : 0), b = at(wheels.to) + (wheels.end ? hourOf(wheels.end) : 1)
      const whole = { from: a, to: Math.max(b, a + pixels(SQUARE)) }
      const span = cut(whole)
      if (!span) return []
      const known = { from: wheels.start ? whole.from : at(wheels.from) + 1, to: wheels.end ? whole.to : at(wheels.to) }
      const parts = weeks.map((d, i) => Math.min(whole.to, i * across + d.length) - Math.max(whole.from, i * across))
      const roomy = parts.findIndex((n) => n >= pixels(150))
      return [{
        ...span, wheels, row: settle(span, 'car'), sure: wheels.sure ? cut(known) : null, words: w === (roomy < 0 ? parts.indexOf(Math.max(...parts)) : roomy),
        cutLeft: whole.from < start - TINY, cutRight: whole.to > end + TINY
      }]
    })
    return {
      squares, labels, cars: bars, rows,
      pieces: pieces.flatMap((p): Piece[] => {
        const span = cut(p)
        if (!span) return []
        const name = p.bed && names.get(p.bed), here = name && cut(name)
        return [{ ...span, bed: p.bed, divided: p.divided && p.from >= start, name: here ? { from: here.from - span.from, to: here.to - span.from } : null }]
      })
    }
  })
}
