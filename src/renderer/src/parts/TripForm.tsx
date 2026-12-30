import { useEffect, useRef, useState } from 'react'
import { today, addDays, daysBetween } from '../../../shared/dates'
import { toNumber } from '../../../shared/money'
import { moveNight, shareNights } from '../../../shared/stays'
import { sameName } from '../../../shared/spots'
import type { FoundPlace, Trip, TripFields, ZoneGuess } from '../../../shared/types'
import { TRIP_CHECKS, pick, tripProblems } from '../../../shared/validate'
import { zoneNow, zoneText } from '../../../shared/zones'
import { PRESET_COVERS, coverUrl, useApp } from '../app-context'
import { DateField, Dialog, Field } from './controls'
import { Stepper } from './fields'
import { plain } from './ItemForm'
import { PlaceField } from './PlaceField'
import { ZoneField } from './ZoneField'
import { PHOTOS, shrink } from './shrink'
import { useOnce } from './use-once'

export function TripForm({ trip, onClose }: { trip: Trip | null; onClose: () => void }) {
  const { act, say, go, data } = useApp()
  const [form, setForm] = useState<TripFields>(() => trip ? (pick(trip, TRIP_CHECKS) as unknown as TripFields) : {
    name: '', startDate: '', endDate: '', destinations: '', people: 1, timeZone: zoneNow(Intl.DateTimeFormat().resolvedOptions().timeZone), notes: ''
  })
  const [people, setPeople] = useState(String(form.people))
  const [error, setError] = useState('')
  /** Places that were picked from the suggestions, with where they are. */
  const [at, setAt] = useState<FoundPlace[]>([])
  const [asking, setAsking] = useState(false)
  const [guess, setGuess] = useState<ZoneGuess | null>(null)
  // The zone follows the name of a new trip until the person picks one.
  const [own, setOwn] = useState(trip !== null)
  const { name, destinations } = form
  useEffect(() => {
    if (trip && name === trip.name && destinations === trip.destinations) { setGuess(null); return }
    let old = false
    const timer = setTimeout(() => void window.planner.call('guessZone', name, destinations).then((r) => { if (!old && r.ok) setGuess(r.value) }), 400)
    return () => { old = true; clearTimeout(timer) }
  }, [trip, name, destinations])
  const zone = !own && guess ? guess.zone : form.timeZone
  // A new trip with several places asks how long it stays in each. They are shared out evenly until somebody changes that.
  const stops = trip ? [] : destinations.split(',').map((s) => s.trim()).filter((s, i, all) => s && all.findIndex((o) => sameName(o, s)) === i)
  const length = form.startDate && form.endDate ? Math.max(0, daysBetween(form.startDate, form.endDate)) : 0
  const [chosen, setChosen] = useState<number[] | null>(null)
  const nights = chosen?.length === stops.length && chosen.reduce((a, b) => a + b, 0) === length ? chosen : shareNights(length, stops.length)
  const file = useRef<HTMLInputElement>(null)
  const set = (changes: Partial<TripFields>): void => { setForm((f) => ({ ...f, ...changes })); setError(''); setMoving(false) }
  const [cover, setCover] = useState(trip?.cover ?? '')
  /** A photo that was opened just now. It is only kept with the rest of the form. */
  const [photo, setPhoto] = useState<{ url: string; jpeg: Uint8Array } | null>(null)
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])

  /** How far the whole trip moves. Only a first day that changes makes it longer or shorter instead. */
  const start = trip && form.startDate ? daysBetween(trip.startDate, form.startDate) : 0
  const end = trip && form.endDate ? daysBetween(trip.endDate, form.endDate) : 0
  const shift = start * end > 0 ? start : 0
  const shiftText = `${Math.abs(shift) === 1 ? '1 day' : `${Math.abs(shift)} days`} ${shift > 0 ? 'later' : 'earlier'}`
  const planned = trip ? data.items.filter((i) => i.tripId === trip.id && i.startDate) : []
  const booked = planned.filter((i) => i.booked).length
  const way = trip && data.transport[trip.id]
  const holds = planned.length > 0 || data.plans.some((p) => p.tripId === trip?.id && p.stops.length > 0) || Boolean(way && (way.legs.length || way.tickets.some((t) => Object.keys(t.on).length)))
  const [moving, setMoving] = useState(false)

  const save = useOnce(async (along?: boolean): Promise<void> => {
    if (!form.name.trim()) return setError('Give the trip a name first.')
    if (!form.startDate || !form.endDate) return setError('Choose the first and last day. You can change them later.')
    const going = toNumber(people)
    if (going === null) return setError('Say how many people are going.')
    const full = { ...form, timeZone: zone, people: going }
    const wrong = tripProblems(full)
    if (wrong.length) return setError(plain(wrong[0]!) + '.')
    if (shift && holds && along === undefined) return setMoving(true)
    const done = !trip ? await act('addTrip', full, stops.length > 1 ? stops.map((place, i) => ({ place, nights: nights[i]! })) : []) : along ? await act('moveTrip', trip.id, full, shift) : await act('changeTrip', trip.id, full)
    if (!done) return setMoving(false)
    const id = typeof done.value === 'string' ? done.value : trip!.id
    const names = full.destinations.split(',')
    for (const { name, lat, lon } of at) if (names.some((n) => sameName(n, name))) await act('setPlace', id, name, { lat, lon })
    if (trip && photo && cover === photo.url) await act('setCoverPhoto', trip.id, photo.jpeg)
    else if (trip && cover !== trip.cover && cover.startsWith('preset:')) await act('setPresetCover', trip.id, cover.slice(7))
    onClose()
    if (typeof done.value === 'string') go({ at: 'trip', id: done.value, tab: 'overview' })
    if (trip && along) say({ text: `${full.name} and everything in it moved ${shiftText}.`, undo: () => void act('moveTrip', trip.id, { startDate: trip.startDate, endDate: trip.endDate }, -shift) })
  })

  const remove = async (): Promise<void> => {
    if (!trip || !(await act('removeTrip', trip.id))) return
    onClose()
    go({ at: 'trips' })
    say({ text: `${trip.name} removed.`, undo: () => void act('restore', 'trip', trip.id) })
  }

  const useOwnPhoto = async (picked: File | undefined): Promise<void> => {
    if (!picked || !trip) return
    try {
      const jpeg = await shrink(picked)
      const url = URL.createObjectURL(new Blob([jpeg as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }))
      setPhoto({ url, jpeg })
      setCover(url)
      setError('')
    } catch {
      setError('That photo could not be read.')
    }
  }

  return (
    <Dialog title={trip ? 'Edit trip' : 'Start a new trip'} onClose={onClose} onSubmit={() => save()} changed={trip !== null && cover !== trip.cover} footer={asking && trip ? <>
      <p className="ask">Remove {trip.name} and everything in it?</p>
      <button type="button" className="main-button" onClick={() => void remove()}>Remove the trip</button>
      <button type="button" className="plain-button" onClick={() => setAsking(false)}>Keep it</button>
    </> : moving ? <>
      <p className="ask">The trip is {shiftText} now. Move everything in it along?{booked > 0 && ` ${booked === 1 ? 'One thing in it is' : `${booked} things in it are`} booked, so check those dates.`}</p>
      <button type="button" className="main-button" autoFocus onClick={() => save(true)}>Move it along</button>
      <button type="button" className="plain-button" onClick={() => save(false)}>Only change the trip dates</button>
      <button type="button" className="link-button" onClick={() => setMoving(false)}>Back</button>
    </> : <>
      <button className="main-button">{trip ? 'Save' : 'Start planning'}</button>
      <button type="button" className="plain-button" onClick={onClose}>Cancel</button>
      {trip && <button type="button" className="link-button push" onClick={() => setAsking(true)}>Remove this trip</button>}
      {error && <p className="warn" role="alert" style={{ flexBasis: '100%' }}>{error}</p>}
    </>}>
      <Field label="Name" size="all">{(id) => <input id={id} autoFocus={!trip} value={form.name} placeholder="Norway by train" onChange={(e) => set({ name: e.target.value })} />}</Field>
      <Field label="First day" size="half">{(id) => (
        <DateField id={id} value={form.startDate} min={trip ? undefined : addDays(today(), -3650)} within={trip ? [addDays(trip.startDate, -182), addDays(trip.startDate, 182)] : [today(), addDays(today(), 364)]}
          onChange={(day) => set({ startDate: day ?? '', ...(day && (!form.endDate || form.endDate < day) ? { endDate: day } : {}) })} />
      )}</Field>
      <Field label="Last day">{(id) => <DateField id={id} min={form.startDate || undefined} value={form.endDate} onChange={(day) => set({ endDate: day ?? '' })} />}</Field>
      <Field label="People going">{(id) => <input id={id} inputMode="numeric" value={people} onChange={(e) => { setPeople(e.target.value); setError('') }} />}</Field>
      <div className="field">
        <label htmlFor="trip-zone">Time zone there</label>
        <ZoneField id="trip-zone" value={zone} near={guess?.zone ?? zone} onChange={(timeZone) => { setOwn(true); set({ timeZone }) }} />
        <p className="hint" role="status">
          {!guess ? null
            : guess.zone === zone ? `${own ? 'Fits' : 'Picked from'} ${guess.from}.${guess.several ? ' That country has several time zones, so add a city under Places to be sure.' : ''}`
              : <button type="button" className="link-button" onClick={() => { setOwn(false); set({ timeZone: guess.zone }) }}>Use {zoneText(guess.zone)}, for {guess.from}</button>}
        </p>
      </div>
      <Field label="Places" size="all">{(id) => (
        <PlaceField id={id} several value={form.destinations} near={data.places.find((p) => p.tripId === trip?.id) ?? null} placeholder="Bergen, Flåm, Oslo"
          onChange={(destinations) => set({ destinations })} onPick={(destinations, found) => { set({ destinations }); setAt((known) => [...known, found]) }} />
      )}</Field>
      {stops.length > 1 && length > 0 && <fieldset className="field all share-nights">
        <legend className="label">Nights in each place</legend>
        {stops.map((place, i) => (
          <Stepper key={place} label={place} less={`One night less in ${place}`} more={`One night more in ${place}`} onLess={() => setChosen(moveNight(nights, i, -1))} onMore={() => setChosen(moveNight(nights, i, 1))}>{String(nights[i])}</Stepper>
        ))}
      </fieldset>}
      <Field label="Notes" size="all">{(id) => <textarea id={id} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />}</Field>
      {trip && <div className="field all">
        <span className="label">Photo</span>
        <div className="photos">
          {[photo?.url, trip.cover.startsWith('file:') && trip.cover].map((own) => own && (
            <button key={own} type="button" aria-label={own === photo?.url ? 'The photo you opened' : 'Your own photo'} aria-pressed={cover === own} onClick={() => setCover(own)}><img src={own === photo?.url ? own : coverUrl(own)} alt="" /></button>
          ))}
          {PRESET_COVERS.map(([name, label]) => (
            <button key={name} type="button" aria-label={label} aria-pressed={cover === 'preset:' + name} onClick={() => setCover('preset:' + name)}><img src={coverUrl('preset:' + name)} alt="" /></button>
          ))}
        </div>
        <button type="button" className="link-button" style={{ marginTop: 8 }} onClick={() => file.current?.click()}>Use your own photo</button>
        <input ref={file} type="file" accept={PHOTOS} hidden onChange={(e) => { void useOwnPhoto(e.target.files?.[0]); e.target.value = '' }} />
      </div>}
    </Dialog>
  )
}
