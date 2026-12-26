import { euros, summarise } from '../../../shared/costs'
import { addDays, dateNumber, dayRange, today, weekday } from '../../../shared/dates'
import { entriesOn, stayName, stayOn, todos } from '../../../shared/plan'
import type { Trip } from '../../../shared/types'
import { useApp, useTime } from '../app-context'
import { Proposals } from '../parts/Proposals'
import { Sign } from '../parts/wood'

/** Sign lengths differ a little, as on a real signpost. */
const UNEVEN = [4, 14, 0, 10, 2, 12, 6, 0]

export function Overview({ trip }: { trip: Trip }) {
  const { data, go, editItem } = useApp()
  const time = useTime()
  const items = data.items.filter((i) => i.tripId === trip.id)
  const past = trip.endDate < today()
  const todo = past ? [] : todos(trip, items)
  const undated = items.filter((i) => !i.startDate)
  const costs = summarise(trip, items)
  const open = (itemId?: string): void => go({ at: 'trip', id: trip.id, tab: 'calendar', itemId })
  const addStay = (from: string, to: string): void => editItem(trip, null, { kind: 'stay', startDate: from, endDate: to })

  return (
    <div className="columns">
      <div className="main-column">
        <div className="post" aria-hidden="true" />
        <ol className="days">
          {dayRange(trip.startDate, trip.endDate).map((day, i) => {
            const entries = entriesOn(items, day)
            const stay = stayOn(items, day)
            return (
              <li key={day}>
                <div style={{ marginRight: UNEVEN[i % 8] }}>
                  <Sign className="day-sign" flip={i % 2 === 1}><b>{dateNumber(day)}</b> {weekday(day)}</Sign>
                </div>
                <div className="card day-card">
                  <ul>
                    {entries.map((e) => (
                      <li key={e.item.id + e.part} className="entry">
                        <span className="when num">{e.time && time(e.time)}</span>
                        <button onClick={() => open(e.item.id)}>{e.title}</button>
                        <span className={'tag' + (e.item.booked ? ' booked' : '')}>{e.item.booked ? 'Booked' : 'Planned'}</span>
                      </li>
                    ))}
                    {!entries.length && <li className="soft">Nothing planned</li>}
                  </ul>
                  <div className="sleep">
                    {day === trip.endDate ? null : stay
                      ? <><small>Sleep in</small><button className="stay" onClick={() => open(stay.id)}>{stayName(stay)}</button></>
                      : !past && <button className="link-button" onClick={() => addStay(day, addDays(day, 1))}>Add a stay</button>}
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      </div>

      <div className="side-column stack">
        <Proposals tripId={trip.id} />
        {!past && (
          <section className="card">
            <h2>Still to sort out</h2>
            {todo.length ? (
              <ul className="lines">
                {todo.map((t) => (
                  <li key={t.key}>
                    <b>{t.title}</b>
                    <div>{t.detail}</div>
                    <button className="link-button" onClick={() => (t.action.type === 'stay' ? addStay(t.action.from, t.action.to) : open(t.action.itemId))}>{t.action.label}</button>
                  </li>
                ))}
              </ul>
            ) : <p style={{ marginTop: 6 }}>All sorted. Every night has a stay and the tickets are attached.</p>}
          </section>
        )}
        <section className="card num">
          <h2>Cost so far</h2>
          {costs.total > 0 ? (
            <table className="costs">
              <tbody>{costs.rows.map((r) => <tr key={r.category}><th scope="row">{r.category}</th><td>{euros(r.total)}</td></tr>)}</tbody>
              <tfoot>
                <tr className="total"><th scope="row">Total</th><td>{euros(costs.total)}</td></tr>
                {trip.people > 1 && <tr className="each"><th scope="row">Per person, {trip.people} going</th><td>{euros(costs.perPerson)}</td></tr>}
              </tfoot>
            </table>
          ) : <p style={{ marginTop: 6 }}>Booked things with a price add up here.</p>}
          {costs.planned > 0 && <p className="soft" style={{ marginTop: 8 }}>Planned but not booked: {euros(costs.planned)}</p>}
        </section>
        {undated.length > 0 && (
          <section className="card">
            <h2>Ideas without a day</h2>
            <ul className="lines">
              {undated.map((i) => <li key={i.id}><button className="link-button" onClick={() => open(i.id)}>{i.title}</button>{i.place && <div>{i.place}</div>}</li>)}
            </ul>
          </section>
        )}
        {(trip.destinations || trip.notes) && (
          <section className="card">
            <h2>Notes</h2>
            {trip.destinations && <p style={{ marginTop: 6, fontWeight: 700 }}>{trip.destinations}</p>}
            {trip.notes && <p style={{ marginTop: 6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{trip.notes}</p>}
          </section>
        )}
      </div>
    </div>
  )
}
