import { summarise } from '../../../shared/costs'
import { rangeLabel, today } from '../../../shared/dates'
import { money } from '../../../shared/money'
import { stayOn, tripNights } from '../../../shared/plan'
import type { Trip } from '../../../shared/types'
import { coverUrl, firstTab, useApp, useExchange } from '../app-context'
import { aroundTrip } from '../map/use-route'
import { Bar } from '../parts/Bar'
import { Proposals } from '../parts/Proposals'
import { Heading } from '../parts/Heading'
import { SAMPLES, addSampleTrip } from '../sample'

export function Trips() {
  const { data, act, go, editTrip } = useApp()
  const now = today()
  const planned = data.trips.filter((t) => t.endDate >= now)
  const past = data.trips.filter((t) => t.endDate < now).reverse()
  const sample = async (): Promise<void> => {
    const id = await addSampleTrip(act, SAMPLES[0]!)
    if (id) go({ at: 'trip', id, tab: 'overview' })
  }
  return <>
    <Bar at="trips" title="Your trips">
      {data.trips.length > 0 && <button className="main-button" onClick={() => editTrip(null)}>Start a new trip</button>}
    </Bar>
    <main className="page stack">
      <Proposals />
      {!data.trips.length && (
        <section className="card welcome">
          <h2>Where to first?</h2>
          <p style={{ margin: '8px 0 18px' }}>Start a trip with a name and dates, then add flights, stays and plans to it. Everything is saved on this computer.</p>
          <div className="row">
            <button className="main-button" onClick={() => editTrip(null)}>Start your first trip</button>
            <button className="plain-button" onClick={() => void sample()}>Look around a sample trip</button>
          </div>
        </section>
      )}
      {planned.length > 0 && <>
        <Heading>Planning now</Heading>
        <div className="trip-grid">{planned.map((t) => <TripCard key={t.id} trip={t} />)}</div>
      </>}
      {past.length > 0 && <>
        <Heading>Past trips</Heading>
        <div className="trip-grid past">{past.map((t) => <TripCard key={t.id} trip={t} past />)}</div>
      </>}
    </main>
  </>
}

function TripCard({ trip, past = false }: { trip: Trip; past?: boolean }) {
  const { data, go } = useApp()
  const ex = useExchange()
  const items = data.items.filter((i) => i.tripId === trip.id)
  const nights = tripNights(trip)
  const slept = nights.filter((n) => stayOn(items, n)).length
  const { perPerson, unknown } = summarise(trip, items, ex, aroundTrip(data, trip).extras)
  const stays = !nights.length ? 'A day trip' : slept === nights.length ? 'Every night has a stay' : slept ? `${slept} of ${nights.length} nights have a stay` : 'No stays booked yet'
  return (
    <article className={'card trip-card' + (past ? ' small' : '')}>
      <img src={coverUrl(trip.cover)} alt="" />
      <div className="body">
        <h3><button onClick={() => go({ at: 'trip', id: trip.id, tab: firstTab(trip) })}>{trip.name}</button></h3>
        <div className="dates">{rangeLabel(trip.startDate, trip.endDate)}</div>
        <div className="facts num">
          {!past && <div>{stays}</div>}
          <div>{perPerson ? `${money(perPerson, ex.currency)}${trip.people > 1 ? ' per person' : ''}${past ? '' : ' so far'}` : unknown ? 'Waiting for exchange rates' : 'Nothing spent yet'}</div>
        </div>
      </div>
    </article>
  )
}
