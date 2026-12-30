import { useEffect, useRef, useState } from 'react'
import { blankMemory, NO_MEMORIES, photosOf, visited, type Visited } from '../../../shared/memories'
import { sameName } from '../../../shared/spots'
import type { Photo, PlaceMemory, Trip } from '../../../shared/types'
import { useApp } from '../app-context'
import { aroundTrip } from '../map/use-route'
import { NotesField, TextField } from '../parts/fields'
import { Framed, Framing } from '../parts/Framing'
import { Icon } from '../parts/Icon'
import { PHOTOS, shrink } from '../parts/shrink'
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
  const [adding, setAdding] = useState('')
  const [framing, setFraming] = useState<Photo | null>(null)
  // The first one is the main photo, and the recap shows them in this order.
  const photos = photosOf(memory)
  const inOrder = (photos: Photo[]): Partial<PlaceMemory> => ({ photos, main: photos[0] ?? null })
  const [held, setHeld] = useState<Photo | null>(null)
  const [lands, setLands] = useState<number | null>(null)
  const move = (photo: Photo, to: number): void => {
    const from = photos.indexOf(photo), rest = photos.filter((p) => p !== photo)
    rest.splice(to > from ? to - 1 : to, 0, photo)
    if (rest.some((p, i) => p !== photos[i])) set(() => inOrder(rest))
  }
  const add = async (picked: File[]): Promise<void> => {
    const unread: string[] = []
    for (const [i, file] of picked.entries()) {
      setAdding(picked.length === 1 ? 'Adding' : `Adding ${i + 1} of ${picked.length}`)
      const jpeg = await shrink(file, 2000).catch(() => null)
      if (!jpeg) { unread.push(file.name); continue }
      const done = await act('addPhoto', jpeg)
      if (done) set((p) => inOrder([...photosOf(p), done.value]))
    }
    setAdding('')
    if (unread.length) say({ text: `${unread.length === 1 ? unread[0] : `${unread.length} photos`} could not be opened as ${unread.length === 1 ? 'a photo' : 'photos'}.`, bad: true })
  }
  const remove = (photo: string): void => {
    const { frames } = memory
    set((p) => ({ ...inOrder(photosOf(p).filter((x) => x !== photo)), frames: Object.fromEntries(Object.entries(p.frames).filter(([x]) => x !== photo)) }))
    say({ text: 'Photo removed from the trip.', undo: () => set(() => ({ ...inOrder(photos), frames })) })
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
          {photos.map((photo, i) => (
            <div key={photo} className={'thumb' + (i ? '' : ' on')} draggable data-held={held === photo || undefined}
              data-lands={held === null || lands === null ? undefined : lands === i ? 'before' : lands === photos.length && i === photos.length - 1 ? 'after' : undefined}
              onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', name); setHeld(photo) }} onDragEnd={() => { setHeld(null); setLands(null) }}
              onDragOver={(e) => {
                if (held === null) return
                e.preventDefault()
                const { left, width } = e.currentTarget.getBoundingClientRect()
                setLands(e.clientX > left + width / 2 ? i + 1 : i)
              }}
              onDrop={(e) => { e.preventDefault(); if (held !== null && lands !== null) move(held, lands); setHeld(null); setLands(null) }}
              onKeyDown={(e) => {
                const by = { ArrowLeft: -1, ArrowRight: 2 }[e.key]
                if (!e.altKey || !by) return
                e.preventDefault()
                if (i + by >= 0 && i + by <= photos.length) move(photo, i + by)
              }}>
              <button type="button" aria-label={`Photo ${i + 1} of ${name}, ${i ? 'make it the main photo' : 'main photo'}`} aria-pressed={!i} aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight" onClick={() => move(photo, 0)}>
                <Framed photo={photo} frame={memory.frames[photo]} />{!i && <span>Main photo</span>}
              </button>
              <button type="button" className="frame" aria-label={`Adjust framing of photo ${i + 1} of ${name}`} title="Adjust framing" onClick={() => setFraming(photo)}><Icon name="frame" size={16} /></button>
              <button type="button" className="off" aria-label={`Remove photo ${i + 1} of ${name}`} onClick={() => remove(photo)}><Icon name="cross" size={16} /></button>
            </div>
          ))}
          <button type="button" className="thumb add" disabled={adding !== ''} onClick={() => files.current!.click()}>{adding || 'Add photos'}</button>
          <input ref={files} type="file" accept={PHOTOS} multiple hidden aria-label={`Photos of ${name}`} onChange={(e) => {
            const picked = [...(e.target.files ?? [])]
            e.target.value = ''
            if (picked.length) void add(picked)
          }} />
        </div>
      </div>
      {framing !== null && <Framing photo={framing} frame={memory.frames[framing]} onClose={() => setFraming(null)}
        onSave={(frame) => set((p) => ({ frames: { ...Object.fromEntries(Object.entries(p.frames).filter(([x]) => x !== framing)), ...(frame && { [framing]: frame }) } }))} />}
    </section>
  )
}
