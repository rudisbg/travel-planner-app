import { useEffect, useRef, useState } from 'react'
import { blankMemory, NO_MEMORIES, visited, type Visited } from '../../../shared/memories'
import { sameName } from '../../../shared/spots'
import type { PlaceMemory, Trip } from '../../../shared/types'
import { photoUrl, useApp } from '../app-context'
import { aroundTrip } from '../map/use-route'
import { NotesField, TextField } from '../parts/fields'
import { Icon } from '../parts/Icon'
import { shrink } from '../parts/shrink'
import { Rate } from '../parts/Stars'
import { useDraft } from '../parts/use-draft'
import { whenText } from './Recap'

/** Where a trip that is over gets its stars, words and photos for the recap. */
export function Memories({ trip }: { trip: Trip }) {
  const { data, act } = useApp()
  const { value, change } = useDraft(data.memories[trip.id] ?? NO_MEMORIES, (m) => act('saveMemories', trip.id, m))
  const places = visited(trip, aroundTrip(data, trip).list, data.items.filter((i) => i.tripId === trip.id), value)
  const setPlace = (name: string, fn: (p: PlaceMemory) => Partial<PlaceMemory>): void => change((m) => {
    const now = m.places.find((p) => sameName(p.name, name)) ?? blankMemory(name)
    return { ...m, places: [...m.places.filter((p) => p !== now), { ...now, ...fn(now) }] }
  })
  const { folder } = value
  const [count, setCount] = useState<number | null>(null)
  const saved = data.memories[trip.id]?.folder ?? null
  useEffect(() => {
    let old = false
    setCount(null)
    if (saved) void act('countPhotos', trip.id).then((r) => { if (r && !old) setCount(r.value) })
    return () => { old = true }
  }, [act, trip.id, saved])
  const choose = async (): Promise<void> => {
    const done = await act('choosePhotoFolder', trip.id)
    if (done?.value) change((m) => ({ ...m, folder: done.value }))
  }

  return (
    <div className="memories">
      {places.map((p) => <PlaceCard key={p.name} place={p} set={(fn) => setPlace(p.name, fn)} />)}
      <section className="card" aria-label="Looking back">
        <h2>Looking back</h2>
        <NotesField label="Best moments, one on each line" rows={3} value={value.best} onSave={(best) => change((m) => ({ ...m, best }))} />
        <NotesField label="For next time, one on each line" rows={3} value={value.next} onSave={(next) => change((m) => ({ ...m, next }))} />
      </section>
      <section className="card" aria-label="People and photos">
        <h2>People and photos</h2>
        <TextField label="Who came along" value={value.who} placeholder="Anna, Marco and Julia" onSave={(who) => change((m) => ({ ...m, who }))} />
        <div>
          <span className="label">Folder with all photos</span>
          <div className="row">
            {folder && <span className="folder">{folder}{count !== null && `, ${count === 1 ? '1 photo' : `${count} photos`}`}</span>}
            <button className={folder ? 'link-button push' : 'plain-button'} onClick={() => void choose()}>{folder ? 'Change' : 'Choose the folder'}</button>
            {folder && <button className="plain-button" onClick={() => void act('openPhotoFolder', trip.id)}>Open folder</button>}
          </div>
        </div>
      </section>
    </div>
  )
}

function PlaceCard({ place, set }: { place: Visited; set: (fn: (p: PlaceMemory) => Partial<PlaceMemory>) => void }) {
  const { act, say } = useApp()
  const { name, memory } = place
  const files = useRef<HTMLInputElement>(null)
  const [adding, setAdding] = useState(false)
  const main = memory.main ?? memory.photos[0]
  const add = async (picked: File[]): Promise<void> => {
    setAdding(true)
    const unread: string[] = []
    for (const file of picked) {
      const jpeg = await shrink(file, 2000).catch(() => null)
      if (!jpeg) { unread.push(file.name); continue }
      const done = await act('addPhoto', jpeg)
      if (done) set((p) => ({ photos: [...p.photos, done.value] }))
    }
    setAdding(false)
    if (unread.length) say({ text: `${unread.length === 1 ? unread[0] : `${unread.length} photos`} could not be opened. JPG and PNG photos work, and HEIC photos from an iPhone have to be saved as JPG first.`, bad: true })
  }
  const remove = (photo: string): void => {
    const { photos, main: was } = memory
    set((p) => ({ photos: p.photos.filter((x) => x !== photo), main: p.main === photo ? null : p.main }))
    say({ text: 'Photo removed from the trip.', undo: () => set(() => ({ photos, main: was })) })
  }
  return (
    <section className="card" aria-label={name}>
      <div className="row memory-head">
        <div><h2>{name}</h2><div className="soft num">{whenText(place)}</div></div>
        <Rate label={`Stars for ${name}`} rating={memory.rating} onRate={(rating) => set(() => ({ rating }))} />
      </div>
      <NotesField label="What it was like" rows={3} value={memory.story} onSave={(story) => set(() => ({ story }))} />
      <div>
        <span className="label">Favourite photos</span>
        <div className="thumbs">
          {memory.photos.map((photo, i) => (
            <div key={photo} className={'thumb' + (photo === main ? ' on' : '')}>
              <button type="button" aria-label={`Photo ${i + 1} of ${name}, ${photo === main ? 'main photo' : 'make it the main photo'}`} aria-pressed={photo === main} onClick={() => set(() => ({ main: photo }))}>
                <img src={photoUrl(photo)} alt="" />{photo === main && <span>Main photo</span>}
              </button>
              <button type="button" className="off" aria-label={`Remove photo ${i + 1} of ${name}`} onClick={() => remove(photo)}><Icon name="cross" size={16} /></button>
            </div>
          ))}
          <button type="button" className="thumb add" disabled={adding} onClick={() => files.current!.click()}>{adding ? 'Adding' : 'Add photos'}</button>
          <input ref={files} type="file" accept="image/*" multiple hidden aria-label={`Photos of ${name}`} onChange={(e) => {
            const picked = [...(e.target.files ?? [])]
            e.target.value = ''
            if (picked.length) void add(picked)
          }} />
        </div>
      </div>
    </section>
  )
}
