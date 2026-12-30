import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { dateNumber, daysBetween, monthName, shortDay, today, weekday } from '../../../shared/dates'
import { blocksOf, hoursOf, spanOf, type Block, type Timed } from '../../../shared/hours'
import { aboutTime, calendarPages, canMove, endsAtNight, type Entry } from '../../../shared/plan'
import type { Trip } from '../../../shared/types'
import { Icon, iconOf } from '../parts/Icon'
import { AroundContext, useCover } from '../parts/Side'
import { quarter, type useArrange } from '../parts/use-arrange'

/** A part of the way that has no transport yet. */
export interface Gap { key: string; day: string; title: string; open: () => void }
export interface Night { key: string; from: string; to: string; name: string; booked: boolean; pressed: boolean; open: () => void }

/** How high an hour is when there is room, and the least it can be. */
const HOUR = 22, LOW = 17

/** Seven days of the calendar by the hour, on top of the map. It grows with its hours, so the last thing of the day shows as well. */
export function WeekSheet({ trip, showDay, under, onDay, gaps, nights, picked, pick, when, arrange, children }: {
  trip: Trip
  /** The day to have in view. */
  showDay: string | null
  /** Something lies on the map above it and takes some of its room. */
  under: boolean
  onDay: (day: string) => Entry[]; gaps: Gap[]; nights: Night[]; picked: string | undefined; pick: (id: string) => void
  when: (entry: Entry) => string; arrange: ReturnType<typeof useArrange>; children: ReactNode
}) {
  const rows = calendarPages(trip)
  const weekOf = (day: string): number => Math.max(0, rows.findIndex((r) => r.includes(day)))
  const [week, setWeek] = useState(() => weekOf(showDay ?? today()))
  const days = rows[Math.min(week, rows.length - 1)]!
  // The last two weeks can have days in common, and then the one that shows stays.
  useEffect(() => { if (showDay && !days.includes(showDay) && rows.some((r) => r.includes(showDay))) setWeek(weekOf(showDay)) }, [showDay])

  const list = days.map((d) => onDay(d).filter((e) => e.part === 'start' || !endsAtNight(e.item) || e.item.startDate! < trip.startDate))
  const timed = (e: Entry): Timed => {
    const { startDate, endDate, endTime } = e.item
    const later = e.part === 'start' && endDate !== null && endDate !== startDate
    // A car or a festival of several days only shows when it begins and ends. A night train goes on until midnight.
    return { start: e.time, end: e.part === 'end' ? null : later ? (daysBetween(startDate!, endDate) === 1 && e.item.kind !== 'car' ? '' : null) : endTime, about: e.item.behind === null ? aboutTime(e) : null, near: canMove(e) && e.item.behind === null ? e.item.near : null, free: canMove(e) && e.item.behind === null && aboutTime(e) === null }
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
  const things = days.map((d, i) => { const open = gaps.filter((g) => g.day === d); return { d, open, entries: list[i]!, all: [...open.map((): Timed => ({ start: null, end: null })), ...list[i]!.map(timed)] } })
  /** Where everything stands when an hour is this high, and how many hours that takes in all. */
  const layOut = (hour: number): { blocks: Block[][]; long: number } => {
    const blocks = things.map((c) => blocksOf(c.all, from, to, 38 / hour, 30 / hour))
    return { blocks, long: Math.max(to - from, ...blocks.flat().map((x) => x.top + x.height)) }
  }
  const need = Math.ceil(layOut(HOUR).long * HOUR) + 8
  let hour = Math.max(LOW, (high - 8) / (to - from))
  while (hour > LOW && layOut(hour).long * hour > high - 7) hour = Math.max(LOW, hour - 0.25)
  const { blocks: placed, long } = layOut(hour)
  const columns = things.map((c, i) => ({ ...c, blocks: placed[i]! }))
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
  const sheet = useRef<HTMLElement>(null)
  useCover(sheet, !under, true)
  // It never grows over the box with the name of the trip.
  const column = useContext(AroundContext)?.column
  const [roof, setRoof] = useState(0)
  useLayoutEffect(() => {
    const name = column?.querySelector('.trip-box')
    if (!name) return
    const see = new ResizeObserver(() => setRoof(Math.round(name.getBoundingClientRect().bottom)))
    see.observe(name)
    return () => see.disconnect()
  }, [column])
  const share = (n: number): string => `${(n / days.length) * 100}%`

  return (
    <section className="card sheet num" aria-label="Calendar" ref={sheet} style={{ '--need': `${need}px`, '--roof': `${roof}px` } as CSSProperties}>
      <div className="sheet-head">{children}</div>
      <div className="sheet-week" style={cells}>
        <div className="sheet-days">
          {rows.length > 1 && <button className="icon-button" aria-label="The week before" disabled={week === 0} onClick={() => setWeek(week - 1)}><Icon name="chevron" /></button>}
          <div className="cells">{days.map((d) => <div key={d}><b>{dateNumber(d)}</b> {weekday(d)}{(dateNumber(d) === 1 || d === days[0]) && `, ${monthName(d)}`}</div>)}</div>
          {rows.length > 1 && <button className="icon-button" aria-label="The next week" disabled={week >= rows.length - 1} onClick={() => setWeek(week + 1)}><Icon name="chevron" /></button>}
        </div>
        <div className="sheet-hours" ref={box}>
          <div className="hours" style={{ '--hour': `${hour}px`, height: long * hour } as CSSProperties}>
            <div className="hour-names" aria-hidden="true">{Array.from({ length: to - from }, (_, i) => <span key={i} style={{ top: i * hour }}>{`${String(from + i).padStart(2, '0')}:00`}</span>)}</div>
            <div className="cells hour-days">
              {columns.map(({ d, open, entries, blocks }) => {
                const at = (n: number): CSSProperties => ({ top: blocks[n]!.top * hour, height: blocks[n]!.height * hour - 2 })
                return (
                  <div key={d} data-day={d} {...arrange.target(d, (down) => quarter(Math.min(from + down / hour, to - 0.25)))}>
                    {arrange.hour(d) && <i className="lands-at" style={{ top: (hoursOf(arrange.hour(d)!) - from) * hour }} />}
                    {open.map((g, n) => <button key={g.key} className="block gap" style={at(n)} title={`No transport yet, ${g.title}`} onClick={g.open}><b>No transport yet</b></button>)}
                    {entries.map((e, n) => (
                      <button key={e.item.id + e.part} className={`block${e.item.booked ? ' booked' : ''}${e.time ? '' : ' any'}${blocks[open.length + n]!.height * hour < 54 ? ' low' : ''}`} style={at(open.length + n)} title={[e.time && when(e), e.title].filter(Boolean).join(' ')}
                        aria-pressed={e.item.id === picked} data-box={e.item.id} {...arrange.box(e, quarter(from + blocks[open.length + n]!.top))} onClick={() => pick(e.item.id)}>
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
