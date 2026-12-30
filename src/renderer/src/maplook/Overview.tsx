import type { ReactNode } from 'react'
import { addDays, dateNumber, weekday } from '../../../shared/dates'
import { money } from '../../../shared/money'
import type { Area } from '../../../shared/note-places'
import type { Sleep } from '../../../shared/places'
import { inWeeks } from '../../../shared/plan'
import { sameName } from '../../../shared/spots'
import { partTitle, pickedOffer } from '../../../shared/transport'
import type { Trip } from '../../../shared/types'
import { useExchange } from '../app-context'
import { Icon, iconOfWay, type IconName } from '../parts/Icon'
import { Proposals } from '../parts/Proposals'
import { Side } from '../parts/Side'
import { count, Place, useOverview, WORDS } from '../screens/Overview'
import { DayLine } from '../transport/DayLine'
import { partName } from '../transport/Transport'
import { Floating } from './Floating'
import { useNarrow } from './use-narrow'

const sleepText = (sleep: Sleep): string => (sleep.state === 'booked' || sleep.state === 'picked' ? sleep.stay.title
  : sleep.state === 'compare' ? (sleep.count === 1 ? 'One stay to consider' : `${WORDS[sleep.count] ?? sleep.count} stays to compare`) : 'No stay yet')

/** The places of the trip as the cards that both the map and the lists use. */
function useCards(trip: Trip): { key: string; name: string; card: ReactNode }[] {
  const { list, parts, past, open, compare, travel } = useOverview(trip)
  return list.map((s, i) => ({
    key: s.from + s.name, name: s.name,
    card: <Place trip={trip} stretch={s} part={parts[i]!} home={i === list.length - 1 ? parts.at(-1)! : null} alone={false} bare past={past} open={open} compare={compare} travel={travel} />
  }))
}

/** A card next to each place on the map. */
export function OverviewNotes({ trip, free }: { trip: Trip; free: Area }) {
  const { route, passing, ways } = useOverview(trip)
  // Every bend would be more than it takes to see where the line goes.
  const way = ways.flatMap((w) => w.lines.flatMap((l) => l.filter((_, i) => i % Math.ceil(l.length / 200) === 0))).map(([lon, lat]) => ({ lon, lat }))
  const cards = useCards(trip)
  return <Floating free={free} bare={passing} way={way} notes={cards.flatMap((c) => { const at = route.find((s) => sameName(s.name, c.name)); return at ? [{ ...c, at }] : [] })} />
}

/** The overview of the Map look: what is open and what it costs on the left, and the days below the map. */
export function MapOverview({ trip }: { trip: Trip }) {
  const { list, route, parts, transport, items, past, undated, outside, costs, open, travel, compare } = useOverview(trip)
  const ex = useExchange()
  const narrow = useNarrow()
  const cards = useCards(trip)
  const lost = cards.filter((c) => narrow || !route.some((s) => sameName(s.name, c.name)))

  const day = (d: string): string => `${weekday(d)} ${dateNumber(d)}`
  const todo: { key: string; icon: IconName; title: string; detail: string; open: () => void }[] = past ? [] : [
    ...parts.flatMap((p) => (p.state === 'gap' ? [{ key: p.key, at: p.day, icon: 'gap' as const, title: partTitle(p), detail: `${day(p.day)}, no transport`, open: () => travel(p) }]
      : p.state === 'picked' ? [{ key: p.key, at: p.day, icon: iconOfWay(p.way), title: partTitle(p), detail: p.rental && !pickedOffer(p.rental) ? `${day(p.day)}, cars to compare` : `${partName(p)}, not booked`, open: () => travel(p) }] : [])),
    ...list.flatMap((s) => s.sleeps.flatMap(({ from, nights, sleep }) => (sleep.state === 'booked' ? [] : [{
      key: 'night ' + from, at: from, icon: 'bed' as const, title: s.name, open: compare,
      detail: sleep.state === 'none' ? `${count(nights, 'night')}, no stay` : sleep.state === 'picked' ? `${sleep.stay.title}, not booked` : sleepText(sleep)
    }])))
  ].sort((a, b) => a.at.localeCompare(b.at))
  for (const t of outside) todo.push({ key: t.key, icon: 'gap', title: t.title, detail: t.detail, open: () => open(t.action.itemId) })

  const nights = list.flatMap((s) => s.sleeps.map(({ from, nights, sleep }) => ({
    key: from, name: sleepText(sleep), place: s.name, from, to: addDays(from, nights), look: sleep.state === 'booked' ? 'booked' as const : sleep.state === 'none' ? 'none' as const : 'compare' as const,
    title: `${sleepText(sleep)}, ${s.name}`, open: () => (sleep.state === 'booked' ? open(sleep.stay.id) : compare())
  })))

  return (
    <div className="overview-page">
      <Proposals tripId={trip.id} />
      {todo.length > 0 && <Side label="Still open"><h2>Still open</h2>
        <ul className="open-list">{todo.map((t) => <li key={t.key}><button onClick={t.open}><Icon name={t.icon} size={20} /><span><b>{t.title}</b><small className="num">{t.detail}</small></span></button></li>)}</ul>
      </Side>}
      <Side className="num" label="Cost so far"><h2>{money(costs.perPerson, ex.currency)}{trip.people > 1 && ' each'} so far</h2>
        <dl className="cost-list">{costs.rows.map((r) => <div key={r.category}><dt>{r.category}</dt><dd>{money(r.perPerson, ex.currency)}</dd></div>)}</dl>
        {costs.unknown > 0 && <p className="soft">{count(costs.unknown, 'price')} left out, no exchange rate yet</p>}
      </Side>
      {undated.length > 0 && <Side label="Ideas without a day"><h2>Ideas without a day</h2>
        {undated.map((i) => <div key={i.id}><button className="link-button" onClick={() => (i.kind === 'stay' ? compare() : open(i.id))}>{i.title}</button>{i.place && `, ${i.place}`}</div>)}
      </Side>}
      {trip.notes && <Side label="Notes"><h2>Notes</h2><p className="notes-text">{trip.notes}</p></Side>}
      {lost.length > 0 && <div className="lost-places">{lost.map((c) => <div className="card" key={c.key}>{c.card}</div>)}</div>}
      <div className={'strip' + (inWeeks(trip) ? ' tall' : '')}><DayLine trip={trip} list={list} plan={transport} parts={parts} items={items} open={undefined} onPart={travel} nights={nights} /></div>
    </div>
  )
}
