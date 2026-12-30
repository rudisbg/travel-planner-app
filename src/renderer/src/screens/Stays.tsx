import { useState, type CSSProperties } from 'react'
import { stayCost } from '../../../shared/costs'
import { addDays, daysBetween, listDays, longDay } from '../../../shared/dates'
import { money } from '../../../shared/money'
import { stayName, tripNights } from '../../../shared/plan'
import { MAX_PLANS, bookedIn, bookedStays, coverage, moveStop, nextStop, nightsIn, openStops, optionsOf, planCost, planLetter, searchLinks, staysCost, withAirBaltic } from '../../../shared/stays'
import { LODGINGS, LODGING_LABEL, PAYMENT_LABEL, type Item, type Lodging, type Plan, type Stop, type Trip } from '../../../shared/types'
import { useApp, useExchange } from '../app-context'
import { costLines } from '../parts/cost-text'
import { RATING_LABEL } from '../parts/StayForm'
import { Stepper } from '../parts/fields'
import { PlaceField } from '../parts/PlaceField'
import { Side } from '../parts/Side'
import { TripDays } from '../parts/TripLine'
import { Heading } from '../parts/Heading'

const nightsText = (n: number): string => (n === 1 ? '1 night' : `${n} nights`)

/** The plan last looked at, for each trip, so it is still open after a visit to another tab. */
const lastPlan = new Map<string, string>()

export function Stays({ trip }: { trip: Trip }) {
  const { data, act, say, editStay } = useApp()
  const ex = useExchange()
  const items = data.items.filter((i) => i.tripId === trip.id)
  const plans = data.plans.filter((p) => p.tripId === trip.id)
  const [chosen, setChosen] = useState(lastPlan.get(trip.id))
  const plan = plans.find((p) => p.id === chosen) ?? plans[0]
  const show = (id: string): void => { lastPlan.set(trip.id, id); setChosen(id) }
  if (!plan) return null

  const booked = bookedIn(plan, items)
  // An empty plan starts from nothing, also when stays are booked already.
  const leftOut = bookedStays(items).filter((i) => !booked.includes(i))
  const undated = items.filter((i) => i.kind === 'stay' && !i.booked && !i.startDate)
  const stops = openStops(plan, items)
  const cost = planCost(plan, items, trip.people, ex)
  const fixed = staysCost(booked, trip.people, ex)
  const sum = (key: 'total' | 'perPerson'): number => fixed[key] + cost[key]
  const unknown = fixed.unknown + cost.unknown
  const next = nextStop(trip, plan, items)
  const nights = tripNights(trip)

  const add = async (copyOf: string | null): Promise<void> => {
    const done = await act('addPlan', trip.id, copyOf)
    if (done) show(done.value)
  }
  const removePlan = async (): Promise<void> => {
    const letter = planLetter(plans.indexOf(plan))
    if (await act('removePlan', plan.id)) say({ text: `Plan ${letter} removed.`, undo: () => void act('restore', 'plan', plan.id).then(() => show(plan.id)) })
  }

  if (!nights.length) return <section className="card"><h2>Where to sleep</h2><p>This is a day trip, so it needs no stay. Change the dates under Edit trip to add nights.</p></section>

  return (
    <div className="stack">
      <Side label="Where to sleep">
      <div className="row stays-head">
        <div>
          <h2>Where to sleep</h2>
          <div>{nightsText(nights.length)}, {trip.people === 1 ? '1 person' : `${trip.people} people`}</div>
        </div>
        <div className="push sum num">
          <b>{money(sum('total'), ex.currency)}</b>
          <div>
            {trip.people > 1 && sum('total') > 0 && `${money(sum('perPerson'), ex.currency)} per person, `}
            {[booked.length > 0 && `${booked.length} booked`, stops.length > 0 && `${cost.picked} of ${stops.length} picked`].filter(Boolean).join(', ') || 'nothing added yet'}
            {unknown > 0 && `, ${unknown === 1 ? '1 price' : `${unknown} prices`} left out without an exchange rate`}
          </div>
        </div>
      </div>
      </Side>

      <Side label="Plans">
      <div className="row plans" role="group" aria-label="Plans">
        {plans.map((p, i) => {
          const c = planCost(p, items, trip.people, ex)
          return (
            <button key={p.id} className={p === plan ? 'main-button num' : 'plain-button num'} aria-pressed={p === plan} onClick={() => show(p.id)}>
              Plan {planLetter(i)}{c.picked > 0 && `, ${money(c.total, ex.currency)}`}
            </button>
          )
        })}
        {plans.length < MAX_PLANS && <>
          <button className="link-button" onClick={() => void add(plan.id)}>Copy this plan</button>
          <button className="link-button" onClick={() => void add(null)}>Start an empty plan</button>
        </>}
        {plans.length > 1 && <button className="link-button" onClick={() => void removePlan()}>Remove plan {planLetter(plans.indexOf(plan))}</button>}
      </div>
      </Side>

      {leftOut.length > 0 && (
        <p>
          <button className="link-button" onClick={() => void act('setPlanFresh', plan.id, false).then((done) => done && say({ text: 'This plan counts with your booked stays now.', undo: () => void act('setPlanFresh', plan.id, true) }))}>Count with {leftOut.map((i) => i.title).join(', ')} in this plan too</button>
        </p>
      )}

      <Strip trip={trip} plan={plan} items={items} />

      {booked.length > 0 && <>
        <Heading>Booked</Heading>
        <section className="card" aria-label="Booked stays"><ul className="lines">{booked.map((i) => <Booked key={i.id} trip={trip} stay={i} onFree={show} />)}</ul></section>
      </>}

      {stops.length > 0 && <Heading>Still deciding</Heading>}
      {stops.map((s) => <StopCard key={s.id} trip={trip} stop={s} stops={stops} options={optionsOf(s, items)} />)}
      {undated.length > 0 && (
        <section className="card">
          <h2>Ideas without days</h2>
          <ul className="lines">{undated.map((i) => <li key={i.id}><b>{i.title}</b>{i.place && <div>{i.place}</div>}<button className="link-button" onClick={() => editStay(trip, i, null)}>Give it days</button></li>)}</ul>
        </section>
      )}

      <div className="row">
        {next && <button className="main-button" onClick={(e) => { if (e.detail < 2) void act('addStop', plan.id, { place: '', lodging: 'room', ...next }) }}>{stops.length || booked.length ? 'Add the next stay' : 'Add your first stay'}</button>}
        {!plan.fresh && <button className="plain-button push" onClick={() => editStay(trip, null, null)}>Add a stay you already booked</button>}
      </div>
    </div>
  )
}

/** All days of the trip, with a bar for each booked stay and each stop of the plan. */
function Strip({ trip, plan, items }: { trip: Trip; plan: Plan; items: Item[] }) {
  const { gaps, twice } = coverage(trip, plan, items)
  const bare = openStops(plan, items).filter((s) => !optionsOf(s, items).length).length
  const bars = [
    ...bookedIn(plan, items).filter((i) => i.startDate && i.endDate).map((i) => ({ id: i.id, from: i.startDate!, to: i.endDate!, look: 'booked', place: stayName(i), name: i.place ? i.title : '' })),
    ...openStops(plan, items).map((s) => {
      const pick = optionsOf(s, items).find((i) => i.id === s.pickedId)
      return { id: s.id, from: s.startDate, to: s.endDate, look: pick ? 'picked' : 'open', place: s.place || (pick ? pick.title : 'New stay'), name: s.place && pick ? pick.title : '' }
    })
  ].sort((a, b) => a.from.localeCompare(b.from))
  return (
    <TripDays trip={trip} label="Nights" least={84} className="nights" footer={
      <p role="status">
        <b>{gaps.length ? `Nothing yet for the ${gaps.length === 1 ? 'night' : 'nights'} of ${listDays(gaps)}.` : bare ? `Every night has a place, ${bare} still ${bare === 1 ? 'needs' : 'need'} a stay.` : 'Every night is covered.'}</b>
        {twice.length > 0 && ` More than one choice for ${listDays(twice)}.`}
      </p>
    }>{(days) => {
      // Each day has three parts, so the last stay reaches into the first part of the last day and "Check out" fits after it.
      const at = (day: string, part = 0): number => Math.min(Math.max(daysBetween(days[0]!, day) * 3 + part, 0), days.length * 3) + 1
      const until = (b: { to: string }): number => at(b.to, b.to === trip.endDate ? 1 : 0)
      return (
        <div className="cells night-bars" style={{ '--n': days.length * 3 } as CSSProperties}>
          {bars.filter((b) => until(b) > at(b.from)).map((b) => {
            const goesOn = b.from < days[0]!, edge = addDays(days.at(-1)!, 1), runsOut = b.to > edge || (b.to === edge && edge === trip.endDate)
            // The name is written once, in the week where the stay begins.
            return (
              <div key={b.id} className={`night-bar ${b.look}${goesOn ? ' cut-left' : ''}${runsOut ? ' cut-right' : ''}`} style={{ gridColumn: `${at(b.from)} / ${until(b)}` }} title={[b.place, b.name, b.look === 'booked' ? 'booked' : 'not booked yet'].filter(Boolean).join(', ')}>
                {!goesOn && <><b>{b.place}</b><span>{b.name}</span>{b.look !== 'booked' && <i>Not booked yet</i>}</>}
              </div>
            )
          })}
          {days.includes(trip.endDate) && bars.some((b) => b.to === trip.endDate) && <div className="check-out" style={{ gridColumn: `${at(trip.endDate, 1)} / span 2` }}>Check out</div>}
        </div>
      )
    }}</TripDays>
  )
}

function Booked({ trip, stay, onFree }: { trip: Trip; stay: Item; onFree: (planId: string) => void }) {
  const { act, data, say, editStay } = useApp()
  const cost = costLines(stay, trip.people, useExchange())
  const free = async (): Promise<void> => {
    if (!(await act('changeItem', stay.id, { booked: false }))) return
    const plan = data.plans.find((p) => p.stops.some((s) => s.id === stay.stopId))
    if (plan) onFree(plan.id)
    say({ text: `${stay.title} is out of the calendar and back to compare.` })
  }
  return (
    <li className="booked-stay">
      <div>
        <h3>{stay.title}</h3>
        <div>{[stay.place, stay.startDate && stay.endDate && `${longDay(stay.startDate)} to ${longDay(stay.endDate)}`].filter(Boolean).join(', ')}</div>
      </div>
      <div className="num">{cost ? <><b>{cost.total}</b><div>{cost.rest.join(', ')}</div></> : 'No price yet'}</div>
      <div className="row">
        <button className="link-button" onClick={() => editStay(trip, stay, null)}>Edit</button>
        <button className="link-button" onClick={() => void free()}>Not booked after all</button>
      </div>
    </li>
  )
}

function StopCard({ trip, stop, stops, options }: { trip: Trip; stop: Stop; stops: Stop[]; options: Item[] }) {
  const ex = useExchange()
  const { act, say, editStay, data } = useApp()
  const [place, setPlace] = useState(stop.place)
  const [saved, setSaved] = useState(stop.place)
  // Something else changed the place, such as undoing or an AI chat.
  if (saved !== stop.place) { setSaved(stop.place); setPlace(stop.place) }

  const nights = nightsIn(stop)
  const picked = options.find((i) => i.id === stop.pickedId)
  const group = trip.people > 1 || options.some((i) => (i.people ?? 1) > 1)
  const change = (set: Partial<Stop>): void => { void act('changeStops', [{ id: stop.id, set }]) }
  const move = (from: string, to: string): void => {
    if (to <= from) return
    const changes = moveStop(trip, stops, stop.id, from, to)
    const { startDate, endDate } = changes[0]!.set
    if (startDate === stop.startDate && endDate === stop.endDate) return
    void act('changeStops', changes)
  }
  const keepPlace = (): void => { if (place.trim() !== stop.place) change({ place: place.trim() }) }
  const remove = async (): Promise<void> => {
    if (await act('removeStop', stop.id)) say({ text: `${stop.place.trim() || 'The stay'} removed from the plan.`, undo: () => void act('restore', 'stop', stop.id) })
  }
  const book = async (stay: Item): Promise<void> => {
    if (await act('changeItem', stay.id, { booked: true })) {
      say({ text: `${stay.title} is booked and in the calendar.`, undo: () => void act('changeItem', stay.id, { booked: false }) })
    }
  }

  const before = stops[stops.indexOf(stop) - 1]
  const beforeName = before?.place.trim() || 'the stay before'
  const free = before ? daysBetween(before.endDate, stop.startDate) : 0
  const links = searchLinks({ ...stop, place }, trip.people)

  return (
    <section className="card stop" aria-label={stop.place || 'New stay'}>
      <div className="stop-head">
        <div className="stop-place"><span className="label">Place</span>
          <PlaceField label="Place" value={place} near={data.places.find((p) => p.tripId === trip.id) ?? null} placeholder="Town or area" onChange={setPlace} onDone={keepPlace} onPick={(name, at) => { setPlace(name); void act('setPlace', trip.id, name, { lat: at.lat, lon: at.lon }).then(() => { if (name !== stop.place) change({ place: name }) }) }} />
        </div>
        <Stepper label="Arrive" less="Arrive a day earlier" more="Arrive a day later" onLess={() => move(addDays(stop.startDate, -1), stop.endDate)} onMore={() => move(addDays(stop.startDate, 1), stop.endDate)}>{longDay(stop.startDate)}</Stepper>
        <Stepper label="Nights" less="One night less" more="One night more" onLess={() => move(stop.startDate, addDays(stop.endDate, -1))} onMore={() => move(stop.startDate, addDays(stop.endDate, 1))} onType={(n) => move(stop.startDate, addDays(stop.startDate, n))}>{String(nights)}</Stepper>
        <div className="stepper"><span className="label">Leave</span><div><b className="num">{longDay(stop.endDate)}</b></div></div>
        <label className="stop-kind"><span className="label">Kind of stay</span>
          <select value={stop.lodging} onChange={(e) => change({ lodging: e.target.value as Lodging })}>{LODGINGS.map((l) => <option key={l} value={l}>{LODGING_LABEL[l]}</option>)}</select>
        </label>
        <button className="link-button push" onClick={() => void remove()}>Remove</button>
      </div>

      {before && free > 0 && <p>{nightsText(free)} free after {beforeName}. <button className="link-button" onClick={() => move(before.endDate, stop.endDate)}>Start right after {beforeName}</button></p>}
      {before && free < 0 && before.startDate < stop.startDate && <p>It overlaps {beforeName} by {nightsText(Math.min(-free, nights))}. <button className="link-button" onClick={() => void act('changeStops', [{ id: before.id, set: { endDate: stop.startDate } }])}>Shorten {beforeName}</button></p>}

      {links.length > 0 && <div className="row links">
        {links.map((l) => <button key={l.label} className="link-button" onClick={() => void act('openLink', l.url)}>{l.label}</button>)}
      </div>}

      {options.length > 0 && (
        <div className="options-wrap">
          <table className="options num">
            <thead><tr><th scope="col">Stay</th><th scope="col">{RATING_LABEL[stop.lodging]}</th><th scope="col">Payment</th><th scope="col">Total</th><th scope="col">A night</th>{group && <><th scope="col">Per person</th><th scope="col">Per person a night</th></>}<th scope="col">Choice</th></tr></thead>
            <tbody>
              {options.map((i) => {
                const c = stayCost(i, trip.people, ex)
                const on = i.id === stop.pickedId
                return (
                  <tr key={i.id} className={on ? 'on' : undefined}>
                    <th scope="row">
                      {i.title}{i.source === 'ai' && <> <span className="tag ai">Added by AI</span></>}
                      {i.info && <small>{i.info}</small>}
                      <span className="row">
                        {i.link && <button className="link-button" onClick={() => void act('openLink', withAirBaltic(i.link))}>Open the page</button>}
                        <button className="link-button" aria-label={`Edit ${i.title}`} onClick={() => editStay(trip, i, stop)}>Edit</button>
                      </span>
                    </th>
                    <td>{i.rating || '–'}</td>
                    <td>{i.payment ? PAYMENT_LABEL[i.payment] : '–'}</td>
                    <td><b>{c ? money(c.total, c.currency) : '–'}</b>{i.price !== null && c && c.currency !== i.currency && <small>entered as {money(i.price, i.currency)}</small>}</td>
                    <td>{c?.perNight != null ? money(c.perNight, c.currency) : '–'}</td>
                    {group && <><td>{c ? money(c.perPerson, c.currency) : '–'}</td><td>{c?.perPersonNight != null ? money(c.perPersonNight, c.currency) : '–'}</td></>}
                    <td><button className={on ? 'main-button' : 'plain-button'} aria-pressed={on} aria-label={on ? `Unpick ${i.title}` : `Pick ${i.title}`} onClick={() => void act('pickStay', stop.id, on ? null : i.id)}>{on ? 'Picked' : 'Pick'}</button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="row">
        <button className="plain-button" onClick={() => editStay(trip, null, stop)}>Add a stay you found</button>
        {picked && <button className="main-button push" onClick={() => void book(picked)}>Confirm as booked</button>}
      </div>
    </section>
  )
}
