import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { dateNumber, monthName, weekday } from '../../../shared/dates'
import { lineOf, type Bed, type Ride, type Wheels } from '../../../shared/line'
import { calendarRows, inWeeks } from '../../../shared/plan'
import type { Trip } from '../../../shared/types'
import { Icon, type IconName } from './Icon'
import { useOnMap } from './Side'

/** The days of a trip, the same in every tab: weekdays on top of a longer trip, and the date in each day. */
export function TripDays({ trip, label, least, className = '', footer, children }: {
  trip: Trip; label: string
  /** How narrow a day may get before the box scrolls sideways, in pixels. */
  least: number
  className?: string; footer?: ReactNode; children: (days: string[], row: number) => ReactNode
}) {
  const rows = calendarRows(trip, useOnMap())
  const weeks = inWeeks(trip)
  const inside = (day: string): boolean => day >= trip.startDate && day <= trip.endDate
  const about = (day: string): string => (weeks ? (dateNumber(day) === 1 || day === trip.startDate ? monthName(day) : '') : weekday(day) + (dateNumber(day) === 1 || day === trip.startDate ? `, ${monthName(day)}` : ''))
  return (
    <section className={'card days num ' + className} aria-label={label} style={{ '--n': rows[0]!.length, '--least': `${least}px` } as CSSProperties}>
      {weeks && <div className="week-days cells">{rows[0]!.map((d) => <div key={d}>{weekday(d)}</div>)}</div>}
      {rows.map((days, r) => (
        <div className="week" key={days[0]}>
          <div className="cells between" aria-hidden="true">{days.map((d) => <i key={d} />)}</div>
          <div className="cells heads">{days.map((d) => <div key={d}>{inside(d) && <><b>{dateNumber(d)}</b> {about(d)}</>}</div>)}</div>
          {children(days, r)}
        </div>
      ))}
      {footer}
    </section>
  )
}

export interface RideLook { icon: IconName; look: 'booked' | 'planned' | 'gap'; label: string; pressed: boolean; open: () => void }
export interface BedLook { look: 'booked' | 'compare' | 'none'; title: string; pressed?: boolean; open?: () => void }
export interface CarLook { look: 'booked' | 'planned'; name: string; title: string; pressed: boolean; open: () => void }

/** One week of the line through the trip: light green where you stay, and a dark square with its picture for each flight, train or bus. */
export function useTripLine({ trip, width: start, rides, beds, cars, ride, bed, car }: {
  trip: Trip
  /** About how wide it is, until that is measured. */
  width: number
  rides: Ride[]; beds: Bed[]; cars: Wheels[]
  ride: (key: string) => RideLook; bed: (key: string) => BedLook; car: (key: string) => CarLook
}): (row: number) => ReactNode {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(start)
  useLayoutEffect(() => {
    const see = new ResizeObserver(([entry]) => { const now = Math.round(entry!.contentRect.width); if (now > 0) setWidth(now) })
    // The Map look draws its calendar without this line.
    if (box.current) see.observe(box.current)
    return () => see.disconnect()
  }, [])
  const rows = calendarRows(trip, useOnMap())
  const across = rows[0]!.length
  const weeks = lineOf(trip, rows, { across, width }, rides, beds, cars)
  const share = (n: number): string => `${(n / across) * 100}%`
  const span = (s: { from: number; to: number }): CSSProperties => ({ left: share(s.from), width: share(s.to - s.from) })
  return (r) => {
    const week = weeks[r]!
    const tops: number[] = []
    let deep = 46
    for (const kind of week.rows) { tops.push(deep); deep += kind === 'car' ? 36 : 23 }
    return (
      <div className="trip-line" ref={r === 0 ? box : undefined} style={{ height: deep + 7 }}>
        {week.pieces.map((p) => {
          const look = p.bed && bed(p.bed.key)
          const text = p.bed && p.name && <b style={{ left: `${(p.name.from / (p.to - p.from)) * 100}%`, width: `${((p.name.to - p.name.from) / (p.to - p.from)) * 100}%` }}>{p.bed.name}</b>
          const same = { className: `bed ${look?.look ?? 'way'}${p.divided ? ' divided' : ''}`, style: span(p), title: look?.title }
          return look?.open ? <button key={p.bed!.key} type="button" {...same} aria-label={look.title} aria-pressed={look.pressed} onClick={look.open}>{text}</button>
            : <div key={p.bed?.key ?? `way ${p.from}`} {...same}>{text}</div>
        })}
        {week.squares.map((s) => {
          const { icon, look, label, pressed, open } = ride(s.ride.key)
          return <button key={s.ride.key} type="button" data-ride={s.ride.key} className={`ride ${look}${s.cutLeft ? ' cut-left' : ''}${s.cutRight ? ' cut-right' : ''}`} style={span(s)} aria-label={label} title={label} aria-pressed={pressed} onClick={open}>{s.icon && <Icon name={icon} />}</button>
        })}
        {week.labels.map((l) => <span key={l.key} className="ride-time" aria-hidden="true" style={{ top: tops[l.row], ...(l.left === null ? { right: share(across - l.right!) } : { left: share(l.left) }) }}>{l.text}</span>)}
        {week.cars.map((c) => {
          const { look, name, title, pressed, open } = car(c.wheels.key)
          const long = c.to - c.from
          const words = c.sure ?? { from: c.from, to: c.to }
          const inner = (s: { from: number; to: number }): CSSProperties => ({ left: `${((s.from - c.from) / long) * 100}%`, width: `${((s.to - s.from) / long) * 100}%` })
          const times = [c.wheels.start, c.wheels.end].flatMap((t) => (t ? [t] : [])).join(' – ')
          // The name matters more than the times, which are under the mouse as well.
          const roomy = ((words.to - words.from) / across) * width > name.length * 8.8 + times.length * 8 + 66
          return (
            <button key={c.wheels.key} type="button" className={`wheels ${look}${c.cutLeft ? ' cut-left' : ''}${c.cutRight ? ' cut-right' : ''}`} style={{ top: tops[c.row], ...span(c) }} aria-label={title} title={title} aria-pressed={pressed} onClick={open}>
              {c.sure && <i style={inner(c.sure)} />}
              {c.words && <span className={c.sure ? 'on' : ''} style={inner(words)}><Icon name="car" size={20} /><b>{name}</b>{times && roomy && <small>{times}</small>}</span>}
            </button>
          )
        })}
      </div>
    )
  }
}
