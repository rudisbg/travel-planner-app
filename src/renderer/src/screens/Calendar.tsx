import { useEffect, useMemo, useRef, useState } from 'react'
import { dateNumber, dayRange, daysBetween, longDay, monthName, shortDay, weekday } from '../../../shared/dates'
import { calendarRows, entriesOn, inWeeks, nightBlocks, outsideTrip, stayName } from '../../../shared/plan'
import { money } from '../../../shared/money'
import { parseQuickAdd } from '../../../shared/quickadd'
import { KIND_LABEL, type Item, type Trip } from '../../../shared/types'
import { useApp, useExchange, useTime } from '../app-context'
import { Choices } from '../parts/controls'
import { costLines } from '../parts/cost-text'

type Show = 'all' | 'booked' | 'planned'

export function Calendar({ trip, openItem }: { trip: Trip; openItem?: string }) {
  const { data, editItem } = useApp()
  const time = useTime()
  const [show, setShow] = useState<Show>('all')
  const [picked, setPicked] = useState(openItem)
  const [exporting, setExporting] = useState(false)
  const details = useRef<HTMLElement>(null)
  useEffect(() => { if (openItem) { setPicked(openItem); setShow('all') } }, [openItem])
  useEffect(() => { if (openItem) details.current?.scrollIntoView({ block: 'nearest' }) }, [openItem])

  // Stays that are still being compared live in the Stays tab.
  const items = data.items.filter((i) => i.tripId === trip.id && (i.kind !== 'stay' || i.booked))
  const shown = items.filter((i) => show === 'all' || i.booked === (show === 'booked'))
  const current = items.find((i) => i.id === picked)
  const rows = calendarRows(trip)
  const columns = { '--n': rows[0]!.length } as React.CSSProperties
  const weeks = inWeeks(trip)
  const inTrip = (day: string): boolean => day >= trip.startDate && day <= trip.endDate
  const month = (day: string): string => (dateNumber(day) === 1 || day === trip.startDate ? monthName(day) : '')
  const loose = shown.filter((i) => !i.startDate || (i.kind !== 'stay' && outsideTrip(trip, i) && !dayRange(trip.startDate, trip.endDate).some((d) => entriesOn([i], d).length)))
  const pick = (id: string): void => {
    setPicked(id)
    requestAnimationFrame(() => details.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }

  return (
    <div className="stack">
      <QuickAdd trip={trip} onAdded={(id) => { setPicked(id); setShow('all') }} />

      <div className="row">
        <Choices label="Show" options={[['all', 'All'], ['booked', 'Booked'], ['planned', 'Planned']]} value={show} onPick={setShow} />
        <div className="row push">
          <button className="plain-button" onClick={() => editItem(trip, null)}>Add with details</button>
          <button className="plain-button" aria-expanded={exporting} onClick={() => setExporting(!exporting)}>Export to Google Calendar</button>
        </div>
      </div>
      {exporting && <ExportCard trip={trip} />}

      <div className="card grid-card">
        {weeks && <div className="week-days cells" style={columns}>{rows[0]!.map((d) => <div key={d}>{weekday(d)}</div>)}</div>}
        {rows.map((days) => (
          <div className="week" key={days[0]} style={columns}>
            <div className="cells heads">
              {days.map((d) => (!inTrip(d) ? <div key={d} className="outside" /> : weeks
                ? <div key={d}><b>{dateNumber(d)}</b> {month(d)}</div>
                : <div key={d}><b>{dateNumber(d)}</b> {weekday(d)}{dateNumber(d) === 1 && `, ${monthName(d)}`}</div>))}
            </div>
            <div className="cells bodies">
              {days.map((d) => (!inTrip(d) ? <div key={d} className="outside" /> :
                <div key={d}>
                  {entriesOn(shown, d).map((e) => (
                    <button key={e.item.id + e.part} className={'event' + (e.item.booked ? ' booked' : '')} aria-pressed={e.item.id === picked} onClick={() => pick(e.item.id)}>
                      <small className="num">{e.time ? time(e.time) : 'Any time'}</small>
                      <b>{e.title}</b>
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <Nights trip={trip} days={days} items={shown} picked={picked} onPick={pick} hideGaps={show !== 'all'} />
          </div>
        ))}
      </div>

      {loose.length > 0 && (
        <section className="card">
          <h2>Not on the calendar yet</h2>
          <div className="undated">
            {loose.map((i) => (
              <button key={i.id} className={'event' + (i.booked ? ' booked' : '')} aria-pressed={i.id === picked} onClick={() => pick(i.id)}>
                <small>{i.startDate ? `${shortDay(i.startDate)}, outside the trip` : KIND_LABEL[i.kind]}</small><b>{i.title}</b>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="card" ref={details} aria-label="Details">
        {current ? <Details trip={trip} item={current} /> : <p>{items.length ? 'Pick something on the calendar to see its details.' : 'Nothing here yet. Add your first booking with one sentence above.'}</p>}
      </section>
    </div>
  )
}

function QuickAdd({ trip, onAdded }: { trip: Trip; onAdded: (id: string) => void }) {
  const { act, data: { settings: { currency, dateFormat } } } = useApp()
  const time = useTime()
  const [text, setText] = useState('')
  const [said, setSaid] = useState('')
  const read = useMemo(() => parseQuickAdd(text, trip, currency), [text, trip, currency, dateFormat])

  const add = async (): Promise<void> => {
    if (!read || read.problem) return
    const { problem: _, hint: __, ...fields } = read
    const done = await act('addItem', trip.id, fields)
    if (!done) return
    setText('')
    setSaid(`${read.title} added on ${longDay(read.startDate!)}.`)
    onAdded(done.value)
  }

  const chips: [string, string][] = !read ? [] : ([
    read.title && ['Kind', KIND_LABEL[read.kind]],
    read.title && ['Title', read.title],
    read.startDate && [read.endDate ? 'From' : 'Day', longDay(read.startDate)],
    read.startTime && ['Time', time(read.startTime)],
    read.endDate && ['To', longDay(read.endDate)],
    read.endTime && ['Until', time(read.endTime)],
    (read.place || read.endPlace) && ['Place', [read.place, read.endPlace].filter(Boolean).join(' to ')],
    read.price !== null && ['Price', money(read.price, read.currency) + (trip.people > 1 ? ' per person' : '')],
    read.booked && ['Status', 'Booked']
  ].filter(Boolean) as [string, string][])

  return (
    <section className="card quick">
      <form onSubmit={(e) => { e.preventDefault(); void add() }}>
        <label htmlFor="quick">Add something in one sentence</label>
        <div className="row">
          <input id="quick" value={text} autoComplete="off" spellCheck={false} placeholder="What, day, time and price" onChange={(e) => { setText(e.target.value); setSaid('') }} />
          <button className="main-button" disabled={!read || Boolean(read.problem)}>Add</button>
        </div>
      </form>
      <div className="row reading" role="status">
        {chips.map(([k, v]) => <span className="chip" key={k}><span>{k}</span> {v}</span>)}
        {read?.problem ? <span className="warn">{read.problem}</span> : read?.hint ? <span>{read.hint}</span> : said && <b>{said}</b>}
      </div>
    </section>
  )
}

/** The strip under the days that shows where each night is spent. A block runs from midday to midday. */
function Nights({ trip, days, items, picked, onPick, hideGaps }: {
  trip: Trip; days: string[]; items: Item[]; picked?: string; onPick: (id: string) => void; hideGaps: boolean
}) {
  const { go } = useApp()
  // Blocks are worked out for the whole trip and cut to this row, so one can run on into the next row.
  const at = (day: string): number => Math.min(Math.max(daysBetween(days[0]!, day) + 0.5, 0), days.length)
  const blocks = nightBlocks(trip, items).filter((b) => at(b.to) > at(b.from))
  if (!blocks.length) return null
  return (
    <div className="nights">
      {blocks.map((b) => {
        const wide = at(b.to) - at(b.from)
        const style = { left: `calc(${(at(b.from) / days.length) * 100}% + 3px)`, width: `calc(${(wide / days.length) * 100}% - 6px)` }
        if (!b.stay) {
          if (hideGaps) return null
          return <button key={b.from} className="night none" style={style} onClick={() => go({ at: 'trip', id: trip.id, tab: 'stays' })}>{wide > 1 ? 'No stay booked yet' : 'No stay'}</button>
        }
        const stay = b.stay
        return (
          <button key={b.from} className="night" style={style} aria-pressed={stay.id === picked} onClick={() => onPick(stay.id)}>
            {[stayName(stay), stay.place && stay.title].filter(Boolean).join(', ')}
          </button>
        )
      })}
    </div>
  )
}

function Details({ trip, item }: { trip: Trip; item: Item }) {
  const { act, editItem, removeItem, say } = useApp()
  const time = useTime()
  const cost = costLines(item, trip.people, useExchange())
  const when = (day: string | null, at: string | null): string => [day && longDay(day), at && time(at)].filter(Boolean).join(', ')
  const end = when(item.endDate === item.startDate ? null : item.endDate, item.endTime)
  const zone = (z: string | null): string => (z && z !== trip.timeZone ? ` (${z.split('/').at(-1)!.replaceAll('_', ' ')} time)` : '')
  const line = item.startDate ? when(item.startDate, item.startTime) + zone(item.startZone) + (end ? ` to ${end}${zone(item.endZone)}` : '') : 'No day yet'
  const attach = async (): Promise<void> => {
    const done = await act('attachTickets', item.id)
    if (done?.value) say({ text: done.value === 1 ? 'Ticket attached.' : `${done.value} files attached.` })
  }
  const toggle = async (): Promise<void> => {
    if (!(await act('changeItem', item.id, { booked: !item.booked })) || item.kind !== 'stay') return
    say({ text: `${item.title} is back in the Stays tab.`, undo: () => void act('changeItem', item.id, { booked: true }) })
  }
  return (
    <div className="details">
      <div>
        <h2>{item.title}</h2>
        <div style={{ fontWeight: 600 }}>{KIND_LABEL[item.kind]}, {line}</div>
        <div className="row" style={{ marginTop: 4 }}>
          <span className={'tag' + (item.booked ? ' booked' : '')}>{item.booked ? 'Booked' : 'Planned'}</span>
          {item.source === 'ai' && <span className="tag ai">Added by AI</span>}
        </div>
        <p className="info">{item.info || <span className="soft">No instructions yet.</span>}</p>
      </div>
      <dl className="facts-list">
        <dt>Place</dt><dd>{[item.place, item.endPlace].filter(Boolean).join(' to ') || 'Not set'}</dd>
        <dt>Reference</dt><dd>{item.reference || 'None'}</dd>
        <dt>Price</dt><dd className="num">{cost ? <>{cost.total}{cost.rest.map((r) => <small key={r}>{r}</small>)}</> : 'Not set'}</dd>
        {item.link && <><dt>Link</dt><dd><button className="link-button" onClick={() => void act('openLink', item.link)}>Open {hostOf(item.link)}</button></dd></>}
        <dt>Ticket</dt>
        <dd>
          {item.tickets.map((t) => (
            <div className="ticket" key={t.id}>
              <button className="link-button" onClick={() => void act('openTicket', t.id)}>{t.name}</button>
              <button className="link-button" style={{ fontWeight: 500 }} aria-label={`Detach ${t.name}`} onClick={() => void act('removeTicket', t.id)}>Detach</button>
            </div>
          ))}
          <button className="link-button" onClick={() => void attach()}>{item.tickets.length ? 'Attach another file' : 'Attach a file'}</button>
        </dd>
      </dl>
      <div className="buttons">
        <button className="main-button" onClick={() => editItem(trip, item)}>Edit</button>
        <button className="plain-button" onClick={() => void toggle()}>{item.kind === 'stay' ? 'Not booked after all' : item.booked ? 'Mark as planned' : 'Mark as booked'}</button>
        <button className="plain-button" onClick={() => removeItem(item)}>Remove</button>
      </div>
    </div>
  )
}

const hostOf = (link: string): string => {
  try { return new URL(link).hostname.replace(/^www\./, '') } catch { return 'the link' }
}

function ExportCard({ trip }: { trip: Trip }) {
  const { act } = useApp()
  const [what, setWhat] = useState<'booked' | 'all'>('booked')
  const [saved, setSaved] = useState('')
  return (
    <section className="card" aria-label="Export to Google Calendar">
      <h2>Export to Google Calendar</h2>
      <p style={{ margin: '6px 0 12px', maxWidth: '68ch' }}>The app saves a calendar file, and you import it in Google Calendar. Later changes here need a new export.</p>
      <div className="row">
        <Choices label="What to export" options={[['booked', 'Only what is booked'], ['all', 'Planned things too']]} value={what} onPick={(v) => { setWhat(v); setSaved('') }} />
        <button className="main-button" onClick={() => void act('exportCalendar', trip.id, what === 'booked').then((r) => r?.value && setSaved(r.value))}>Save the file</button>
      </div>
      {saved && (
        <ol style={{ marginTop: 14, paddingLeft: 22, listStyle: 'decimal' }}>
          <li><b>{saved}</b> is saved.</li>
          <li><button className="link-button" onClick={() => void act('openGoogleImport')}>Open the import page of Google Calendar</button></li>
          <li>Choose the file there, pick a calendar and press Import. A separate calendar for trips makes it easy to clear and import again.</li>
        </ol>
      )}
    </section>
  )
}
