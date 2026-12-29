import { useState } from 'react'
import { addDays, rangeLabel } from '../../../shared/dates'
import { toNumber } from '../../../shared/money'
import type { Point } from '../../../shared/spots'
import { nightsIn } from '../../../shared/stays'
import { PAYMENTS, PAYMENT_LABEL, type Basis, type Item, type ItemFields, type Lodging, type Payment, type Stop, type Trip } from '../../../shared/types'
import { ITEM_CHECKS, blankItem, itemProblems, pick, settle } from '../../../shared/validate'
import { useApp, useExchange } from '../app-context'
import { costLines } from './cost-text'
import { CurrencySelect, DateField, Dialog, Field } from './controls'
import { plain } from './ItemForm'
import { PlaceField } from './PlaceField'

const BASIS_LABEL: [Basis, string][] = [['total', 'in total'], ['night', 'per night'], ['person', 'per person']]
export const RATING_LABEL: Record<Lodging, string> = { room: 'Rating', camp: 'Where the car goes', hut: 'Getting there' }
const RATING_HINT: Record<Lodging, string> = { room: '8.9 / 10', camp: 'On the pitch', hut: '2 hours on foot' }

/** Adds or edits a stay. With a stop it is an option to compare, and without one it is already booked. */
export function StayForm({ trip, stay, stop, onClose }: { trip: Trip; stay: Item | null; stop: Stop | null; onClose: () => void }) {
  const { act, say, removeItem, data } = useApp()
  const ex = useExchange()
  const option = stop !== null && !stay?.booked
  const first: ItemFields = stay ? (pick(stay, ITEM_CHECKS) as unknown as ItemFields)
    : { ...blankItem('stay'), currency: ex.currency, booked: !stop, startDate: stop?.startDate ?? null, endDate: stop?.endDate ?? null, place: stop?.place ?? '' }
  const [form, setForm] = useState(first)
  const text = (v: number | null): string => (v === null ? '' : String(v))
  const [typed, setTyped] = useState({ price: text(first.price), people: text(first.people), deposit: text(first.deposit) })
  const [error, setError] = useState('')
  /** Where a suggested town is. */
  const [at, setAt] = useState<Point | null>(null)
  const near = data.places.find((p) => p.tripId === trip.id) ?? null
  const lodging = stop?.lodging ?? 'room'

  const set = (changes: Partial<ItemFields>): void => { setForm((f) => ({ ...f, ...changes })); setError('') }
  const type = (key: keyof typeof typed) => (e: { target: { value: string } }): void => { setTyped((t) => ({ ...t, [key]: e.target.value })); setError('') }
  const price = toNumber(typed.price)
  const full = settle({ ...form, price: price === null && form.payment === 'free' ? 0 : price, people: toNumber(typed.people), deposit: toNumber(typed.deposit) })
  const cost = itemProblems({ ...full, title: full.title || 'x' }).length ? null : costLines(full, trip.people, ex)

  const save = async (): Promise<void> => {
    if (!full.title.trim()) return setError('Give it a name first.')
    for (const [key, label] of [['price', 'price'], ['people', 'number of people'], ['deposit', 'deposit']] as const) {
      if (Number.isNaN(full[key])) return setError(`The ${label} should be a number.`)
    }
    if (full.booked && !full.startDate) return setError('Add the day you arrive and the day you leave.')
    const wrong = itemProblems(full)
    if (wrong.length) return setError(plain(wrong[0]!) + '.')
    if (at) await act('setPlace', trip.id, full.place, { lat: at.lat, lon: at.lon })
    const done = stay ? await act('changeItem', stay.id, full) : stop ? await act('addOption', stop.id, full) : await act('addItem', trip.id, full)
    if (!done) return
    say({ text: stay ? `${full.title} saved.` : option ? `${full.title} added to compare.` : `${full.title} is booked and in the calendar.` })
    onClose()
  }

  return (
    <Dialog title={stay ? `Edit ${stay.title}` : option ? 'Add a stay you found' : 'Add a booked stay'} onClose={onClose} onSubmit={() => void save()} footer={<>
      <button className="main-button">{stay ? 'Save' : option ? 'Add to compare' : 'Add to the calendar'}</button>
      <button type="button" className="plain-button" onClick={onClose}>Cancel</button>
      {stay && <button type="button" className="link-button push" onClick={() => { onClose(); removeItem(stay) }}>Remove it</button>}
      {error && <p className="warn" role="alert" style={{ flexBasis: '100%' }}>{error}</p>}
    </>}>
      <Field label="Name">{(id) => <input id={id} autoFocus value={form.title} placeholder="Guesthouse by the lake" onChange={(e) => set({ title: e.target.value })} />}</Field>
      <Field label="Link">{(id) => <input id={id} type="url" placeholder="https://" value={form.link} onChange={(e) => set({ link: e.target.value.trim() })} />}</Field>
      {option ? <p className="field all soft">{stop.place && `${stop.place}, `}{rangeLabel(stop.startDate, stop.endDate)}, {nightsIn(stop) === 1 ? '1 night' : `${nightsIn(stop)} nights`}</p> : <>
        <Field label="Town or area">{(id) => (
          <PlaceField id={id} value={form.place} near={near} onChange={(place) => { set({ place }); setAt(null) }} onPick={(place, found) => { set({ place }); setAt(found) }} />
        )}</Field>
        <Field label="Arrive" size="one">{(id) => (
          <DateField id={id} min={trip.startDate} max={trip.endDate} value={form.startDate}
            onChange={(day) => set({ startDate: day, endDate: !day ? null : !form.endDate || form.endDate <= day ? addDays(day, 1) : form.endDate })} />
        )}</Field>
        <Field label="Leave" size="one">{(id) => <DateField id={id} min={trip.startDate} max={trip.endDate} value={form.endDate} onChange={(endDate) => set({ endDate })} />}</Field>
      </>}

      <div className="section-title">Cost</div>
      <Field label="Price" size="one">{(id) => <input id={id} inputMode="decimal" value={typed.price} onChange={type('price')} />}</Field>
      <Field label="Currency" size="one">{(id) => <CurrencySelect id={id} value={form.currency} onChange={(currency) => set({ currency })} />}</Field>
      <Field label="The price is">{(id) => (
        <select id={id} value={form.basis} onChange={(e) => set({ basis: e.target.value as Basis })}>
          {BASIS_LABEL.map(([b, label]) => <option key={b} value={b}>{label}</option>)}
        </select>
      )}</Field>
      <Field label="People sharing it">{(id) => <input id={id} inputMode="numeric" value={typed.people} placeholder={`${trip.people}, everyone`} onChange={type('people')} />}</Field>
      <Field label="Deposit">{(id) => <input id={id} inputMode="decimal" value={typed.deposit} onChange={type('deposit')} />}</Field>
      {cost && <div className="split num" role="status"><b>{cost.total}</b>{cost.rest.length > 0 && <div>{cost.rest.join(', ')}</div>}</div>}

      <div className="section-title">Details</div>
      <Field label={RATING_LABEL[lodging]}>{(id) => <input id={id} value={form.rating} placeholder={RATING_HINT[lodging]} onChange={(e) => set({ rating: e.target.value })} />}</Field>
      <Field label="Payment">{(id) => (
        <select id={id} value={form.payment} onChange={(e) => set({ payment: e.target.value as Payment })}>
          {PAYMENTS.map((p) => <option key={p} value={p}>{PAYMENT_LABEL[p]}</option>)}
        </select>
      )}</Field>
      {!option && <Field label="Booking reference">{(id) => <input id={id} value={form.reference} onChange={(e) => set({ reference: e.target.value })} />}</Field>}
      <Field label="Notes" size="all">{(id) => <textarea id={id} value={form.info} onChange={(e) => set({ info: e.target.value })} />}</Field>
    </Dialog>
  )
}
