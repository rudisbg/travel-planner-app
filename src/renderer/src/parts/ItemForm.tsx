import { useState } from 'react'
import { ACTIVITY_KINDS, CATEGORY_GROUPS, categoryFor, categoryOf, kindFor } from '../../../shared/categories'
import { toNumber } from '../../../shared/money'
import { KINDS, KIND_LABEL, SHARED_KINDS, TRAVEL_KINDS, type Basis, type Item, type ItemFields, type Kind, type Spot, type Trip } from '../../../shared/types'
import { minutesUnderway, spell, sureZones, zonesOf } from '../../../shared/where'
import { ITEM_CHECKS, blankItem, itemProblems, pick, settle } from '../../../shared/validate'
import type { SpotType } from '../../../shared/spots'
import { useApp } from '../app-context'
import { Choices, CurrencySelect, DateField, Dialog, Field, TimeInput, ZoneSelect } from './controls'
import { knownPlaces, nearTrip, placeText, staysOf } from './near'
import { PlaceField, type Known } from './PlaceField'

const TITLE_HINT: Partial<Record<Kind, string>> = { flight: 'Flight to Bergen', car: 'Pick up the car', train: 'Train to Oslo', concert: 'Concert' }

/** Everything except stays, which have their own form. */
export function ItemForm({ trip, item, start, onClose, onAdded }: {
  trip: Trip; item: Item | null; start?: Partial<ItemFields>; onClose: () => void; onAdded: (id: string) => void
}) {
  const { act, say, removeItem, data } = useApp()
  const first: ItemFields = item ? (pick(item, ITEM_CHECKS) as unknown as ItemFields) : { ...blankItem(), currency: data.settings.currency, ...start }
  const [form, setForm] = useState(first)
  const text = (v: number | null): string => (v === null ? '' : String(v))
  const [typed, setTyped] = useState({ price: text(first.price), deposit: text(first.deposit) })
  const [error, setError] = useState('')
  const [zones, setZones] = useState(Boolean(first.startZone || first.endZone))

  /** Follows the name until somebody chooses it, or until it is known from the map. */
  const [ownCategory, setOwnCategory] = useState(() => {
    const guess = categoryOf(first)
    return first.category !== '' && !(guess?.type === first.category && guess.kind === first.subcategory)
  })
  const [chosen, setChosen] = useState(false)
  /** The saved place that was picked, to tie it to this plan. */
  const [spot, setSpot] = useState<Spot | null>(null)
  /** A pasted link only gave an address. */
  const [check, setCheck] = useState(false)

  const travel = TRAVEL_KINDS.includes(form.kind)
  const car = form.kind === 'car'
  const shared = SHARED_KINDS.includes(form.kind)
  const set = (changes: Partial<ItemFields>): void => { setForm((f) => ({ ...f, ...changes })); setError('') }
  const type = (key: keyof typeof typed) => (e: { target: { value: string } }): void => { setTyped((t) => ({ ...t, [key]: e.target.value })); setError('') }

  const active = ACTIVITY_KINDS.includes(form.kind)
  const guess = active && !ownCategory ? categoryOf(form) : null
  const places = data.places.filter((p) => p.tripId === trip.id)
  const known = knownPlaces(data, trip, travel)
  const near = nearTrip(data, trip, form.startDate)
  const search = (words: string) => (travel ? window.planner.call('suggestStops', words, near[0] ?? null) : window.planner.call('searchPlaces', words, near, null))
  const openLink = (text: string) => window.planner.call('openMapLink', text, near)
  const pickPlace = (_: string, f: Known): void => {
    setCheck(Boolean(f.check))
    if (travel) return set({ place: f.name, lat: f.lat, lon: f.lon })
    setSpot(f.spot ?? null)
    // A whole town is no spot for a pin.
    const exact = !f.town
    set({
      place: exact && !car ? placeText(f.name, f, staysOf(data, trip)) : f.name, lat: exact ? f.lat : null, lon: exact ? f.lon : null, pin: exact && active ? 'you' : '',
      ...(form.title.trim() ? {} : { title: f.name }), ...(f.link && !form.link ? { link: f.link } : {}),
      ...(exact && active && f.type && !chosen ? { category: f.type, subcategory: f.kind ?? 'Other', kind: form.kind === 'activity' ? kindFor(f.type, f.kind ?? '') : form.kind } : {})
    })
    if (exact && active && f.type && !chosen) setOwnCategory(true)
  }
  const pickEnd = (_: string, f: Known): void => { setCheck(Boolean(f.check)); set({ endPlace: f.name, endLat: f.lat, endLon: f.lon }) }

  const full = settle({
    ...form, ...(guess ? { category: guess.type, subcategory: guess.kind } : active && !ownCategory ? { category: '', subcategory: '' } : {}),
    price: toNumber(typed.price), deposit: car ? toNumber(typed.deposit) : null,
    endPlace: travel ? form.endPlace : '',
    startZone: travel && zones ? form.startZone : null, endZone: travel && zones ? form.endZone : null
  })

  const zone = zonesOf(full, trip, places)
  const under = travel && sureZones(full, places) ? minutesUnderway(full, zone) : null
  const cityOf = (z: string): string => z.split('/').at(-1)!.replaceAll('_', ' ')

  const save = async (): Promise<void> => {
    if (!full.title.trim()) return setError('Give it a name first.')
    for (const [key, label] of [['price', 'price'], ['deposit', 'deposit']] as const) {
      if (Number.isNaN(full[key])) return setError(`The ${label} should be a number.`)
    }
    const wrong = itemProblems(full)
    if (wrong.length) return setError(plain(wrong[0]!) + '.')
    const done = item ? await act('changeItem', item.id, full) : await act('addItem', trip.id, full)
    if (!done) return
    const id = typeof done.value === 'string' ? done.value : item!.id
    if (spot && !(spot.itemId && data.items.some((i) => i.id === spot.itemId))) await act('linkSpot', spot.id, id)
    say({ text: item ? `${full.title} saved.` : `${full.title} added.` })
    onClose()
    if (typeof done.value === 'string') onAdded(done.value)
  }

  return (
    <Dialog title={item ? `Edit ${item.title}` : 'Add a booking or plan'} onClose={onClose} onSubmit={() => void save()} footer={<>
      <button className="main-button">{item ? 'Save' : 'Add to the trip'}</button>
      <button type="button" className="plain-button" onClick={onClose}>Cancel</button>
      {item && <button type="button" className="link-button push" onClick={() => { onClose(); removeItem(data.items.find((i) => i.id === item.id) ?? item) }}>Remove it</button>}
      {error && <p className="warn" role="alert" style={{ flexBasis: '100%' }}>{error}</p>}
    </>}>
      <Field label="What is it" size="one">{(id) => (
        <select id={id} value={form.kind} onChange={(e) => { const kind = e.target.value as Kind; setOwnCategory(false); setChosen(false); set({ kind, category: '', subcategory: '' }) }}>
          {KINDS.filter((k) => k !== 'stay').map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
      )}</Field>
      <div className="field" style={{ gridColumn: 'span 3' }}>
        <label htmlFor="item-title">Name</label>
        <input id="item-title" autoFocus value={form.title} placeholder={TITLE_HINT[form.kind] ?? 'Castle tour'} onChange={(e) => set({ title: e.target.value })} />
      </div>
      <div className="field all">
        <Choices label="Is it booked" options={[['no', 'Just planned'], ['yes', 'Booked']]} value={form.booked ? 'yes' : 'no'} onPick={(v) => set({ booked: v === 'yes' })} />
      </div>

      <Field label={car ? 'Pick up' : travel ? 'Leaves' : 'Day'} size="one">{(id) => (
        <DateField id={id} min={trip.startDate} max={trip.endDate} value={form.startDate} onChange={(startDate) => set({ startDate })} />
      )}</Field>
      <Field label="Time" size="one">{(id) => <TimeInput id={id} value={form.startTime} onChange={(startTime) => set({ startTime })} />}</Field>
      <Field label={car ? 'Return' : travel ? 'Arrives' : 'Ends on another day'} size="one">{(id) => (
        <DateField id={id} min={form.startDate ?? trip.startDate} max={trip.endDate} value={form.endDate} onChange={(endDate) => set({ endDate })} />
      )}</Field>
      <Field label={car || travel ? 'Time' : 'Ends at'} size="one">{(id) => <TimeInput id={id} value={form.endTime} onChange={(endTime) => set({ endTime })} />}</Field>

      <Field label={travel ? 'From' : 'Place'} size={travel || active ? 'half' : 'all'}>{(id) => (
        <PlaceField id={id} value={form.place} known={known} search={search} openLink={openLink} onChange={(place) => { setSpot(null); setCheck(false); set({ place, lat: null, lon: null, pin: '' }) }} onPick={pickPlace} />
      )}</Field>
      {travel && <Field label="To">{(id) => (
        <PlaceField id={id} value={form.endPlace} known={known} search={search} openLink={openLink} onChange={(endPlace) => { setCheck(false); set({ endPlace, endLat: null, endLon: null }) }} onPick={pickEnd} />
      )}</Field>}
      {active && <Field label="Category">{(id) => (
        <select id={id} value={full.category ? `${full.category}|${full.subcategory}` : ''} onChange={(e) => {
          const [category = '', subcategory = ''] = e.target.value.split('|') as [SpotType | '', string]
          setOwnCategory(true)
          setChosen(true)
          set({ category, subcategory, kind: category ? kindFor(category, subcategory) : categoryFor(form.kind) || form.kind === 'food' ? 'activity' : form.kind })
        }}>
          <option value="">Just an activity</option>
          {CATEGORY_GROUPS.map((g) => <optgroup key={g.type} label={g.label}>{g.kinds.map((k) => <option key={k} value={`${g.type}|${k}`}>{k === 'Other' ? `Other, ${g.label.toLowerCase()}` : k}</option>)}</optgroup>)}
        </select>
      )}</Field>}
      {check && <p className="field all hint">The link has no exact spot in it, so check the pin on the map afterwards. You can drag it.</p>}
      {travel && !zones && <p className="field all hint num" role="status">
        {[zone.start !== zone.end && `Leaves in ${cityOf(zone.start)} time, arrives in ${cityOf(zone.end)} time.`, under !== null && `${spell(under)} on the way.`].filter(Boolean).join(' ')}{' '}
        <button type="button" className="link-button" onClick={() => setZones(true)}>Set the time zones by hand</button>
      </p>}
      {travel && zones && <>
        <Field label="Time zone where it leaves">{(id) => <ZoneSelect id={id} value={form.startZone ?? ''} none="From the place" onChange={(z) => set({ startZone: z || null })} />}</Field>
        <Field label="Time zone where it arrives">{(id) => <ZoneSelect id={id} value={form.endZone ?? ''} none="From the place" onChange={(z) => set({ endZone: z || null })} />}</Field>
      </>}

      <div className="section-title">Cost</div>
      <Field label={trip.people > 1 && !shared ? 'Price per person' : 'Price'} size="one">{(id) => <input id={id} inputMode="decimal" value={typed.price} onChange={type('price')} />}</Field>
      <Field label="Currency" size="one">{(id) => <CurrencySelect id={id} value={form.currency} onChange={(currency) => set({ currency })} />}</Field>
      {shared && trip.people > 1 && <Field label="The price is">{(id) => (
        <select id={id} value={form.basis} onChange={(e) => set({ basis: e.target.value as Basis })}><option value="person">per person</option><option value="total">for the group</option></select>
      )}</Field>}
      {car && <Field label="Deposit">{(id) => <input id={id} inputMode="decimal" value={typed.deposit} onChange={type('deposit')} />}</Field>}

      <div className="section-title">Details</div>
      <Field label="Booking reference">{(id) => <input id={id} value={form.reference} onChange={(e) => set({ reference: e.target.value })} />}</Field>
      <Field label="Link">{(id) => <input id={id} type="url" placeholder="https://" value={form.link} onChange={(e) => set({ link: e.target.value.trim() })} />}</Field>
      <Field label="Instructions and notes" size="all">{(id) => <textarea id={id} value={form.info} onChange={(e) => set({ info: e.target.value })} />}</Field>
    </Dialog>
  )
}

const LABELS: Record<string, string> = { price: 'The price', people: 'The number of people', deposit: 'The deposit', currency: 'The currency', link: 'The link', title: 'The name', startDate: 'The day', endDate: 'The end day' }
/** Checks name fields the way files do. The form names them the way people do. */
export const plain = (problem: string): string => problem.replace(/^"(\w+)"/, (_, key: string) => LABELS[key] ?? key)
