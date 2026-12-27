import { shortDay, isDay } from '../../../shared/dates'
import { money } from '../../../shared/money'
import type { Item, Proposal, Spot, Trip } from '../../../shared/types'
import { useApp } from '../app-context'

const NAMES: Record<string, string> = {
  title: 'Name', name: 'Name', kind: 'Kind', booked: 'Booked', startDate: 'Day', startTime: 'Time', endDate: 'End day', endTime: 'End time',
  startZone: 'Time zone', endZone: 'Time zone on arrival', place: 'Place', endPlace: 'To', info: 'Notes', reference: 'Reference', link: 'Link',
  price: 'Price', currency: 'Currency', type: 'Type', note: 'Notes', lat: 'Latitude', lon: 'Longitude', basis: 'Price is', people: 'People', deposit: 'Deposit', rating: 'Rating', payment: 'Payment', destinations: 'Places', timeZone: 'Time zone', notes: 'Notes'
}

function show(key: string, value: unknown, currency: string): string {
  if (value === null || value === '' || value === undefined) return 'nothing'
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  if ((key === 'price' || key === 'deposit') && typeof value === 'number') return money(value, currency)
  if (isDay(value)) return shortDay(value)
  return String(value)
}

/** Changes and removals an AI chat asked for. Nothing happens until one is approved. */
export function Proposals({ tripId }: { tripId?: string }) {
  const { data, act } = useApp()
  const target = (p: Proposal): Trip | Item | Spot | undefined =>
    p.target === 'trip' ? data.trips.find((t) => t.id === p.targetId) : p.target === 'spot' ? data.spots.find((s) => s.id === p.targetId) : data.items.find((i) => i.id === p.targetId)
  const list = data.proposals.filter((p) => {
    if (!tripId) return true
    const t = target(p)
    return t && (('tripId' in t ? t.tripId : t.id) === tripId)
  })
  if (!list.length) return null
  return (
    <section className="card" aria-label="Suggested by the AI chat">
      <h2>Suggested by the AI chat</h2>
      <ul className="lines">
        {list.map((p) => {
          const now = target(p)
          const title = now ? ('title' in now ? now.title : now.name) : 'Something already removed'
          const currency = now && 'currency' in now ? now.currency : 'EUR'
          return (
            <li key={p.id}>
              <b>{p.action === 'remove' ? `Remove ${title}` : `Change ${title}`}</b>
              {p.action === 'change' && now && Object.entries(p.set).map(([key, value]) => (
                <div key={key}>{NAMES[key] ?? key}: {show(key, (now as unknown as Record<string, unknown>)[key], currency)} becomes <b>{show(key, value, typeof p.set.currency === 'string' ? p.set.currency : currency)}</b></div>
              ))}
              <div className="row" style={{ marginTop: 8 }}>
                <button className="main-button" disabled={!now} onClick={() => void act('decideProposal', p.id, true)}>{p.action === 'remove' ? 'Remove it' : 'Change it'}</button>
                <button className="plain-button" onClick={() => void act('decideProposal', p.id, false)}>No thanks</button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
