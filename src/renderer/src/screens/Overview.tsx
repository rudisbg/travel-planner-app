import { summarise } from '../../../shared/costs'
import { money } from '../../../shared/money'
import { cornersOf } from '../../../shared/spots'
import { dateNumber, daysBetween, longDay, shortDay, today, weekday } from '../../../shared/dates'
import { inWeeks, todos, type Entry } from '../../../shared/plan'
import type { Sleep, Stretch } from '../../../shared/places'
import type { Item, Trip } from '../../../shared/types'
import { coverUrl, useApp, useExchange, useTime } from '../app-context'
import { MapView } from '../map/MapView'
import { Route } from '../map/marks'
import { useRoute } from '../map/use-route'
import { Icon, iconOf, type IconName } from '../parts/Icon'
import { Proposals } from '../parts/Proposals'

const count = (n: number, one: string, many = one + 's'): string => `${n} ${n === 1 ? one : many}`
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']

/** "60 days to go", or where you are in the trip. */
function countdown(trip: Trip): string {
  const now = today()
  const left = daysBetween(now, trip.startDate)
  if (left > 0) return left === 1 ? 'Tomorrow' : `${left} days to go`
  if (now > trip.endDate) return 'You were here'
  return `Day ${1 - left} of ${daysBetween(trip.startDate, trip.endDate) + 1}`
}

export function Overview({ trip }: { trip: Trip }) {
  const { data, go, editItem } = useApp()
  const items = data.items.filter((i) => i.tripId === trip.id)
  const { list, route } = useRoute(trip)
  const ex = useExchange()
  const past = trip.endDate < today()
  const undated = items.filter((i) => !i.startDate)
  const outside = past ? [] : todos(trip, items).filter((t) => t.action.type === 'item')
  const costs = summarise(trip, items, ex)
  const open = (itemId?: string): void => go({ at: 'trip', id: trip.id, tab: 'calendar', itemId })
  const compare = (): void => go({ at: 'trip', id: trip.id, tab: 'stays' })
  const wide = list.length < 4
  const across = list.length > 5 ? Math.ceil(list.length / Math.ceil(list.length / 4)) : list.length

  return <>
    <Proposals tripId={trip.id} />
    <div className={'top' + (wide ? '' : ' low')}>
      <div className="cover">
        <img src={coverUrl(trip.cover)} alt="" style={{ objectPosition: trip.cover === 'preset:fuji' ? '50% 26%' : undefined }} />
        <div><b>{countdown(trip)}</b>{count(daysBetween(trip.startDate, trip.endDate) + 1, 'day')}, {count(trip.people, 'person', 'people')}</div>
      </div>
      <div className="route">
        {route.length ? (
          <MapView label="Route of the trip" corners={cornersOf(route)} padding={{ top: 48, bottom: wide ? 64 : 52, left: 56, right: 56 }} unit={data.settings.distance}><Route route={route} /></MapView>
        ) : <p>The route shows here once its places are on the map.</p>}
        <button onClick={() => go({ at: 'trip', id: trip.id, tab: 'map' })}><span>Open the map</span></button>
      </div>
    </div>
    <div className={'places' + (wide ? '' : ' many') + (list.length === 1 ? ' one' : '')} style={{ '--n': across } as React.CSSProperties}>
      {list.map((s) => <Place key={s.from + s.name} trip={trip} stretch={s} alone={list.length === 1} past={past} open={open} compare={compare} add={() => editItem(trip, null)} />)}
    </div>
    {outside.length > 0 && (
      <section className="card"><ul className="stack">
        {outside.map((t) => <li className="thing missing" key={t.key}><Icon name="gap" /><div><b>{t.title}</b><div>{t.detail}</div><button className="link-button" onClick={() => t.action.type === 'item' && open(t.action.itemId)}>{t.action.label}</button></div></li>)}
      </ul></section>
    )}
    <section className="card sums num">
      <div className="money">
        <div><h2>Cost so far</h2><span className="soft">{trip.people > 1 ? 'Booked, per person' : 'Booked'}</span></div>
        <b className="total">{money(costs.perPerson, ex.currency)}</b>
        <dl>{costs.rows.map((r) => <div key={r.category}><dt>{r.category}</dt><dd>{money(r.perPerson, ex.currency)}</dd></div>)}</dl>
        {costs.unknown > 0 && <span className="soft">{count(costs.unknown, 'price')} left out, no exchange rate yet</span>}
      </div>
      {undated.length > 0 && <div>
        <h2>Ideas without a day</h2>
        {undated.map((i) => <div key={i.id}><button className="link-button" onClick={() => (i.kind === 'stay' ? compare() : open(i.id))}>{i.title}</button>{i.place && `, ${i.place}`}</div>)}
      </div>}
      {trip.notes && <div className="notes"><h2>Notes</h2><p className="notes-text">{trip.notes}</p></div>}
    </section>
  </>
}

function Place({ trip, stretch: s, alone, past, open, compare, add }: {
  trip: Trip; stretch: Stretch; alone: boolean; past: boolean; open: (id: string) => void; compare: () => void; add: () => void
}) {
  const time = useTime()
  const row = (e: Entry) => {
    const day = (e.part === 'end' ? e.item.endDate : e.item.startDate)!
    const until = e.part === 'start' && e.item.kind === 'car' && e.item.endDate && e.item.endDate !== day ? ` until ${weekday(e.item.endDate)} ${dateNumber(e.item.endDate)}` : ''
    return (
      <Thing key={e.item.id + e.part} icon={iconOf(e.item.kind)}>
        <button className="name" onClick={() => open(e.item.id)}>{e.title}{until}</button>
        <div className="num">{weekday(day)} {dateNumber(day)}{e.time && `, ${time(e.time)}`} <Status item={e.item} /></div>
      </Thing>
    )
  }
  return (
    <section className={'card place' + (alone ? ' alone' : '')}>
      <div><h2>{s.name}</h2><div className="dates num">{s.from === s.to ? shortDay(s.from) : `${shortDay(s.from)} to ${shortDay(s.to)}`}</div></div>
      <ul>
        {s.noWayFrom !== null && !past && (
          <Thing icon="gap" missing><b>{s.noWayFrom ? `No transport from ${s.noWayFrom} yet` : `No transport to ${s.name} yet`}</b><div>{longDay(s.from)}</div><button className="link-button" onClick={add}>Add it</button></Thing>
        )}
        {s.arrive.map(row)}
        {s.sleeps.map((b) => <Bed key={b.from} nights={b.nights} sleep={b.sleep} past={past} open={open} compare={compare} />)}
        {s.things.map(row)}
        {inWeeks(trip) && !past && s.freeDays > 0 && <li className="soft">{count(s.freeDays, 'free day')}</li>}
      </ul>
    </section>
  )
}

function Bed({ nights, sleep, past, open, compare }: { nights: number; sleep: Sleep; past: boolean; open: (id: string) => void; compare: () => void }) {
  const { act, say } = useApp()
  const long = count(nights, 'night')
  if (sleep.state === 'booked') return <Thing icon="bed"><button className="name" onClick={() => open(sleep.stay.id)}>{sleep.stay.title}</button><div>{long} <Status item={sleep.stay} /></div></Thing>
  if (past) return null
  const book = async (stay: Item): Promise<void> => {
    if (await act('changeItem', stay.id, { booked: true })) say({ text: `${stay.title} is booked and in the calendar.`, undo: () => void act('changeItem', stay.id, { booked: false }) })
  }
  if (sleep.state === 'picked') return <Thing icon="bed" missing><b>{sleep.stay.title}, picked</b><div>{long}</div><button className="link-button" onClick={() => void book(sleep.stay)}>Confirm as booked</button></Thing>
  if (sleep.state === 'compare') return <Thing icon="bed" missing><b>{sleep.count === 1 ? 'One stay to consider' : `${WORDS[sleep.count] ?? sleep.count} stays to compare`}</b><div>{long}</div><button className="link-button" onClick={compare}>Compare stays</button></Thing>
  return <Thing icon="bed" missing><b>No stays added yet</b><div>{long}</div><button className="link-button" onClick={compare}>Find a stay</button></Thing>
}

const Status = ({ item }: { item: Item }) => <span className={'tag' + (item.booked ? ' booked' : '')}>{item.booked ? 'Booked' : 'Planned'}</span>

const Thing = ({ icon, missing = false, children }: { icon: IconName; missing?: boolean; children: React.ReactNode }) => (
  <li className={'thing' + (missing ? ' missing' : '')}><Icon name={icon} /><div>{children}</div></li>
)
