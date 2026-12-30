import { useEffect, useRef, useState, type ReactNode } from 'react'
import { longDay, shortDay } from '../../../shared/dates'
import { money } from '../../../shared/money'
import { fliesHome } from '../../../shared/hops'
import { cornersOf, distance, sameName, type Point } from '../../../shared/spots'
import {
  NO_TRANSPORT, blankRental, daysIn, legCost, legItem, needsBooking, openRentals, otherTravel, partTitle, partsOf, pickedOffer, rentalSpan, arrivalDay, timingOf, transportCost, wayName, WAYS, WAY_LABEL,
  type Leg, type Part, type Transport as Plan, type Way
} from '../../../shared/transport'
import { TRAVEL_KINDS, type Item, type Trip } from '../../../shared/types'
import { useApp, useExchange } from '../app-context'
import { MapView, useMap } from '../map/MapView'
import { Route } from '../map/marks'
import { howLong, knownHome, useRoute, type MapWay, type TripRoute } from '../map/use-route'
import { costLines } from '../parts/cost-text'
import { CurrencySelect } from '../parts/controls'
import { Check, NotesField, NumberField, Switch, TextField, TimeField } from '../parts/fields'
import { Icon, iconOfWay } from '../parts/Icon'
import { Side, useCover, useLight, useOnMap } from '../parts/Side'
import { useDraft } from '../parts/use-draft'
import { CityCard, blankCity } from './CityCard'
import { DayLine } from './DayLine'
import { readQuick } from './quick'
import { RentalCard } from './RentalCard'

/** What is open on the right: a part of the way, the tickets of a city, or in the Map look what is no part of the way. "nothing" is there too, to see the map. */
type Open = { part: string } | { city: string } | 'other' | 'nothing'
/** What was last open, for each trip, so it is still there after a visit to another tab. */
const lastOpen = new Map<string, Open>()

const STATE_TEXT: Record<Part['state'], string> = { gap: 'choose how to go', picked: 'not booked yet', booked: 'booked', sorted: 'no booking needed' }

/** Everything the cards need to change how the trip gets around. */
export interface Editing {
  trip: Trip
  plan: Plan
  parts: Part[]
  change: (fn: (plan: Plan) => Plan) => void
  /** The plan with the last changes in it, also the ones made a moment ago. */
  latest: () => Plan
}

export function Transport({ trip, start }: { trip: Trip; start?: string }) {
  const { data, act } = useApp()
  const ex = useExchange()
  const onMap = useOnMap()
  const items = data.items.filter((i) => i.tripId === trip.id)
  const [chosen, setChosen] = useState<Open | undefined>(() => {
    if (start) lastOpen.set(trip.id, { part: start })
    return lastOpen.get(trip.id)
  })
  // A flight from or to home is only drawn after a click on it, because the map has to go far out for it.
  const picked = typeof chosen === 'object' && 'part' in chosen ? chosen.part : null
  const found = useRoute(trip, picked)
  const { list, route, passing } = found
  const [menu, setMenu] = useState(false)
  const [large, setLarge] = useState(false)

  const { value: plan, change, latest } = useDraft<Plan>(data.transport[trip.id] ?? NO_TRANSPORT, (next) => act('saveTransport', trip.id, next))

  const parts = partsOf(trip, list, items, plan)
  const editing: Editing = { trip, plan, parts, change, latest }
  // In the Classic look a long trip has many weeks above the box that was asked for.
  const right = useRef<HTMLDivElement>(null)
  const see = (): void => { if (!onMap) requestAnimationFrame(() => right.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })) }
  const show = (open: Open, withMenu = false): void => { lastOpen.set(trip.id, open); setChosen(open); setMenu(withMenu); see() }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (start) see() }, [start])
  const city = typeof chosen === 'object' && 'city' in chosen ? list.find((s) => sameName(s.name, chosen.city))?.name : undefined
  // What opens by itself stays open while it is being filled in, instead of moving on to the next gap.
  const [first] = useState(() => (parts.find((p) => p.state === 'gap') ?? parts.find((p) => p.state === 'picked') ?? parts[0]!).key)
  const open = picked ?? first
  const other = otherTravel(items, parts)
  const others = onMap && chosen === 'other' && other.length > 0
  const part = city || others || (onMap && chosen === 'nothing') ? undefined : parts.find((p) => p.key === open) ?? parts.find((p) => p.state === 'gap') ?? parts[0]!
  const gaps = parts.filter((p) => p.state === 'gap').length
  const waiting = parts.filter((p) => p.state === 'picked').length
  const cost = transportCost(trip, list, parts, plan, ex, other)
  useLight(part?.key ?? null, part?.key === picked)
  // In the Map look a second click closes it again, so the whole route shows.
  const closed = onMap && !part && !city && !others
  const showPart = (p: Part): void => (onMap && p.key === part?.key && (p.key === picked || !fliesHome(p)) ? show('nothing') : show({ part: p.key }, p.state === 'gap'))
  const page = useRef<HTMLDivElement>(null)
  // A flight home needs all the room that the card leaves.
  useCover(page, closed || (part !== undefined && part.key === picked && fliesHome(part)), false)
  useEffect(() => {
    if (!onMap || closed) return
    const leave = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open], :popover-open')) return
      const field = document.activeElement
      if (menu) setMenu(false)
      // Leaving a field saves what is in it. The next Esc closes the box.
      else if (field instanceof HTMLElement && field.matches('input:not([type="checkbox"]), textarea, select')) field.blur()
      else { lastOpen.set(trip.id, 'nothing'); setChosen('nothing') }
    }
    window.addEventListener('keydown', leave)
    return () => window.removeEventListener('keydown', leave)
  }, [onMap, closed, menu, trip.id])

  return (
    <div className="stack transport" ref={page}>
      <Side label="Getting around">
      <div className="row stays-head">
        <div>
          <h2>Getting around</h2>
          <div>{[gaps ? `${gaps === 1 ? '1 gap' : `${gaps} gaps`} without transport` : 'No gaps', waiting > 0 && `${waiting} not booked yet`].filter(Boolean).join(', ')}</div>
        </div>
        <div className="push sum num">
          <b>{money(cost.total, ex.currency)}</b>
          <div>
            {trip.people > 1 && `${money(cost.perPerson, ex.currency)} per person`}
            {cost.unknown > 0 && `${trip.people > 1 ? ', ' : ''}${cost.unknown === 1 ? '1 price' : `${cost.unknown} prices`} left out without an exchange rate`}
          </div>
        </div>
      </div>
      </Side>

      <div className="around-top">
        <DayLine trip={trip} list={list} plan={plan} parts={parts} items={items} open={part?.key} onPart={showPart} />
        {!onMap && <div className="mini route">
          {route.length
            ? <MapView label="Route of the trip" corners={cornersOf([...route, ...passing])} padding={{ top: 40, bottom: 94, left: 64, right: 64 }} unit={data.settings.distance}><Route route={route} passing={passing} ways={found.ways} lit={litKey(part, found)} /></MapView>
            : <p>The route shows here once its places are on the map.</p>}
          {route.length > 0 && <button aria-label="Enlarge the map" onClick={() => setLarge(true)}><i><Icon name="grow" size={20} /></i></button>}
          {route.length > 0 && <MapNote part={part} ways={found.ways} />}
        </div>}
      </div>

      <div className="around">
        <Journey onMap={onMap}>
          {parts.map((p) => {
            const stretch = list[p.index]
            const days = stretch && daysIn(list, stretch.name)
            const tickets = stretch && plan.tickets.find((t) => sameName(t.city, stretch.name))
            const covered = days?.filter((d) => tickets?.on[d]).length ?? 0
            return [
              <PartButton key={p.key} part={p} way={found.ways.find((w) => w.key === p.key)} plan={plan} parts={parts} on={p === part} onOpen={() => showPart(p)} />,
              stretch && (
                <button key={'stop ' + p.key} className="stop-line" aria-pressed={city === stretch.name} onClick={() => show(onMap && city === stretch.name ? 'nothing' : { city: stretch.name })}>
                  <i /><b>{stretch.name}</b>
                  <small>{stretch.from === stretch.to ? shortDay(stretch.from) : `${shortDay(stretch.from)} to ${shortDay(stretch.to)}`}</small>
                  <small className="tickets">{tickets && covered > 0 ? `City tickets: ${covered} of ${days!.length} ${days!.length === 1 ? 'day' : 'days'}` : tickets ? 'City tickets' : 'Add city tickets'}</small>
                </button>
              )
            ]
          })}
          {onMap && other.length > 0 && <button className="part-line other-line" aria-pressed={others} onClick={() => show(others ? 'nothing' : 'other')}>
            <span><b>Other travel</b><small>{other.length === 1 ? other[0]!.title : `${other.length} trips`}</small></span>
          </button>}
        </Journey>
        {!closed && <div className="around-right" ref={right}>
          {onMap && <button className="icon-button close" aria-label="Close" onClick={() => show('nothing')}>✕</button>}
          {part && <PartCard key={part.key} part={part} editing={editing} menu={menu} onMenu={setMenu} />}
          {part?.rental && <RentalCard key={part.rental.id} rental={part.rental} editing={editing} />}
          {city && <CityCard key={city} city={city} days={daysIn(list, city)} tickets={plan.tickets.find((t) => sameName(t.city, city)) ?? blankCity(city, ex.currency)} editing={editing} />}
          {(onMap ? others : other.length > 0) && <section className="card other-travel" aria-label="Other travel">
            <h2>Other travel</h2>
            {other.map((i) => <InCalendar key={i.id} item={i} part={null} editing={editing} />)}
          </section>}
        </div>}
      </div>
      {large && <LargeMap found={found} parts={parts} open={part?.key} onPart={(p) => show({ part: p.key })} onClose={() => setLarge(false)} />}
    </div>
  )
}

const Journey = ({ onMap, children }: { onMap: boolean; children: ReactNode }) => (onMap
  ? <Side className="journey-box"><nav className="journey num" aria-label="Journey">{children}</nav></Side>
  : <nav className="card journey num" aria-label="Journey">{children}</nav>)

/** The part to point out on the map. A part to or from home isn't on it. */
const litKey = (part: Part | undefined, { ways }: TripRoute): string | null => ways.find((w) => w.key === part?.key && w.lines.length)?.key ?? null

function wayFacts(way: MapWay | undefined, unit: 'km' | 'miles', part: Part): string {
  if (!way?.meters) return ''
  const by = part.way === null || ['car', 'own'].includes(part.way) ? ' by car' : ''
  return [distance(way.meters, unit), way.minutes !== null && howLong(way.minutes) + by].filter(Boolean).join(', ')
}

function MapNote({ part, ways }: { part: Part | undefined; ways: MapWay[] }) {
  const { distance: unit } = useApp().data.settings
  const way = ways.find((w) => w.key === part?.key)
  if (part && way?.meters) return <p className="map-chip num"><small>{partTitle(part)}</small>{wayFacts(way, unit, part)}</p>
  // A flight from or to home is no part of what the distances add up to.
  if (way?.home) return null
  const all = ways.reduce((sum, w) => sum + (w.meters ?? 0), 0)
  return all > 0 && ways.every((w) => w.home || w.meters) ? <p className="map-chip num"><small>The whole route</small>{distance(all, unit)} in all</p> : null
}

const LARGE_ROOM = { top: 70, bottom: 70, left: 340, right: 90 }
/** Goes further out when a flight home comes on the map, and back when it leaves. */
function Reach({ points }: { points: Point[] }) {
  const map = useMap()
  const corners = JSON.stringify(cornersOf(points))
  const last = useRef(corners)
  useEffect(() => {
    if (last.current === corners || corners === 'null') return
    last.current = corners
    map.fitBounds(JSON.parse(corners) as [[number, number], [number, number]], { padding: LARGE_ROOM, maxZoom: 11, duration: 600 })
  }, [map, corners])
  return null
}

/** The map in a window of its own, to zoom with the wheel and move with the mouse. */
function LargeMap({ found, parts, open, onPart, onClose }: { found: TripRoute; parts: Part[]; open: string | undefined; onPart: (part: Part) => void; onClose: () => void }) {
  const { distance: unit } = useApp().data.settings
  const { route, passing, ways } = found
  const [{ first, view }] = useState(() => ({ first: cornersOf([...route, ...passing]), view: `route ${Date.now()}` }))
  return (
    <dialog className="large-map" aria-label="The route" ref={(box) => { if (box && !box.open) box.showModal() }} onCancel={(e) => { e.preventDefault(); onClose() }}>
      <div className="row"><h2>The route</h2><button className="plain-button push" onClick={onClose}>Close</button></div>
      <MapView label="Map of the route" corners={first} padding={LARGE_ROOM} remember={view} unit={unit} over={
        <div className="map-parts num">
          {parts.filter((p) => fliesHome(p) || ways.some((w) => w.key === p.key)).map((p) => (
            <button key={p.key} aria-pressed={p.key === open} onClick={() => onPart(p)}><b>{partTitle(p)}</b><small>{wayFacts(ways.find((w) => w.key === p.key), unit, p) || wayName(p)}</small></button>
          ))}
        </div>
      }>
        <Reach points={[...route, ...passing]} />
        <Route route={route} passing={passing} ways={ways} lit={ways.some((w) => w.key === open) ? open : null} />
      </MapView>
    </dialog>
  )
}

/** "Flight there" on the way there and home, and the way itself in between. */
export const partName = (part: Part): string => {
  const name = wayName(part)
  return part.way && part.way !== 'other' && (!part.from || !part.to) ? `${name} ${part.from ? 'home' : 'there'}` : name
}

function PartButton({ part, way, plan, parts, on, onOpen }: { part: Part; way: MapWay | undefined; plan: Plan; parts: Part[]; on: boolean; onOpen: () => void }) {
  const { distance: unit } = useApp().data.settings
  const { startDate, startTime, endTime } = timingOf(part)
  const span = part.rental && part.state !== 'booked' ? rentalSpan(part.rental, parts) : null
  const rental = part.rental
  const facts = [
    longDay(startTime ? startDate : part.day), way?.meters ? distance(way.meters, unit).replace(' ', '\u00a0') : '',
    rental && span ? [span.parts[0]!.key === part.key && rental.startTime && `pick up ${rental.startTime}`, span.parts.at(-1)!.key === part.key && rental.endTime && `drop off ${rental.endTime}`].filter(Boolean).join(', ')
      : startTime ? (endTime ? `${startTime} to ${endTime}` : startTime) : ''
  ].filter(Boolean).join(', ')
  const picking = part.state === 'picked' && rental && !pickedOffer(plan.rentals.find((r) => r.id === rental.id) ?? null)
  return (
    <button className={'part-line ' + part.state} aria-pressed={on} aria-label={`${partTitle(part)}: ${partName(part)}`} onClick={onOpen}>
      <Icon name={iconOfWay(part.way)} size={24} />
      <span><b>{partName(part)}</b><small>{facts}</small><small>{picking ? 'no car picked yet' : STATE_TEXT[part.state]}</small></span>
    </button>
  )
}

const newLeg = (part: Part, way: Way, currency: string): Leg => ({
  id: part.leg?.id ?? crypto.randomUUID(), from: part.from, to: part.to, day: part.day, way, name: '', needs: needsBooking(way), startTime: null, endTime: null, later: 0,
  price: null, currency, basis: 'person', company: '', link: '', note: '', rentalId: null, itemId: null
})

/** Picks how to go for one or more parts. A car joins the rental that is being compared, and none takes the choice back. */
export function pickWay({ change, trip }: Pick<Editing, 'change' | 'trip'>, parts: Part[], way: Way | null, currency: string, items: Item[], like?: Partial<Leg>): void {
  change((plan) => {
    const ids = parts.map((p) => p.leg?.id)
    const rest = plan.legs.filter((l) => !ids.includes(l.id))
    if (!way) return { ...plan, legs: rest }
    if (way !== 'car') return { ...plan, legs: [...rest, ...parts.map((p) => ({ ...newLeg(p, way, currency), ...like }))] }
    const booked = plan.rentals.find((r) => items.some((i) => i.id === r.itemId && i.booked && i.tripId === trip.id && i.startDate! <= parts[0]!.day && parts[0]!.day <= (i.endDate ?? i.startDate!)))
    const rental = plan.rentals.find((r) => r.id === like?.rentalId) ?? booked ?? openRentals(plan, items)[0] ?? blankRental(crypto.randomUUID())
    return {
      ...plan, legs: [...rest, ...parts.map((p) => ({ ...newLeg(p, way, currency), rentalId: rental.id }))],
      rentals: plan.rentals.includes(rental) ? plan.rentals : [...plan.rentals, rental]
    }
  })
}

const STATUS: Record<Part['state'], string> = { gap: '', picked: 'Not booked yet.', booked: 'Booked and in the calendar.', sorted: 'No booking needed.' }

function PartCard({ part, editing, menu, onMenu }: { part: Part; editing: Editing; menu: boolean; onMenu: (open: boolean) => void }) {
  const { data } = useApp()
  const { trip } = editing
  const { currency } = useExchange()
  const items = data.items
  const { leg } = part
  const pick = (parts: Part[], way: Way | null, like?: Partial<Leg>): void => pickWay(editing, parts, way, currency, items, like)
  // What was added in the calendar is changed there.
  const fromCalendar = part.items.length > 0 && (!leg || part.state === 'booked')
  const others = editing.parts.filter((p) => p.key !== part.key && p.state !== 'booked' && (p.leg || !p.items.length))
  const choose = (way: Way | null): void => pick([part], way, way === 'flight' && fliesHome({ ...part, way }) ? { home: knownHome(data, trip, part) } : {})
  const share = leg && !fromCalendar && leg.way !== 'car' && others.length > 0
  return (
    <section className="card part-card" aria-label={partTitle(part)}>
      <div className="row"><h2>{partTitle(part)}, {longDay(part.day)}</h2><span className="soft push">{part.rental && part.state === 'picked' ? 'Covered by the rental car.' : STATUS[part.state]}</span></div>
      {!fromCalendar && (
        <div className="row">
          <WayPicker part={part} open={menu} onOpen={onMenu} onPick={(way) => { onMenu(false); if (way !== (leg?.way ?? null)) choose(way) }} />
          {(leg?.way === 'car' || leg?.way === 'own') && <Switch label="Whose car" options={[['car', 'Rental'], ['own', 'Our own']]} value={leg.way} onPick={(way) => pick([part], way)} />}
        </div>
      )}
      {share && (
        <div className="row checks"><b>Use it here too</b>
          {others.map((p) => <Check key={p.key} on={p.leg?.way === leg.way && p.leg.name === leg.name} onChange={(on) => pick([p], on ? leg.way : null, { needs: leg.needs, name: leg.name, home: leg.home })}>{partTitle(p)}</Check>)}
        </div>
      )}
      {fromCalendar ? part.items.map((i) => <InCalendar key={i.id} item={i} part={part} editing={editing} />) : leg && leg.way !== 'car' && <LegForm part={part} leg={leg} editing={editing} />}
    </section>
  )
}

function WayPicker({ part, open, onOpen, onPick }: { part: Part; open: boolean; onOpen: (open: boolean) => void; onPick: (way: Way | null) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const now = part.leg?.way ?? null
  const label = (way: Way): string => (way === 'car' || way === 'own' ? 'Car' : WAY_LABEL[way])
  return (
    <div className="picker-box" ref={box} onKeyDown={(e) => { if (e.key === 'Escape') onOpen(false) }} onBlur={(e) => { if (e.relatedTarget && !box.current!.contains(e.relatedTarget)) onOpen(false) }}>
      <button type="button" className={'way-pick' + (now ? '' : ' empty')} aria-expanded={open} onClick={() => onOpen(!open)}>
        <Icon name={iconOfWay(now)} size={24} />{now ? label(now) : 'Choose how to get there'}<Icon name="chevron" size={20} />
      </button>
      {open && (
        <div className="way-menu" role="group" aria-label="Ways to travel">
          {WAYS.filter((w) => w !== 'own').map((w) => {
            const on = now === w || (w === 'car' && now === 'own')
            return <button key={w} type="button" aria-pressed={on} onClick={() => onPick(on ? now : w)}><Icon name={iconOfWay(w)} size={24} />{label(w)}</button>
          })}
          {now && <button type="button" onClick={() => onPick(null)}><Icon name="gap" size={24} />Not decided yet</button>}
        </div>
      )}
    </div>
  )
}

function LegForm({ part, leg, editing: { trip, change, latest } }: { part: Part; leg: Leg; editing: Editing }) {
  const { act, say } = useApp()
  const [quick, setQuick] = useState('')
  /** What the line filled in, and what was there before. */
  const wrote = useRef<Record<string, { was: unknown; now: unknown }>>({})
  /** The 930 in "930 euro" was a time until the last word came. */
  const takenBack = (read: Partial<Leg>): Partial<Leg> => {
    const back: Record<string, unknown> = {}
    for (const [key, { was, now }] of Object.entries(wrote.current)) {
      if (key in read) continue
      if (leg[key as keyof Leg] === now) back[key] = was
      delete wrote.current[key]
    }
    return back
  }
  const set = (changes: Partial<Leg>): void => change((plan) => ({
    ...plan, legs: plan.legs.map((l) => {
      if (l.id !== leg.id) return l
      const next = { ...l, ...changes }
      return { ...next, later: next.startTime && next.endTime && next.endTime < next.startTime ? 1 : 0 }
    })
  }))
  const each = legCost(leg, trip.people)
  const book = async (): Promise<void> => {
    const now = latest().legs.find((l) => l.id === leg.id)
    if (now && (await act('bookTransport', trip.id, leg.id, legItem(part, now)))) {
      say({ text: `${wayName(part)} is booked and in the calendar.`, undo: () => void act('unbookTransport', trip.id, leg.id) })
    }
  }
  const keepCompany = (): void => { const { company } = readQuick(quick); if (company && company !== leg.company) set({ company }) }
  const example = needsBooking(leg.way) ? `${WAY_LABEL[leg.way].split(' ')[0]!.toLowerCase()} 10:05 to 11:20 €7` : '10:05 to 11:20'
  return <>
    <label><span className="label">Type it in one go</span>
      <input className="quick-line" value={quick} placeholder={example} onChange={(e) => {
        setQuick(e.target.value)
        // The company is only known once the last word is whole.
        const { company: _, ...read } = readQuick(e.target.value)
        const back = e.target.value.length > quick.length ? takenBack(read) : {}
        for (const key of Object.keys(read) as (keyof typeof read)[]) wrote.current[key] ??= { was: leg[key], now: null }
        for (const [key, value] of Object.entries(read)) wrote.current[key]!.now = value
        if (Object.keys(read).length || Object.keys(back).length) set({ ...back, ...read })
      }} onBlur={keepCompany} onKeyDown={(e) => { if (e.key === 'Enter') keepCompany() }} />
    </label>
    <div className="auto-form">
      {leg.way === 'other' && <TextField label="What is it" value={leg.name} placeholder="Cable car" onSave={(name) => set({ name })} />}
      {fliesHome(part) && <TextField label={part.from ? 'Flies to' : 'Flies from'} value={leg.home ?? ''} onSave={(home) => set({ home })} />}
      <TimeField label="Leaves" value={leg.startTime} onSave={(startTime) => set({ startTime })} />
      <TimeField label={leg.later ? 'Arrives, next day' : 'Arrives'} value={leg.endTime} onSave={(endTime) => set({ endTime })} />
      <NumberField label="Price" value={leg.price} onSave={(price) => set({ price })} />
      <label><span className="label">Currency</span><CurrencySelect id="leg-currency" value={leg.currency} onChange={(currency) => set({ currency })} /></label>
      {trip.people > 1 && <label><span className="label">The price is</span>
        <select value={leg.basis} onChange={(e) => set({ basis: e.target.value as Leg['basis'] })}><option value="person">per person</option><option value="total">for the group</option></select>
      </label>}
      <TextField label="Company or number" value={leg.company} onSave={(company) => set({ company })} />
      <TextField label="Link" type="url" value={leg.link} placeholder="https://" onSave={(link) => set({ link })} />
      <NotesField label="Notes" value={leg.note} rows={2} onSave={(note) => set({ note })} />
    </div>
    <div className="row">
      <Check on={leg.needs} onChange={(needs) => set({ needs })}>I need to book this</Check>
      {leg.link && <button className="link-button" onClick={() => void act('openLink', leg.link)}>Open the page</button>}
      <span className="soft num push">{each !== null && trip.people > 1 && `${money(each, leg.currency)} per person, ${money(each * trip.people, leg.currency)} for everyone`}</span>
      {leg.needs && <button className="main-button" onClick={() => void book()}>Confirm as booked</button>}
    </div>
  </>
}

/** Something that the calendar holds, with what to do about it. */
function InCalendar({ item, part, editing: { trip } }: { item: Item; part: Part | null; editing: Editing }) {
  const { act, say, editItem } = useApp()
  const cost = costLines(item, trip.people, useExchange())
  const mine = part !== null && part.leg !== null && (item.id === part.leg.itemId || item.id === part.rental?.itemId)
  const id = part?.rental?.id ?? part?.leg?.id
  const when = [item.startDate && longDay(item.startDate), item.startTime].filter(Boolean).join(', ')
  const until = [item.endDate && item.endDate !== item.startDate && longDay(item.endDate), item.endTime].filter(Boolean).join(', ')
  const setBooked = async (booked: boolean): Promise<void> => {
    if (mine && !booked) {
      if (await act('unbookTransport', trip.id, id!)) say({ text: `${item.title} is out of the calendar.`, undo: () => void act('bookTransport', trip.id, id!, {}) })
    } else if (await act('changeItem', item.id, { booked })) {
      say({ text: booked ? `${item.title} is booked.` : `${item.title} is not booked anymore.`, undo: () => void act('changeItem', item.id, { booked: !booked }) })
    }
  }
  const underway = TRAVEL_KINDS.includes(item.kind) && item.startDate !== null
  const setTimes = (times: Partial<Pick<Item, 'startTime' | 'endTime'>>): void => { void act('changeItem', item.id, { ...times, endDate: arrivalDay(item, times) }) }
  const lines: ReactNode[] = [[when, until].filter(Boolean).join(' to '), cost && [cost.total, ...cost.rest].join(', ')].filter(Boolean)
  return (
    <div className="in-calendar">
      <b>{item.title}</b>
      {lines.map((l, i) => <div key={i} className="num">{l}</div>)}
      {underway && <div className="row leg-times">
        <TimeField label="Leaves" value={item.startTime} onSave={(startTime) => setTimes({ startTime })} />
        <TimeField label={item.endDate && item.endDate !== item.startDate ? `Arrives, ${longDay(item.endDate)}` : 'Arrives'} value={item.endTime} onSave={(endTime) => setTimes({ endTime })} />
      </div>}
      {item.info && <p className="soft">{item.info}</p>}
      <div className="row">
        <button className="link-button" onClick={() => editItem(trip, item)}>Edit</button>
        {item.booked ? <button className="link-button" onClick={() => void setBooked(false)}>Not booked after all</button> : item.kind !== 'drive' && <button className="main-button push" onClick={() => void setBooked(true)}>Confirm as booked</button>}
      </div>
    </div>
  )
}
