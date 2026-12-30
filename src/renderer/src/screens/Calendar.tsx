import { useEffect, useMemo, useRef, useState } from 'react'
import { ACTIVITY_KINDS, categoryLine, categoryOf } from '../../../shared/categories'
import { dayRange, longDay, shortDay, today } from '../../../shared/dates'
import { endsAtNight, entriesOn, nightBlocks, outsideTrip, stayName, type Entry } from '../../../shared/plan'
import { money } from '../../../shared/money'
import { parseQuickAdd } from '../../../shared/quickadd'
import { partTitle, wayOf } from '../../../shared/transport'
import { KIND_LABEL, TRAVEL_KINDS, type Item, type Trip } from '../../../shared/types'
import { minutesUnderway, spell, sureZones, zonesOf } from '../../../shared/where'
import { useApp, useExchange } from '../app-context'
import { Choices } from '../parts/controls'
import { lightUp } from '../parts/light-up'
import { costLines } from '../parts/cost-text'
import { iconOfWay } from '../parts/Icon'
import { TripDays, useTripLine } from '../parts/TripLine'
import { useArrange } from '../parts/use-arrange'
import { useOnce } from '../parts/use-once'
import { aroundTrip } from '../map/use-route'
import { WeekSheet } from '../maplook/WeekSheet'
import { useOnMap } from '../parts/Side'

type Show = 'all' | 'booked' | 'planned'

export function Calendar({ trip, openItem }: { trip: Trip; openItem?: string }) {
  const { data, editItem, go } = useApp()
  const [show, setShow] = useState<Show>('all')
  const [picked, setPicked] = useState(openItem)
  const [exporting, setExporting] = useState(false)
  const details = useRef<HTMLElement>(null)
  useEffect(() => { if (openItem) { setPicked(openItem); setShow('all') } }, [openItem])
  useEffect(() => { if (openItem) { details.current?.scrollIntoView({ block: 'nearest' }); lightUp(openItem) } }, [openItem])

  // Stays that are still being compared live in the Stays tab.
  const items = data.items.filter((i) => i.tripId === trip.id && (i.kind !== 'stay' || i.booked))
  const shown = items.filter((i) => show === 'all' || i.booked === (show === 'booked'))
  const current = items.find((i) => i.id === picked)
  const loose = shown.filter((i) => !i.startDate || (i.kind !== 'stay' && outsideTrip(trip, i) && !dayRange(trip.startDate, trip.endDate).some((d) => entriesOn([i], d).length)))
  const pick = (id: string): void => {
    setPicked(id)
    requestAnimationFrame(() => details.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }

  const added = (id: string): void => { setPicked(id); setShow('all'); lightUp(id) }

  // Whatever takes you further is on the line under the days, and everything else is in its day.
  const onMap = useOnMap()
  const onDay = (day: string): Entry[] => entriesOn(shown, day).filter(({ item }) => onMap || (item.kind !== 'car' && !TRAVEL_KINDS.includes(item.kind)))
  const arrange = useArrange(trip, items, onDay)
  const when = ({ item, part, time: at }: Entry): string => (!at ? 'Any time' : part === 'start' && item.endTime && (!item.endDate || item.endDate === item.startDate || (onMap && endsAtNight(item))) ? `${at} – ${item.endTime}` : at)
  const dated = shown.filter((i) => i.startDate && (i.endDate ?? i.startDate) >= trip.startDate && i.startDate <= trip.endDate)
  const nights = nightBlocks(trip, shown).filter((b) => b.stay || show === 'all')
  const itemOf = (id: string): Item => dated.find((i) => i.id === id)!
  const about = (i: Item): string => [i.title, [i.startTime, i.endTime].filter(Boolean).join(' – ')].filter(Boolean).join(', ')
  const line = useTripLine({
    trip, width: 1180,
    rides: dated.filter((i) => TRAVEL_KINDS.includes(i.kind)).map((i) => ({ key: i.id, day: i.startDate!, start: i.startTime, endDay: i.endDate ?? i.startDate!, end: i.endTime, from: i.place, to: i.endPlace, name: 'Any time' })),
    beds: nights.map((b) => ({ key: b.from, name: b.stay ? stayName(b.stay) : 'No stay booked yet', from: b.from, to: b.to })),
    cars: dated.filter((i) => i.kind === 'car').map((i) => ({ key: i.id, from: i.startDate!, start: i.startTime, to: i.endDate ?? i.startDate!, end: i.endTime, sure: true })),
    ride: (id) => { const i = itemOf(id); return { icon: iconOfWay(wayOf(i.kind)), look: i.booked ? 'booked' : 'planned', label: about(i), pressed: id === picked, open: () => pick(id) } },
    bed: (from) => {
      const { stay } = nights.find((b) => b.from === from)!
      return stay ? { look: 'booked', title: [stayName(stay), stay.place && stay.title].filter(Boolean).join(', '), pressed: stay.id === picked, open: () => pick(stay.id) }
        : { look: 'none', title: 'No stay booked yet', open: () => go({ at: 'trip', id: trip.id, tab: 'stays' }) }
    },
    car: (id) => { const i = itemOf(id); return { look: i.booked ? 'booked' : 'planned', name: i.title, title: about(i), pressed: id === picked, open: () => pick(id) } }
  })

  if (onMap) {
    const dates = (i: Item): string => (i.startDate ? `${i.title}, ${shortDay(i.startDate)}, outside the trip` : i.title)
    return <>
      <WeekSheet trip={trip} showDay={current?.startDate ?? null} under={current !== undefined || exporting} onDay={onDay} picked={picked} pick={pick} when={when} arrange={arrange}
        gaps={show === 'all' ? aroundTrip(data, trip).parts.filter((p) => p.state === 'gap' && trip.endDate >= today()).map((p) => ({ key: p.key, day: p.day, title: partTitle(p), open: () => go({ at: 'trip', id: trip.id, tab: 'transport', part: p.key }) })) : []}
        nights={nights.map((b) => ({ key: b.from, from: b.from, to: b.to, name: b.stay ? b.stay.title : 'No stay booked yet', booked: Boolean(b.stay), pressed: b.stay?.id === picked && b.stay !== null, open: () => (b.stay ? pick(b.stay.id) : go({ at: 'trip', id: trip.id, tab: 'stays' })) }))}>
        <QuickAdd trip={trip} onAdded={added} />
        <Choices label="Show" options={[['all', 'All'], ['booked', 'Booked'], ['planned', 'Planned']]} value={show} onPick={setShow} />
        <button className="plain-button" onClick={() => editItem(trip, null)}>Add with details</button>
        <button className="plain-button" aria-expanded={exporting} onClick={() => setExporting(!exporting)}>Export to Google Calendar</button>
        {loose.length > 0 && <div className="row loose"><b>Without a day</b>{loose.map((i) => <button key={i.id} className="block any" aria-pressed={i.id === picked} {...arrange.loose(i)} onClick={() => pick(i.id)}>{dates(i)}</button>)}</div>}
      </WeekSheet>
      {exporting ? <div className="beside"><ExportCard trip={trip} /></div> : current && (
        <section className="card beside" ref={details} aria-label="Details">
          <button className="icon-button close" aria-label="Close" onClick={() => setPicked(undefined)}>✕</button>
          <Details trip={trip} item={current} />
        </section>
      )}
    </>
  }

  return (
    <div className="stack">
      <QuickAdd trip={trip} onAdded={added} />

      <div className="row">
        <Choices label="Show" options={[['all', 'All'], ['booked', 'Booked'], ['planned', 'Planned']]} value={show} onPick={setShow} />
        <div className="row push">
          <button className="plain-button" onClick={() => editItem(trip, null)}>Add with details</button>
          <button className="plain-button" aria-expanded={exporting} onClick={() => setExporting(!exporting)}>Export to Google Calendar</button>
        </div>
      </div>
      {exporting && <ExportCard trip={trip} />}

      <TripDays trip={trip} label="Calendar" least={128}>{(days, r) => <>
        <div className="cells bodies">
          {days.map((d) => (
            <div key={d} data-day={d} data-lands={arrange.landing(d, null) || undefined} {...arrange.target(d)}>
              {onDay(d).map((e) => (
                <button key={e.item.id + e.part} className={'event' + (e.item.booked ? ' booked' : '')} aria-pressed={e.item.id === picked} data-box={e.item.id} data-lands={arrange.landing(d, e.item) || undefined} {...arrange.box(e)} onClick={() => pick(e.item.id)}>
                  <small className="num">{when(e)}</small>
                  <b>{e.title}</b>
                </button>
              ))}
            </div>
          ))}
        </div>
        {line(r)}
      </>}</TripDays>

      {loose.length > 0 && (
        <section className="card">
          <h2>Not on the calendar yet</h2>
          <div className="undated">
            {loose.map((i) => (
              <button key={i.id} className={'event' + (i.booked ? ' booked' : '')} aria-pressed={i.id === picked} {...arrange.loose(i)} onClick={() => pick(i.id)}>
                <small>{i.startDate ? `${shortDay(i.startDate)}, outside the trip` : KIND_LABEL[i.kind]}</small><b>{i.title}</b>
              </button>
            ))}
          </div>
        </section>
      )}

      {(current || !items.length) && <section className="card" ref={details} aria-label="Details">
        {current ? <Details trip={trip} item={current} /> : <p>Nothing here yet. Add your first booking with one sentence above.</p>}
      </section>}
    </div>
  )
}

function QuickAdd({ trip, onAdded }: { trip: Trip; onAdded: (id: string) => void }) {
  const { act, data: { settings: { currency, dateFormat } } } = useApp()
  const [text, setText] = useState('')
  const [said, setSaid] = useState('')
  const read = useMemo(() => parseQuickAdd(text, trip, currency), [text, trip, currency, dateFormat])

  const add = useOnce(async (): Promise<void> => {
    if (!read || read.problem) return
    const { problem: _, hint: __, ...fields } = read
    const done = await act('addItem', trip.id, fields)
    if (!done) return
    setText('')
    setSaid(`${read.title} added on ${longDay(read.startDate!)}.`)
    onAdded(done.value)
  // The sentence is gone once it is added, so the next one can come at once.
  }, 0)

  const guess = read?.title ? categoryOf(read) : null
  const chips: [string, string][] = !read ? [] : ([
    read.title && ['Kind', KIND_LABEL[read.kind]],
    read.title && ['Title', read.title],
    read.startDate && [read.endDate ? 'From' : 'Day', longDay(read.startDate)],
    read.startTime && ['Time', read.startTime],
    read.endDate && ['To', longDay(read.endDate)],
    read.endTime && ['Until', read.endTime],
    (read.place || read.endPlace) && ['Place', [read.place, read.endPlace].filter(Boolean).join(' to ')],
    guess && !(guess.type === 'food' && read.kind === 'food' && guess.kind === 'Restaurant') && ['Category', categoryLine(guess.type, guess.kind)],
    read.price !== null && ['Price', money(read.price, read.currency) + (trip.people > 1 ? ' per person' : '')],
    read.booked && ['Status', 'Booked']
  ].filter(Boolean) as [string, string][])

  return (
    <section className="card quick">
      <form onSubmit={(e) => { e.preventDefault(); add() }}>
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

function Details({ trip, item }: { trip: Trip; item: Item }) {
  const { act, data, editItem, go, removeItem, say } = useApp()
  const cost = costLines(item, trip.people, useExchange())
  const when = (day: string | null, at: string | null): string => [day && longDay(day), at].filter(Boolean).join(', ')
  const end = when(item.endDate === item.startDate ? null : item.endDate, item.endTime)
  const travels = TRAVEL_KINDS.includes(item.kind)
  const places = data.places.filter((p) => p.tripId === trip.id)
  const zones = zonesOf(item, trip, places)
  const zone = (z: string): string => (z !== trip.timeZone || zones.start !== zones.end ? ` (${z.split('/').at(-1)!.replaceAll('_', ' ')} time)` : '')
  const under = travels && sureZones(item, places) ? minutesUnderway(item, zones) : null
  const line = item.startDate ? when(item.startDate, item.startTime) + (item.startTime ? zone(zones.start) : '') + (end ? ` to ${end}${item.endTime ? zone(zones.end) : ''}` : '') : 'No day yet'
  const unpinned = ACTIVITY_KINDS.includes(item.kind) && (item.lat === null || item.pin === 'none') && !data.spots.some((s) => s.itemId === item.id)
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
        {item.info && <p className="info">{item.info}</p>}
      </div>
      <dl className="facts-list">
        {(item.place || item.endPlace || unpinned) && <><dt>Place</dt><dd>{[item.place, item.endPlace].filter(Boolean).join(' to ')}{unpinned && <button className="link-button pin-it" onClick={() => go({ at: 'trip', id: trip.id, tab: 'map', pin: item.id })}>Pin on map</button>}</dd></>}
        {under !== null && <><dt>On the way</dt><dd className="num">{spell(under)}</dd></>}
        {item.category && <><dt>Category</dt><dd>{categoryLine(item.category, item.subcategory)}</dd></>}
        {item.reference && <><dt>Reference</dt><dd>{item.reference}</dd></>}
        {cost && <><dt>Price</dt><dd className="num">{cost.total}{cost.rest.map((r) => <small key={r}>{r}</small>)}</dd></>}
        {item.link && <><dt>Link</dt><dd><button className="link-button" onClick={() => void act('openLink', item.link)}>Open {hostOf(item.link)}</button></dd></>}
        <dt>Ticket</dt>
        <dd>
          {item.tickets.map((t) => (
            <div className="ticket" key={t.id}>
              <button className="link-button" onClick={() => void act('openTicket', t.id)}>{t.name}</button>
              <button className="link-button" style={{ fontWeight: 500 }} aria-label={`Detach ${t.name}`} onClick={() => void act('removeTicket', t.id).then((done) => done && say({ text: `${t.name} detached.`, undo: () => void act('restoreTicket', t.id) }))}>Detach</button>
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
