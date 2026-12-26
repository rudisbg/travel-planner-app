import { useState } from 'react'
import { addDays } from '../../../shared/dates'
import { KINDS, KIND_LABEL, TRAVEL_KINDS, type Basis, type Item, type ItemFields, type Kind, type Trip } from '../../../shared/types'
import { BLANK_ITEM, ITEM_CHECKS, itemProblems, pick } from '../../../shared/validate'
import { useApp } from '../app-context'
import { costLines } from './cost-text'
import { Choices, Dialog, Field, ZoneSelect, toNumber } from './controls'

const BASIS_LABEL: Record<Basis, string> = { total: 'in total', person: 'per person', night: 'per night', day: 'per day' }
const TITLE_HINT: Partial<Record<Kind, string>> = { stay: 'Guesthouse by the lake', flight: 'Flight to Bergen', car: 'Pick up the car', train: 'Train to Oslo', concert: 'Concert' }

export function ItemForm({ trip, item, start, onClose, onAdded }: {
  trip: Trip; item: Item | null; start?: Partial<ItemFields>; onClose: () => void; onAdded: (id: string) => void
}) {
  const { act, say, removeItem, data } = useApp()
  const first: ItemFields = item ? (pick(item, ITEM_CHECKS) as unknown as ItemFields) : { ...BLANK_ITEM, ...start }
  const [form, setForm] = useState(first)
  const text = (v: number | null): string => (v === null ? '' : String(v))
  const [typed, setTyped] = useState({ price: text(first.price), people: text(first.people), count: String(first.count), deposit: text(first.deposit) })
  const [error, setError] = useState('')
  const [zones, setZones] = useState(Boolean(first.startZone || first.endZone))

  const travel = TRAVEL_KINDS.includes(form.kind)
  const stay = form.kind === 'stay'
  const car = form.kind === 'car'
  const set = (changes: Partial<ItemFields>): void => { setForm((f) => ({ ...f, ...changes })); setError('') }
  const type = (key: keyof typeof typed) => (e: { target: { value: string } }): void => { setTyped((t) => ({ ...t, [key]: e.target.value })); setError('') }

  const full: ItemFields = {
    ...form,
    price: toNumber(typed.price), people: toNumber(typed.people), deposit: car || stay ? toNumber(typed.deposit) : null,
    count: car ? (toNumber(typed.count) ?? 1) : 1,
    basis: (form.basis === 'night' && !stay) || (form.basis === 'day' && !car) ? 'total' : form.basis,
    endPlace: travel ? form.endPlace : '',
    startZone: travel && zones ? form.startZone : null, endZone: travel && zones ? form.endZone : null,
    startTime: stay ? null : form.startTime, endTime: stay ? null : form.endTime
  }
  const valid = !itemProblems({ ...full, title: full.title || 'x' }).length
  const cost = valid ? costLines(full, trip.people) : null
  const bases: Basis[] = stay ? ['total', 'person', 'night'] : car ? ['total', 'person', 'day'] : ['total', 'person']

  const save = async (): Promise<void> => {
    if (!full.title.trim()) return setError('Give it a name first.')
    for (const [key, label] of [['price', 'price'], ['people', 'number of people'], ['count', 'number of cars'], ['deposit', 'deposit']] as const) {
      if (Number.isNaN(full[key])) return setError(`The ${label} should be a number.`)
    }
    const wrong = itemProblems(full)
    if (wrong.length) return setError(plain(wrong[0]!) + '.')
    const done = item ? await act('changeItem', item.id, full) : await act('addItem', trip.id, full)
    if (!done) return
    say({ text: item ? `${full.title} saved.` : `${full.title} added.` })
    onClose()
    if (typeof done.value === 'string') onAdded(done.value)
  }

  return (
    <Dialog title={item ? `Edit ${item.title}` : stay ? 'Add a stay' : 'Add a booking or plan'} onClose={onClose} onSubmit={() => void save()} footer={<>
      <button className="plank-button">{item ? 'Save' : 'Add to the trip'}</button>
      <button type="button" className="plain-button" onClick={onClose}>Cancel</button>
      {item && <button type="button" className="link-button push" onClick={() => { onClose(); removeItem(data.items.find((i) => i.id === item.id) ?? item) }}>Remove it</button>}
      {error && <p className="warn" role="alert" style={{ flexBasis: '100%' }}>{error}</p>}
    </>}>
      <Field label="What is it" size="one">{(id) => (
        <select id={id} value={form.kind} onChange={(e) => set({ kind: e.target.value as Kind })}>
          {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
      )}</Field>
      <div className="field" style={{ gridColumn: 'span 3' }}>
        <label htmlFor="item-title">Name</label>
        <input id="item-title" autoFocus value={form.title} placeholder={TITLE_HINT[form.kind] ?? 'Castle tour'} onChange={(e) => set({ title: e.target.value })} />
      </div>
      <div className="field all">
        <Choices label="Is it booked" options={[['no', 'Just planned'], ['yes', 'Booked']]} value={form.booked ? 'yes' : 'no'} onPick={(v) => set({ booked: v === 'yes' })} />
      </div>

      <Field label={stay ? 'Arrive' : car ? 'Pick up' : travel ? 'Leaves' : 'Day'} size={stay ? 'half' : 'one'}>{(id) => (
        <input id={id} type="date" min={trip.startDate} max={trip.endDate} value={form.startDate ?? ''} onChange={(e) => {
          const day = e.target.value || null
          set({ startDate: day, ...(stay && day && (!form.endDate || form.endDate <= day) ? { endDate: addDays(day, 1) } : {}) })
        }} />
      )}</Field>
      {!stay && <Field label="Time" size="one">{(id) => <input id={id} type="time" value={form.startTime ?? ''} onChange={(e) => set({ startTime: e.target.value || null })} />}</Field>}
      <Field label={stay ? 'Leave' : car ? 'Return' : travel ? 'Arrives' : 'Ends on another day'} size={stay ? 'half' : 'one'}>{(id) => (
        <input id={id} type="date" min={form.startDate ?? trip.startDate} max={trip.endDate} value={form.endDate ?? ''} onChange={(e) => set({ endDate: e.target.value || null })} />
      )}</Field>
      {!stay && <Field label={car || travel ? 'Time' : 'Ends at'} size="one">{(id) => <input id={id} type="time" value={form.endTime ?? ''} onChange={(e) => set({ endTime: e.target.value || null })} />}</Field>}

      <Field label={travel ? 'From' : stay ? 'Town or area' : 'Place'} size={travel ? 'half' : 'all'}>{(id) => <input id={id} value={form.place} onChange={(e) => set({ place: e.target.value })} />}</Field>
      {travel && <Field label="To">{(id) => <input id={id} value={form.endPlace} onChange={(e) => set({ endPlace: e.target.value })} />}</Field>}
      {travel && !zones && <div className="field all"><button type="button" className="link-button" onClick={() => setZones(true)}>It crosses time zones</button></div>}
      {travel && zones && <>
        <Field label="Time zone where it leaves">{(id) => <ZoneSelect id={id} value={form.startZone ?? ''} none={`Same as the trip (${trip.timeZone})`} onChange={(z) => set({ startZone: z || null })} />}</Field>
        <Field label="Time zone where it arrives">{(id) => <ZoneSelect id={id} value={form.endZone ?? ''} none={`Same as the trip (${trip.timeZone})`} onChange={(z) => set({ endZone: z || null })} />}</Field>
      </>}

      <div className="section-title">Cost</div>
      <Field label="Price in euros" size="one">{(id) => <input id={id} inputMode="decimal" value={typed.price} onChange={type('price')} />}</Field>
      <Field label="The price is" size="one">{(id) => (
        <select id={id} value={bases.includes(form.basis) ? form.basis : 'total'} onChange={(e) => set({ basis: e.target.value as Basis })}>
          {bases.map((b) => <option key={b} value={b}>{BASIS_LABEL[b]}{b === 'day' ? ', one car' : ''}</option>)}
        </select>
      )}</Field>
      <Field label="People sharing it" size="one">{(id) => <input id={id} inputMode="numeric" value={typed.people} placeholder={`${trip.people}, everyone`} onChange={type('people')} />}</Field>
      {car && <Field label="Number of cars" size="one">{(id) => <input id={id} inputMode="numeric" value={typed.count} onChange={type('count')} />}</Field>}
      {(car || stay) && <Field label="Deposit" size="one">{(id) => <input id={id} inputMode="decimal" value={typed.deposit} onChange={type('deposit')} />}</Field>}
      {cost && <div className="split num" role="status"><b>{cost.total}</b>{cost.rest.length > 0 && <div>{cost.rest.join(', ')}</div>}</div>}

      <div className="section-title">Details</div>
      <Field label="Booking reference">{(id) => <input id={id} value={form.reference} onChange={(e) => set({ reference: e.target.value })} />}</Field>
      <Field label="Link">{(id) => <input id={id} type="url" placeholder="https://" value={form.link} onChange={(e) => set({ link: e.target.value.trim() })} />}</Field>
      <Field label="Instructions and notes" size="all">{(id) => <textarea id={id} value={form.info} onChange={(e) => set({ info: e.target.value })} />}</Field>
    </Dialog>
  )
}

const LABELS: Record<string, string> = { price: 'The price', people: 'The number of people', count: 'The number of cars', deposit: 'The deposit', link: 'The link', title: 'The name', startDate: 'The day', endDate: 'The end day' }
/** Checks name fields the way files do. The form names them the way people do. */
export const plain = (problem: string): string => problem.replace(/^"(\w+)"/, (_, key: string) => LABELS[key] ?? key)
