import type { CSSProperties } from 'react'
import { dateNumber, daysBetween, monthName, shortDay, weekday } from '../../../shared/dates'
import { money } from '../../../shared/money'
import type { Stretch } from '../../../shared/places'
import { calendarRows, inWeeks } from '../../../shared/plan'
import { offerTotal, partTitle, pickedOffer, rentalSpan, timingOf, type Part, type Transport } from '../../../shared/transport'
import type { Item, Trip } from '../../../shared/types'
import { useTime } from '../app-context'
import { partName } from './Transport'

/** The day is drawn from 6 in the morning to midnight, because little happens before. */
const hour = (time: string): number => {
  const [h, m] = time.split(':').map(Number)
  return Math.min(1, Math.max(0, (h! + m! / 60 - 6) / 18))
}

interface Bar { key: string; from: number; to: number; look: string; label: string; detail: string; open?: () => void; pressed: boolean }

/**
 * The days of the trip with the places, and what brings you there at its real time. A longer trip has a row for each week.
 */
export function DayStrip({ trip, list, plan, parts, items, open, onPart }: {
  trip: Trip; list: Stretch[]; plan: Transport; parts: Part[]; items: Item[]; open: string | undefined; onPart: (part: Part) => void
}) {
  const time = useTime()
  const rows = calendarRows(trip)
  const weeks = inWeeks(trip)
  const first = rows[0]![0]!
  const across = rows[0]!.length
  /** Days since the first one in the strip, with the time as a part of a day. */
  const at = (day: string, t: string | null, unknown = 0.5): number => daysBetween(first, day) + (t ? hour(t) : unknown)

  // ---- parts at their own time, except the ones that a car covers
  const timed = parts.filter((p) => !(p.way === 'car' && p.state !== 'gap'))
  const marks = timed.map((part) => {
    const t = timingOf(part)
    if (!t.startTime) return { part, known: false, from: daysBetween(first, part.day), to: daysBetween(first, part.day) + 1, text: '' }
    const from = at(t.startDate, t.startTime)
    return { part, known: true, from, to: Math.max(from + 0.05, t.endTime ? at(t.endDate, t.endTime) : 0), text: `${partName(part)} ${time(t.startTime)}` }
  })
  // Several without a time on one day share its width.
  for (const mark of marks.filter((m) => !m.known)) {
    const same = marks.filter((m) => !m.known && m.part.day === mark.part.day)
    const i = same.indexOf(mark), day = daysBetween(first, mark.part.day)
    mark.from = day + i / same.length
    mark.to = day + (i + 1) / same.length
  }
  const mark = (part: Part | undefined) => marks.find((m) => m.part === part && m.known)

  const stays = list.map((s, i) => ({
    key: s.from + s.name, name: s.name,
    from: mark(parts[i])?.to ?? at(s.from, null, i ? 0.5 : 0), to: mark(parts[i + 1])?.from ?? at(i === list.length - 1 ? trip.endDate : list[i + 1]!.from, null, i === list.length - 1 ? 1 : 0.5)
  }))

  // ---- rental cars as one bar, dashed where a time or the car itself is not known yet
  const cars: Bar[] = plan.rentals.flatMap((rental): Bar[] => {
    const span = rentalSpan(rental, parts)
    if (!span) return []
    const booked = items.find((i) => i.id === rental.itemId && i.booked)
    const from = booked?.startDate ?? span.from, to = booked?.endDate ?? span.to
    const [start, end] = booked ? [booked.startTime, booked.endTime] : [rental.startTime, rental.endTime]
    const offer = pickedOffer(rental)
    const days = daysBetween(from, to)
    const total = offer && offerTotal(offer, days)
    const label = booked?.title ?? offer?.company ?? 'Rental car'
    const long = days === 1 ? '1 day' : `${days} days`
    const detail = booked || offer ? (total != null ? `${money(total, offer!.currency)} for ${long}` : long) : `${long}, no car picked`
    const a = at(from, start, 0), b = at(to, end, 1)
    const look = booked ? 'booked' : offer ? 'picked' : 'open'
    const bar = { label: '', detail: '', look, pressed: false }
    const solid = offer || booked ? { from: start ? a : a + 1, to: end ? b : b - 1 } : { from: 0, to: 0 }
    return [
      { ...bar, key: rental.id + 'all', from: a, to: b, look: 'open' },
      ...(solid.to > solid.from ? [{ ...bar, key: rental.id + 'sure', ...solid }] : []),
      { key: rental.id, from: a, to: b, look: look + ' words', label, detail, open: () => onPart(span.parts[0]!), pressed: span.parts.some((p) => p.key === open) }
    ]
  })
  // A car that was added in the calendar, and covers a part by its dates.
  const own = [...new Set(parts.filter((p) => !p.rental && p.items[0]?.kind === 'car').map((p) => p.items[0]!))]
  for (const item of own) {
    const covered = parts.filter((p) => p.items[0] === item)
    cars.push({
      key: item.id, from: at(item.startDate!, item.startTime, 0), to: at(item.endDate ?? item.startDate!, item.endTime, 1), look: item.booked ? 'booked' : 'picked', label: item.title, detail: '',
      open: () => onPart(covered[0]!), pressed: covered.some((p) => p.key === open)
    })
  }

  const label = (day: string): string => (weeks ? `${dateNumber(day)}${dateNumber(day) === 1 || day === trip.startDate ? ` ${monthName(day)}` : ''}` : shortDay(day))
  const inside = (day: string): boolean => day >= trip.startDate && day <= trip.endDate
  return (
    <section className="card day-strip num" aria-label="The trip by day">
      <div className="scroll">
        <div className="day-rows" style={{ '--n': across } as CSSProperties}>
          {weeks && <div className="day-heads">{rows[0]!.map((d) => <b key={d}>{weekday(d)}</b>)}</div>}
          {rows.map((days, r) => {
            const start = r * across
            /** Where something lies in this row, or null when it is in another one. */
            const place = (from: number, to: number): CSSProperties | null => {
              const a = Math.max(from, start), b = Math.min(to, start + days.length)
              return b - a > 0.01 ? { left: `${((a - start) / across) * 100}%`, width: `${((b - a) / across) * 100}%` } : null
            }
            return (
              <div key={days[0]}>
                <div className="day-heads">{days.map((d) => <span key={d}>{inside(d) && <>{!weeks && <b>{weekday(d)}</b>} {label(d)}</>}</span>)}</div>
                <div className="day-body">
                  <div className="day-lines" aria-hidden="true">{days.map((d) => <i key={d} />)}</div>
                  <div className="lane where">
                    {stays.map((s) => { const style = place(s.from + 0.01, s.to - 0.01); return style && <div key={s.key} style={style}>{s.name}</div> })}
                  </div>
                  <div className="lane bars">
                    {cars.map((c) => {
                      const style = place(c.from, c.to)
                      if (!style) return null
                      return c.open ? <button key={c.key} className={`bar-block ${c.look}`} style={style} aria-pressed={c.pressed} onClick={c.open}><b>{c.label}</b><small>{c.detail}</small></button>
                        : <div key={c.key} className={`bar-block ${c.look}`} style={style} />
                    })}
                    {marks.map(({ part, known, from, to, text }) => {
                      const style = place(from, to)
                      if (!style) return null
                      const last = from - start > across - 0.75
                      const tight = marks.some((m) => m.part !== part && (last ? from - m.to < 0.66 && m.to <= from : m.from - to < 0.66 && m.from >= to))
                      return [
                        <button key={part.key} className={`mark-block ${part.state}${known ? '' : ' open'}`} style={style} aria-pressed={part.key === open} aria-label={[partTitle(part), text || partName(part)].join(', ')} title={text || partName(part)} onClick={() => onPart(part)}>{!known && partName(part)}</button>,
                        known && !tight && <span key={part.key + ' text'} className={last ? 'mark-text left' : 'mark-text'} style={last ? { right: `calc(${100 - ((from - start) / across) * 100}% + 6px)` } : { left: `calc(${((Math.min(to, start + across) - start) / across) * 100}% + 6px)` }}>{text}</span>
                      ]
                    })}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
