import { useState } from 'react'
import { addDays, dateNumber, longDay, weekday } from '../../../shared/dates'
import { money } from '../../../shared/money'
import { sameName } from '../../../shared/spots'
import { SINGLES, TAP, passCost, paysOff, putOn, ticketsCost, type CityTickets, type Pass } from '../../../shared/transport'
import { CurrencySelect } from '../parts/controls'
import { NotesField, NumberField, TextField } from '../parts/fields'
import { Icon } from '../parts/Icon'
import type { Editing } from './Transport'

export const blankCity = (city: string, currency: string): CityTickets => ({ city, currency, single: null, passes: [], on: {}, bought: false, note: '' })
const many = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

/** How people get around in one city on each day: with a pass, with single tickets, or by tapping a card as they go. */
export function CityCard({ city, days, tickets: t, editing: { trip, change } }: { city: string; days: string[]; tickets: CityTickets; editing: Editing }) {
  const [brush, setBrush] = useState(t.passes[0]?.id ?? TAP)
  const { people } = trip
  const set = (fn: (t: CityTickets) => Partial<CityTickets>, bought = false): void => change((plan) => {
    const now = plan.tickets.find((x) => sameName(x.city, city)) ?? t
    const next = { ...now, bought, ...fn(now) }
    return { ...plan, tickets: [...plan.tickets.filter((x) => !sameName(x.city, city)), next] }
  })
  const setPass = (id: string, changes: Partial<Pass>): void => set((now) => ({ passes: now.passes.map((p) => (p.id === id ? { ...p, ...changes } : p)) }))
  const kinds = [{ id: TAP, name: 'Tap as you go' }, { id: SINGLES, name: 'Single tickets' }, ...t.passes.map((p) => ({ id: p.id, name: p.name.trim() || 'Pass' }))]
  const active = kinds.some((k) => k.id === brush) ? brush : TAP
  const say = (n: number): string => money(Math.round(n * 100) / 100, t.currency)
  const best = paysOff(t, people)
  const verdict = best && `${t.passes.length > 1 && best.pass.name.trim() ? best.pass.name.trim() : 'The pass'} pays off from ${many(best.rides, 'ride')} a day.`
  const total = ticketsCost(t, days, people)
  const covered = days.filter((d) => t.on[d]).length
  // A long stay gets a row for each seven days.
  const rows = Array.from({ length: Math.ceil(days.length / 7) }, (_, i) => days.slice(i * 7, i * 7 + 7))

  return (
    <section className="card city" aria-label={`Tickets in ${city}`}>
      <div className="row"><h2>Tickets in {city}</h2><span className="soft push">Trams, buses and metro, {covered} of {many(days.length, 'day')}</span></div>
      {t.passes.map((p) => (
        <div className="pass" key={p.id}>
          <TextField label="Pass" value={p.name} placeholder="Day pass" onSave={(name) => setPass(p.id, { name })} />
          <NumberField label="Price" value={p.price} placeholder="8.50" onSave={(price) => setPass(p.id, { price })} />
          <NumberField label="Days" whole min={1} value={p.days} onSave={(n) => setPass(p.id, { days: Math.min(366, n ?? 1) })} />
          <NumberField label="People" whole min={1} value={p.people} onSave={(n) => setPass(p.id, { people: Math.min(100, n ?? 1) })} />
          <button className="icon-button" aria-label={`Remove ${p.name || 'this pass'}`} onClick={() => set((now) => ({ passes: now.passes.filter((x) => x.id !== p.id), on: Object.fromEntries(Object.entries(now.on).filter(([, v]) => v.pass !== p.id)) }))}><Icon name="cross" size={20} /></button>
        </div>
      ))}
      {t.passes.length > 0 && <div className="row num city-single">
        <NumberField label="One ride costs" value={t.single} placeholder="1.30" onSave={(single) => set(() => ({ single }))} />
        <label><span className="label">Currency</span><CurrencySelect id="city-currency" value={t.currency} onChange={(currency) => set(() => ({ currency }))} /></label>
        {verdict && <p className="split" role="status"><b>{verdict}</b></p>}
      </div>}
      <div className="row"><b>{covered ? 'Click a day to change it' : 'Pick one and click the days'}</b>
        {kinds.map((k) => <button key={k.id} className={k.id === active ? 'main-button' : 'plain-button'} aria-pressed={k.id === active} onClick={() => setBrush(k.id)}>{k.name}</button>)}
        <button className="link-button" onClick={() => { const id = crypto.randomUUID(); set((now) => ({ passes: [...now.passes, { id, name: '', price: null, days: 1, people: 1 }] })); setBrush(id) }}>{t.passes.length ? 'Add another pass' : 'Add a pass'}</button>
      </div>
      {rows.map((row) => (
        <div className="ticket-days num" key={row[0]} style={{ gridTemplateColumns: `repeat(${rows.length > 1 ? 7 : row.length}, minmax(0, 1fr))` }}>
          {row.map((day, i) => {
            const there = t.on[day]
            const joined = (d: string | undefined): boolean => d !== undefined && there !== undefined && t.on[d]?.start === there.start
            if (joined(row[i - 1]) && row[i - 1] === addDays(day, -1)) return null
            let long = 1
            while (joined(row[i + long]) && row[i + long] === addDays(day, long)) long++
            const last = row[i + long - 1]!
            const name = there ? kinds.find((k) => k.id === there.pass)?.name ?? '' : 'Not sorted yet'
            const cost = there ? passCost(t, there.pass, people) : null
            return (
              <button key={day} className={'day-tick' + (there ? (t.bought && cost !== null ? ' booked' : ' on') : '')} style={{ gridColumn: `span ${long}` }} aria-label={`${longDay(day)}: ${name}`} onClick={() => set((now) => ({ on: putOn(now, days, active, day) }))}>
                <small>{weekday(day)} {dateNumber(day)}{long > 1 && ` to ${weekday(last)} ${dateNumber(last)}`}</small><b>{name}</b>{cost ? <small>{say(cost)}</small> : null}
              </button>
            )
          })}
        </div>
      ))}
      <NotesField label="Notes" value={t.note} placeholder="Discounts, where to buy it" onSave={(note) => set(() => ({ note }), t.bought)} />
      {total > 0 && (
        <div className="row num">
          <div><b className="city-total">{say(total)}</b>{people > 1 && ` for ${people}, ${say(total / people)} per person`}</div>
          <button className={(t.bought ? 'main-button' : 'plain-button') + ' push'} aria-pressed={t.bought} onClick={() => set(() => ({}), !t.bought)}>{t.bought ? 'Bought' : 'Mark as bought'}</button>
        </div>
      )}
    </section>
  )
}
