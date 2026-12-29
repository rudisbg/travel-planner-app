import { useState, type ReactNode } from 'react'
import { addDays, longDay } from '../../../shared/dates'
import { inCurrency, money, roundMoney, toNumber } from '../../../shared/money'
import { CAR_SIZES, blankOffer, offerTotal, openRentals, partTitle, pickedOffer, rentalItem, rentalSpan, type Insurance, type Offer, type Rental } from '../../../shared/transport'
import { OFFER_CHECKS, pick, problems } from '../../../shared/validate'
import { useApp, useExchange } from '../app-context'
import { CurrencySelect, Dialog, Field } from '../parts/controls'
import { Check, insuranceOptions, NotesField, Stepper, Switch, TimeField } from '../parts/fields'
import { pickWay, type Editing } from './Transport'

/** Cars to compare in columns, for the days that one covers. */
export function RentalCard({ rental, editing }: { rental: Rental; editing: Editing }) {
  const { trip, plan, parts, change, latest } = editing
  const { data, act, say } = useApp()
  const ex = useExchange()
  const [form, setForm] = useState<Offer | null>(null)
  const span = rentalSpan(rental, parts)
  if (!span) return null
  const set = (changes: Partial<Rental>): void => change((p) => ({ ...p, rentals: p.rentals.map((r) => (r.id === rental.id ? { ...r, ...changes } : r)) }))
  const setOffer = (id: string, changes: Partial<Offer>): void => change((p) => ({
    ...p, rentals: p.rentals.map((r) => (r.id === rental.id ? { ...r, offers: r.offers.map((o) => (o.id === id ? { ...o, ...changes } : o)) } : r))
  }))
  const open = openRentals(plan, data.items).some((r) => r.id === rental.id)
  const picked = pickedOffer(rental)
  const { days } = span
  const amount = (n: number, currency: string): string => { const c = inCurrency({ price: n, currency }, ex); return money(roundMoney(c.price!, c.currency), c.currency) }

  const book = async (): Promise<void> => {
    const now = latest().rentals.find((r) => r.id === rental.id)
    const offer = pickedOffer(now ?? null)
    if (now && offer && (await act('bookTransport', trip.id, rental.id, rentalItem(now, offer, rentalSpan(now, parts) ?? span)))) {
      say({ text: `${offer.company} is booked and in the calendar.`, undo: () => void act('unbookTransport', trip.id, rental.id) })
    }
  }
  const keep = (offer: Offer): void => {
    setForm(null)
    change((p) => ({
      ...p, rentals: p.rentals.map((r) => (r.id !== rental.id ? r : { ...r, offers: r.offers.some((o) => o.id === offer.id) ? r.offers.map((o) => (o.id === offer.id ? offer : o)) : [...r.offers, offer] }))
    }))
  }
  const remove = (offer: Offer): void => {
    setForm(null)
    const before = latest()
    change((p) => ({ ...p, rentals: p.rentals.map((r) => (r.id === rental.id ? { ...r, offers: r.offers.filter((o) => o.id !== offer.id), pickedId: r.pickedId === offer.id ? null : r.pickedId } : r)) }))
    say({ text: `${offer.company} removed.`, undo: () => change(() => before) })
  }

  const row = (label: string, cell: (o: Offer) => ReactNode) => <tr key={label}><th scope="row">{label}</th>{rental.offers.map((o) => <td key={o.id}>{cell(o)}</td>)}</tr>
  const total = (o: Offer): ReactNode => {
    const sum = offerTotal(o, days)
    if (sum === null) return '–'
    return <><b className="car-price">{amount(sum, o.currency)}</b>{trip.people > 1 && <small>{amount(sum / trip.people, o.currency)} per person</small>}{o.currency !== ex.currency && ex.rates && <small>entered as {money(sum, o.currency)}</small>}</>
  }
  const extra = (o: Offer, i: Insurance): boolean => i === 'none' || o[i] !== null || o.insurance === i
  const some = (has: (o: Offer) => unknown): boolean => rental.offers.some(has)

  return (
    <section className="card rental" aria-label="Rental car">
      <h2>Rental car</h2>
      <div className="row checks"><b>This car covers</b>
        {parts.filter((p) => p.leg?.rentalId === rental.id || (p.state !== 'booked' && (p.leg || !p.items.length) && (p.from && p.to || p.leg?.way === 'car'))).map((p) => {
          const on = p.leg?.way === 'car' && p.leg.rentalId === rental.id
          return <Check key={p.key} on={on} onChange={(now) => pickWay(editing, [p], now ? 'car' : null, ex.currency, data.items, { rentalId: rental.id })}>{partTitle(p)}</Check>
        })}
      </div>
      {open && <>
        <div className="row num rental-days">
          <Stepper label={`Pick up${span.parts[0]!.from ? `, ${span.parts[0]!.from}` : ''}`} less="Pick up a day earlier" more="Pick up a day later" onLess={() => set({ early: rental.early - 1 })} onMore={() => { if (days > 1) set({ early: rental.early + 1 }) }}>{longDay(span.from)}</Stepper>
          <Stepper label={`Drop off${span.parts.at(-1)!.to ? `, ${span.parts.at(-1)!.to}` : ''}`} less="Drop off a day earlier" more="Drop off a day later" onLess={() => { if (addDays(span.from, 1) < span.to) set({ late: rental.late - 1 }) }} onMore={() => set({ late: rental.late + 1 })}>{longDay(span.to)}</Stepper>
          <TimeField label="Pick up at" value={rental.startTime} onSave={(startTime) => set({ startTime })} />
          <TimeField label="Drop off at" value={rental.endTime} onSave={(endTime) => set({ endTime })} />
          <div className="stepper"><span className="label">For</span><div><b>{days === 1 ? '1 day' : `${days} days`}</b></div></div>
        </div>
        {rental.offers.length > 0 && (
          <div className="scroll"><table className="cars num" style={{ minWidth: 110 + rental.offers.length * 190 }}>
            <thead><tr><td />{rental.offers.map((o) => (
              <th scope="col" key={o.id} className={o === picked ? 'on' : undefined}><b>{o.company}</b><small>{o.size}{o.seats !== null && `, ${o.seats} seats`}</small><small>{o.automatic ? 'Automatic' : 'Manual'}</small>{o.batchId && <span className="tag ai">Added by AI</span>}</th>
            ))}</tr></thead>
            <tbody>
              {row('Insurance', (o) => <Switch label={`Insurance for ${o.company}`} options={insuranceOptions((i) => extra(o, i))} value={o.insurance} onPick={(insurance) => setOffer(o.id, { insurance })} />)}
              {row('Total', total)}
              {some((o) => o.risk[o.insurance] !== null) && row('If damaged', (o) => { const risk = o.risk[o.insurance]; return risk === null ? '–' : risk ? `You pay up to ${amount(risk, o.currency)}` : 'You pay nothing' })}
              {some((o) => o.deposit !== null) && row('Deposit', (o) => (o.deposit === null ? '–' : o.deposit ? amount(o.deposit, o.currency) : 'None'))}
              {some((o) => o.abroad !== null) && row('Other countries', (o) => (o.abroad === null ? '–' : <><b className={o.abroad ? undefined : 'not-allowed'}>{o.abroad ? 'Allowed' : 'Not allowed'}</b>{o.where && <small>{o.where}</small>}</>))}
              {some((o) => o.distance) && row('Distance', (o) => o.distance || '–')}
              {some((o) => o.note) && row('Notes', (o) => o.note)}
              {row('Choice', (o) => (
                <div className="row">
                  <button className={o === picked ? 'main-button' : 'plain-button'} aria-pressed={o === picked} aria-label={o === picked ? `Unpick ${o.company}` : `Pick ${o.company}`} onClick={() => set({ pickedId: o === picked ? null : o.id })}>{o === picked ? 'Picked' : 'Pick'}</button>
                  <button className="link-button" aria-label={`Edit ${o.company}`} onClick={() => setForm(o)}>Edit</button>
                  {o.link && <button className="link-button" onClick={() => void act('openLink', o.link)}>Open the page</button>}
                </div>
              ))}
            </tbody>
          </table></div>
        )}
      </>}
      <NotesField label="Notes for the whole rental" value={rental.notes} placeholder="Who drives, who rides along, which cards to bring" onSave={(notes) => set({ notes })} />
      {open && <div className="row">
        <button className="plain-button" onClick={() => setForm(blankOffer(ex.currency))}>Add a car you found</button>
        {picked && <button className="main-button push" onClick={() => void book()}>Confirm as booked</button>}
      </div>}
      {form && <OfferForm offer={form} onClose={() => setForm(null)} onSave={keep} onRemove={() => remove(form)} />}
    </section>
  )
}

function OfferForm({ offer, onClose, onSave, onRemove }: { offer: Offer; onClose: () => void; onSave: (offer: Offer) => void; onRemove: () => void }) {
  const [form, setForm] = useState(offer)
  const text = (v: number | null): string => (v === null ? '' : String(v))
  const [typed, setTyped] = useState({
    price: text(offer.price), partial: text(offer.partial), full: text(offer.full), deposit: text(offer.deposit), seats: text(offer.seats),
    none: text(offer.risk.none), riskPartial: text(offer.risk.partial), riskFull: text(offer.risk.full)
  })
  const [error, setError] = useState('')
  const set = (changes: Partial<Offer>): void => { setForm((f) => ({ ...f, ...changes })); setError('') }
  const number = (key: keyof typeof typed, label: string, placeholder = '') => (
    <Field label={label} size="one">{(id) => <input id={id} inputMode="decimal" placeholder={placeholder} value={typed[key]} onChange={(e) => { setTyped((t) => ({ ...t, [key]: e.target.value })); setError('') }} />}</Field>
  )
  const save = (): void => {
    if (!form.company.trim()) return setError('Give the company first.')
    const n = Object.fromEntries(Object.entries(typed).map(([k, v]) => [k, toNumber(v)])) as Record<keyof typeof typed, number | null>
    if (Object.values(n).some((v) => Number.isNaN(v))) return setError('The prices should be numbers.')
    const full: Offer = {
      ...form, id: form.id || crypto.randomUUID(), company: form.company.trim(), price: n.price, partial: n.partial, full: n.full, deposit: n.deposit, seats: n.seats,
      risk: { none: n.none, partial: n.riskPartial, full: n.riskFull }
    }
    // The first look at a car is with an insurance that has a price.
    if (full.insurance !== 'none' && full[full.insurance] === null) full.insurance = 'none'
    const wrong = problems(OFFER_CHECKS, pick(full, OFFER_CHECKS))
    if (wrong.length) return setError(wrong[0]!.replace(/^"(\w+)"/, (_, key: string) => ({ link: 'The link', seats: 'The number of seats', price: 'The price' })[key] ?? 'Every amount') + '.')
    onSave(full)
  }
  return (
    <Dialog title={offer.id ? `Edit ${offer.company}` : 'Add a car you found'} onClose={onClose} onSubmit={save} footer={<>
      <button className="main-button">{offer.id ? 'Save' : 'Add to compare'}</button>
      <button type="button" className="plain-button" onClick={onClose}>Cancel</button>
      {offer.id && <button type="button" className="link-button push" onClick={onRemove}>Remove it</button>}
      {error && <p className="warn" role="alert" style={{ flexBasis: '100%' }}>{error}</p>}
    </>}>
      <Field label="Company">{(id) => <input id={id} autoFocus value={form.company} placeholder="Green Fox Cars" onChange={(e) => set({ company: e.target.value })} />}</Field>
      <Field label="Link">{(id) => <input id={id} type="url" placeholder="https://" value={form.link} onChange={(e) => set({ link: e.target.value.trim() })} />}</Field>
      <Field label="Size">{(id) => <select id={id} value={form.size} onChange={(e) => set({ size: e.target.value })}>{CAR_SIZES.map((s) => <option key={s}>{s}</option>)}</select>}</Field>
      {number('seats', 'Seats', '5')}
      <Field label="Gearbox" size="one">{(id) => <select id={id} value={String(form.automatic)} onChange={(e) => set({ automatic: e.target.value === 'true' })}><option value="false">Manual</option><option value="true">Automatic</option></select>}</Field>

      <div className="section-title">Cost</div>
      {number('price', 'Price')}
      <Field label="Prices are" size="one">{(id) => <select id={id} value={form.per} onChange={(e) => set({ per: e.target.value as Offer['per'] })}><option value="day">per day</option><option value="total">in total</option></select>}</Field>
      <Field label="Currency">{(id) => <CurrencySelect id={id} value={form.currency} onChange={(currency) => set({ currency })} />}</Field>
      {number('partial', 'Partial insurance adds')}
      {number('full', 'Full insurance adds')}
      {number('deposit', 'Deposit')}

      <div className="section-title">What you pay if it gets damaged</div>
      {number('none', 'No insurance')}
      {number('riskPartial', 'Partial')}
      {number('riskFull', 'Full')}

      <div className="section-title">Rules</div>
      <Field label="Driving to other countries">{(id) => (
        <select id={id} value={String(form.abroad)} onChange={(e) => set({ abroad: e.target.value === 'null' ? null : e.target.value === 'true' })}><option value="null">Not known yet</option><option value="true">Allowed</option><option value="false">Not allowed</option></select>
      )}</Field>
      <Field label="Which countries">{(id) => <input id={id} value={form.where} placeholder="Austria, Italy" onChange={(e) => set({ where: e.target.value })} />}</Field>
      <Field label="Kilometres">{(id) => <input id={id} value={form.distance} placeholder="No km limit" onChange={(e) => set({ distance: e.target.value })} />}</Field>
      <Field label="Notes" size="all">{(id) => <textarea id={id} value={form.note} placeholder="Credit or debit card, how many cards, driver’s age" onChange={(e) => set({ note: e.target.value })} />}</Field>
    </Dialog>
  )
}
