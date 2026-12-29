import { useEffect, useRef, useState } from 'react'
import { today, addDays } from '../../../shared/dates'
import { toNumber } from '../../../shared/money'
import { sameName } from '../../../shared/spots'
import type { FoundPlace, Trip, TripFields, ZoneGuess } from '../../../shared/types'
import { TRIP_CHECKS, pick, tripProblems } from '../../../shared/validate'
import { PRESET_COVERS, coverUrl, useApp } from '../app-context'
import { DateField, Dialog, Field, ZoneSelect } from './controls'
import { plain } from './ItemForm'
import { PlaceField } from './PlaceField'
import { shrink } from './shrink'

export function TripForm({ trip, onClose }: { trip: Trip | null; onClose: () => void }) {
  const { act, say, go, data } = useApp()
  const [form, setForm] = useState<TripFields>(() => trip ? (pick(trip, TRIP_CHECKS) as unknown as TripFields) : {
    name: '', startDate: '', endDate: '', destinations: '', people: 1, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, notes: ''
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
  const file = useRef<HTMLInputElement>(null)
  const set = (changes: Partial<TripFields>): void => { setForm((f) => ({ ...f, ...changes })); setError('') }
  const cover = trip && data.trips.find((t) => t.id === trip.id)?.cover

  const save = async (): Promise<void> => {
    if (!form.name.trim()) return setError('Give the trip a name first.')
    if (!form.startDate || !form.endDate) return setError('Choose the first and last day. You can change them later.')
    const full = { ...form, timeZone: zone, people: toNumber(people) ?? 1 }
    const wrong = tripProblems(full)
    if (wrong.length) return setError(plain(wrong[0]!) + '.')
    const done = trip ? await act('changeTrip', trip.id, full) : await act('addTrip', full)
    if (!done) return
    const id = typeof done.value === 'string' ? done.value : trip!.id
    const names = full.destinations.split(',')
    for (const { name, lat, lon } of at) if (names.some((n) => sameName(n, name))) await act('setPlace', id, name, { lat, lon })
    onClose()
    if (typeof done.value === 'string') go({ at: 'trip', id: done.value, tab: 'overview' })
  }

  const remove = async (): Promise<void> => {
    if (!trip || !(await act('removeTrip', trip.id))) return
    onClose()
    go({ at: 'trips' })
    say({ text: `${trip.name} removed.`, undo: () => void act('restore', 'trip', trip.id) })
  }

  const useOwnPhoto = async (picked: File | undefined): Promise<void> => {
    if (!picked || !trip) return
    try {
      await act('setCoverPhoto', trip.id, await shrink(picked))
    } catch {
      setError('That photo could not be read. Try a JPG or PNG.')
    }
  }

  return (
    <Dialog title={trip ? 'Trip settings' : 'Start a new trip'} onClose={onClose} onSubmit={() => void save()} footer={asking && trip ? <>
      <p style={{ flex: '1 1 260px', fontWeight: 700 }}>Remove {trip.name} and everything in it?</p>
      <button type="button" className="main-button" onClick={() => void remove()}>Remove the trip</button>
      <button type="button" className="plain-button" onClick={() => setAsking(false)}>Keep it</button>
    </> : <>
      <button className="main-button">{trip ? 'Save' : 'Start planning'}</button>
      <button type="button" className="plain-button" onClick={onClose}>Cancel</button>
      {trip && <button type="button" className="link-button push" onClick={() => setAsking(true)}>Remove this trip</button>}
      {error && <p className="warn" role="alert" style={{ flexBasis: '100%' }}>{error}</p>}
    </>}>
      <Field label="Name" size="all">{(id) => <input id={id} autoFocus={!trip} value={form.name} placeholder="Norway by train" onChange={(e) => set({ name: e.target.value })} />}</Field>
      <Field label="First day" size="half">{(id) => (
        <DateField id={id} value={form.startDate} min={trip ? undefined : addDays(today(), -3650)}
          onChange={(day) => set({ startDate: day ?? '', ...(day && (!form.endDate || form.endDate < day) ? { endDate: day } : {}) })} />
      )}</Field>
      <Field label="Last day">{(id) => <DateField id={id} min={form.startDate || undefined} value={form.endDate} onChange={(day) => set({ endDate: day ?? '' })} />}</Field>
      <Field label="People going">{(id) => <input id={id} inputMode="numeric" value={people} onChange={(e) => { setPeople(e.target.value); setError('') }} />}</Field>
      <div className="field">
        <label htmlFor="trip-zone">Time zone there</label>
        <ZoneSelect id="trip-zone" value={zone} onChange={(timeZone) => { setOwn(true); set({ timeZone }) }} />
        <p className="hint" role="status">
          {!guess ? null
            : guess.zone === zone ? `${own ? 'Fits' : 'Picked from'} ${guess.from}.${guess.several ? ' That country has several time zones, so add a city under Places to be sure.' : ''}`
              : <button type="button" className="link-button" onClick={() => { setOwn(false); set({ timeZone: guess.zone }) }}>Use {guess.zone.replaceAll('_', ' ')}, for {guess.from}</button>}
        </p>
      </div>
      <Field label="Places" size="all">{(id) => (
        <PlaceField id={id} several value={form.destinations} near={data.places.find((p) => p.tripId === trip?.id) ?? null} placeholder="Bergen, Flåm, Oslo"
          onChange={(destinations) => set({ destinations })} onPick={(destinations, found) => { set({ destinations }); setAt((known) => [...known, found]) }} />
      )}</Field>
      <Field label="Notes" size="all">{(id) => <textarea id={id} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />}</Field>
      {trip && <div className="field all">
        <span className="label">Photo</span>
        <div className="photos">
          {cover?.startsWith('file:') && <button type="button" aria-pressed="true" aria-label="Your own photo"><img src={coverUrl(cover)} alt="" /></button>}
          {PRESET_COVERS.map(([name, label]) => (
            <button key={name} type="button" aria-label={label} aria-pressed={cover === 'preset:' + name} onClick={() => void act('setPresetCover', trip.id, name)}><img src={coverUrl('preset:' + name)} alt="" /></button>
          ))}
        </div>
        <button type="button" className="link-button" style={{ marginTop: 8 }} onClick={() => file.current?.click()}>Use your own photo</button>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void useOwnPhoto(e.target.files?.[0]); e.target.value = '' }} />
      </div>}
    </Dialog>
  )
}
