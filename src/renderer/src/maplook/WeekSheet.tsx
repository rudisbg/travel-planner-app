import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { dateNumber, daysBetween, monthName, shortDay, today, weekday } from '../../../shared/dates'
import { blocksOf, spanOf, type Timed } from '../../../shared/hours'
import { calendarRows, usualTime, type Entry } from '../../../shared/plan'
import type { Trip } from '../../../shared/types'
import { Icon, iconOf } from '../parts/Icon'
import type { useArrange } from '../parts/use-arrange'

/** A part of the way that has no transport yet. */
export interface Gap { key: string; day: string; title: string; open: () => void }
export interface Night { key: string; from: string; to: string; name: string; booked: boolean; pressed: boolean; open: () => void }

/** One week of the calendar by the hour, on top of the map. */
export function WeekSheet({ trip, showDay, onDay, gaps, nights, picked, pick, when, arrange, children }: {
  trip: Trip
  /** The day to have in view. */
  showDay: string | null
  onDay: (day: string) => Entry[]; gaps: Gap[]; nights: Night[]; picked: string | undefined; pick: (id: string) => void
  when: (entry: Entry) => string; arrange: ReturnType<typeof useArrange>; children: ReactNode
}) {
  const rows = calendarRows(trip)
  const weekOf = (day: string): number => Math.max(0, rows.findIndex((r) => r.includes(day)))
  const [week, setWeek] = useState(() => weekOf(showDay ?? today()))
  useEffect(() => { if (showDay && rows.some((r) => r.includes(showDay))) setWeek(weekOf(showDay)) }, [showDay])
  const days = rows[Math.min(week, rows.length - 1)]!
  const inside = (d: string): boolean => d >= trip.startDate && d <= trip.endDate

  const list = days.map((d) => (inside(d) ? onDay(d) : []))
  const timed = (e: Entry): Timed => {
    const { startDate, endDate, endTime } = e.item
    const later = e.part === 'start' && endDate !== null && endDate !== startDate
    // A car or a festival of several days only shows when it begins and ends. A night train goes on until midnight.
    return { start: e.time, end: e.part === 'end' ? null : later ? (daysBetween(startDate!, endDate) === 1 && e.item.kind !== 'car' ? '' : null) : endTime, about: e.item.behind === null ? usualTime(e) : null }
  }
  const { from, to } = spanOf(list.flat().map(timed))

  const box = useRef<HTMLDivElement>(null)
  const [high, setHigh] = useState(330)
  /** How wide the scrollbar is, so the days above it stay over their columns. */
  const [bar, setBar] = useState(0)
  useLayoutEffect(() => {
    const see = new ResizeObserver(([entry]) => {
      setHigh(Math.round(entry!.contentRect.height))
      setBar(box.current!.offsetWidth - box.current!.clientWidth)
    })
    see.observe(box.current!)
    return () => see.disconnect()
  }, [])
  const hour = Math.max(22, (high - 8) / (to - from))
  const columns = days.map((d, i) => {
    const open = gaps.filter((g) => g.day === d), entries = list[i]!
    return { d, open, entries, blocks: blocksOf([...open.map((): Timed => ({ start: null, end: null })), ...entries.map(timed)], from, to, 38 / hour, 30 / hour) }
  })
  const long = Math.max(to - from, ...columns.flatMap((c) => c.blocks.map((x) => x.top + x.height)))
  const cells: CSSProperties = { '--n': days.length, '--bar': `${bar}px` } as CSSProperties
  // What was just picked or added can be in the evening, below what shows.
  const place = picked && columns.some((c) => c.entries.some((e) => e.item.id === picked)) ? `${picked} ${week}` : null
  useEffect(() => {
    const hours = box.current!, block = place && hours.querySelector<HTMLElement>(`[data-box="${CSS.escape(place.split(' ')[0]!)}"]`)
    if (!block) return
    const { top, bottom } = block.getBoundingClientRect(), seen = hours.getBoundingClientRect()
    if (top < seen.top) hours.scrollTop -= seen.top - top + 8
    else if (bottom > seen.bottom) hours.scrollTop += Math.min(bottom - seen.bottom + 8, top - seen.top)
  }, [place, high, long])
  const share = (n: number): string => `${(n / days.length) * 100}%`

  return (
    <section className="card sheet num" aria-label="Calendar">
      <div className="sheet-head">{children}</div>
      <div className="sheet-week" style={cells}>
        <div className="sheet-days">
          {rows.length > 1 && <button className="icon-button" aria-label="The week before" disabled={week === 0} onClick={() => setWeek(week - 1)}><Icon name="chevron" /></button>}
          <div className="cells">{days.map((d) => <div key={d}>{inside(d) && <><b>{dateNumber(d)}</b> {weekday(d)}{(dateNumber(d) === 1 || d === days[0]) && `, ${monthName(d)}`}</>}</div>)}</div>
          {rows.length > 1 && <button className="icon-button" aria-label="The next week" disabled={week >= rows.length - 1} onClick={() => setWeek(week + 1)}><Icon name="chevron" /></button>}
        </div>
        <div className="sheet-hours" ref={box}>
          <div className="hours" style={{ '--hour': `${hour}px`, height: long * hour } as CSSProperties}>
            <div className="hour-names" aria-hidden="true">{Array.from({ length: to - from }, (_, i) => <span key={i} style={{ top: i * hour }}>{`${String(from + i).padStart(2, '0')}:00`}</span>)}</div>
            <div className="cells hour-days">
              {columns.map(({ d, open, entries, blocks }) => {
                const at = (n: number): CSSProperties => ({ top: blocks[n]!.top * hour, height: blocks[n]!.height * hour - 2 })
                return (
                  <div key={d} className={inside(d) ? '' : 'outside'} data-day={d} data-lands={arrange.landing(d, null) || undefined} {...arrange.target(d)}>
                    {open.map((g, n) => <button key={g.key} className="block gap" style={at(n)} title={`No transport yet, ${g.title}`} onClick={g.open}><b>No transport yet</b></button>)}
                    {entries.map((e, n) => (
                      <button key={e.item.id + e.part} className={`block${e.item.booked ? ' booked' : ''}${e.time ? '' : ' any'}${blocks[open.length + n]!.height * hour < 54 ? ' low' : ''}`} style={at(open.length + n)} title={[e.time && when(e), e.title].filter(Boolean).join(' ')}
                        aria-pressed={e.item.id === picked} data-box={e.item.id} data-lands={arrange.landing(d, e.item) || undefined} {...arrange.box(e)} onClick={() => pick(e.item.id)}>
                        {e.time && <small><Icon name={iconOf(e.item.kind)} size={14} />{when(e)}</small>}<b>{e.title}</b>
                      </button>
                    ))}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
        <div className="sheet-nights" aria-label="Nights" role="group">
          {nights.map((n) => {
            const a = Math.max(0, daysBetween(days[0]!, n.from) + 0.5), b = Math.min(days.length, daysBetween(days[0]!, n.to) + 0.5)
            return b > a && <button key={n.key} className={'night' + (n.booked ? ' booked' : '')} aria-pressed={n.pressed} style={{ left: share(a), width: share(b - a) }} title={`${n.name}, ${shortDay(n.from)} to ${shortDay(n.to)}`} onClick={n.open}><Icon name="bed" size={16} /><span>{n.name}</span></button>
          })}
        </div>
      </div>
    </section>
  )
}
