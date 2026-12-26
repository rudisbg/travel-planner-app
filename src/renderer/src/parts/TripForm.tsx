import { useRef, useState } from 'react'
import { today, addDays } from '../../../shared/dates'
import type { Trip, TripFields } from '../../../shared/types'
import { TRIP_CHECKS, pick, tripProblems } from '../../../shared/validate'
import { PRESET_COVERS, coverUrl, useApp } from '../app-context'
import { Dialog, Field, ZoneSelect, toNumber } from './controls'
import { plain } from './ItemForm'

export function TripForm({ trip, onClose }: { trip: Trip | null; onClose: () => void }) {
  const { act, say, go, data } = useApp()
  const [form, setForm] = useState<TripFields>(() => trip ? (pick(trip, TRIP_CHECKS) as unknown as TripFields) : {
    name: '', startDate: '', endDate: '', destinations: '', people: 1, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, notes: ''
  })
  const [people, setPeople] = useState(String(form.people))
  const [error, setError] = useState('')
  const [asking, setAsking] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const set = (changes: Partial<TripFields>): void => { setForm((f) => ({ ...f, ...changes })); setError('') }
  const cover = trip && data.trips.find((t) => t.id === trip.id)?.cover

  const save = async (): Promise<void> => {
    if (!form.name.trim()) return setError('Give the trip a name first.')
    if (!form.startDate || !form.endDate) return setError('Choose the first and last day. You can change them later.')
    const full = { ...form, people: toNumber(people) ?? 1 }
    const wrong = tripProblems(full)
    if (wrong.length) return setError(plain(wrong[0]!) + '.')
    const done = trip ? await act('changeTrip', trip.id, full) : await act('addTrip', full)
    if (!done) return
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
      <button type="button" className="plank-button" onClick={() => void remove()}>Remove the trip</button>
      <button type="button" className="plain-button" onClick={() => setAsking(false)}>Keep it</button>
    </> : <>
      <button className="plank-button">{trip ? 'Save' : 'Start planning'}</button>
      <button type="button" className="plain-button" onClick={onClose}>Cancel</button>
      {trip && <button type="button" className="link-button push" onClick={() => setAsking(true)}>Remove this trip</button>}
      {error && <p className="warn" role="alert" style={{ flexBasis: '100%' }}>{error}</p>}
    </>}>
      <Field label="Name" size="all">{(id) => <input id={id} autoFocus={!trip} value={form.name} placeholder="Norway by train" onChange={(e) => set({ name: e.target.value })} />}</Field>
      <Field label="First day" size="half">{(id) => (
        <input id={id} type="date" value={form.startDate} min={trip ? undefined : addDays(today(), -3650)} onChange={(e) => {
          const day = e.target.value
          set({ startDate: day, ...(day && (!form.endDate || form.endDate < day) ? { endDate: day } : {}) })
        }} />
      )}</Field>
      <Field label="Last day">{(id) => <input id={id} type="date" min={form.startDate || undefined} value={form.endDate} onChange={(e) => set({ endDate: e.target.value })} />}</Field>
      <Field label="People going" hint="Stays are split by this number. Everything else you add is per person.">{(id) => <input id={id} inputMode="numeric" value={people} onChange={(e) => { setPeople(e.target.value); setError('') }} />}</Field>
      <Field label="Time zone there" hint="Keeps times right in Google Calendar.">{(id) => <ZoneSelect id={id} value={form.timeZone} onChange={(timeZone) => set({ timeZone })} />}</Field>
      <Field label="Places" size="all">{(id) => <input id={id} value={form.destinations} placeholder="Bergen, Flåm, Oslo" onChange={(e) => set({ destinations: e.target.value })} />}</Field>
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

/** Turns any photo into a JPEG of at most 1600 pixels, the right way up. */
async function shrink(photo: File): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(photo)
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer())
}
