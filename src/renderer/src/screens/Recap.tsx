import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { inWholes, summarise } from '../../../shared/costs'
import { daysBetween, rangeLabel, shortDay } from '../../../shared/dates'
import { averageRating, linesOf, NO_MEMORIES, photosOf, visited, type Visited } from '../../../shared/memories'
import { money, plainNumber } from '../../../shared/money'
import { cornersOf, type RouteStop } from '../../../shared/spots'
import type { Frame, Photo, Trip } from '../../../shared/types'
import { coverUrl, photoUrl, useApp, useExchange } from '../app-context'
import { MapView } from '../map/MapView'
import { Route } from '../map/marks'
import { useRoute } from '../map/use-route'
import { Bar } from '../parts/Bar'
import { Framed } from '../parts/Framing'
import { Icon, iconOf } from '../parts/Icon'
import { Side, useOnMap } from '../parts/Side'
import { Stars } from '../parts/Stars'

/** "03/10 to 05/10, 2 nights" */
export const whenText = ({ days, nights }: Pick<Visited, 'days' | 'nights'>): string => [
  ...days.map(({ from, to }) => (from === to ? shortDay(from) : `${shortDay(from)} to ${shortDay(to)}`)), nights > 0 && (nights === 1 ? '1 night' : `${nights} nights`)
].filter(Boolean).join(', ')

interface Look { photo: Photo; name: string; frame: Frame | undefined }

/** How wide a photo is for its height, once that is known. One with a chosen part is shown the way it was framed. */
const FRAMED = 4 / 3
/** A photo that is not wider than this stands beside the text in the Map look. */
const TALL = 1.05
/** How many things a list shows before the rest waits behind a button. */
const FEW = 5

/** The page of a trip that is over: where it went, what it was like and what it cost. */
export function Recap({ trip }: { trip: Trip }) {
  const { data, act, go } = useApp()
  const onMap = useOnMap()
  const ex = useExchange()
  const found = useRoute(trip)
  const items = data.items.filter((i) => i.tripId === trip.id)
  const memories = data.memories[trip.id] ?? NO_MEMORIES
  const places = visited(trip, found.list, items, memories)
  const rating = averageRating(places)
  const costs = inWholes(summarise(trip, items, ex, found.extras))
  const days = daysBetween(trip.startDate, trip.endDate) + 1
  const photos: Look[] = places.flatMap((p) => photosOf(p.memory).map((photo) => ({ photo, name: p.name, frame: p.memory.frames[photo] })))
  // The first two of a place stand with its story.
  const rest = places.flatMap((p) => photosOf(p.memory).slice(2))
  const [shapes, setShapes] = useState<Record<Photo, number>>({})
  const shapeOf = (photo: Photo | undefined): number | undefined => (photo === undefined ? undefined : typeof photos.find((p) => p.photo === photo)?.frame === 'object' ? FRAMED : shapes[photo])
  const tall = (photo: Photo | undefined): boolean => (shapeOf(photo) ?? FRAMED) < TALL
  const [look, setLook] = useState<number | null>(null)
  const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    let old = false
    if (memories.folder) void act('countPhotos', trip.id).then((r) => { if (r && !old) setCount(r.value) })
    return () => { old = true }
  }, [act, trip.id, memories.folder])
  const open = (photo: Photo): void => setLook(photos.findIndex((p) => p.photo === photo))
  const picture = (photo: Photo) => {
    const { name, frame } = photos.find((p) => p.photo === photo)!
    return <Picture key={photo} photo={photo} name={name} frame={frame} shape={shapeOf(photo)} onOpen={open} onShape={(shape) => setShapes((all) => (all[photo] === shape ? all : { ...all, [photo]: shape }))} />
  }

  const stops = found.route.map((s): RouteStop => ({ ...s, booked: true }))
  const dots = [...stops, ...found.passing]
  const ground = found.ways.filter((w) => w.meters && found.parts.find((p) => p.key === w.key)?.way !== 'flight')
  const byCar = ground.every((w) => ['car', 'own'].includes(found.parts.find((p) => p.key === w.key)?.way ?? ''))
  const meters = ground.reduce((sum, w) => sum + w.meters!, 0)
  const miles = data.settings.distance === 'miles'
  const far = Math.round(meters / (miles ? 1609.344 : 1000))
  const best = linesOf(memories.best), next = linesOf(memories.next)
  const most = Math.max(...costs.rows.map((r) => r.perPerson), 1)
  const empty = !data.memories[trip.id]
  const perPerson = trip.people > 1 ? 'per person' : 'in all'

  return <>
    <Bar at="trip" title={onMap ? trip.name : 'Past trip'} dates={onMap ? rangeLabel(trip.startDate, trip.endDate) : undefined}
      about={<>{memories.who && <div>With {memories.who}</div>}{rating !== null && <div className="row"><Stars rating={rating} size={24} /><b>{plainNumber(rating, 1)} of 5</b></div>}</>}
      actions={<button className="main-button row" onClick={() => go({ at: 'trip', id: trip.id, tab: 'memories' })}><Icon name="pen" size={20} />Edit memories</button>} />
    {!onMap && <div className="hero">
      <img src={coverUrl(trip.cover)} alt="" />
      <div>
        <h2>{trip.name}</h2>
        <p className="num">{rangeLabel(trip.startDate, trip.endDate)}</p>
        {memories.who && <p>With {memories.who}</p>}
        {rating !== null && <div className="row"><Stars rating={rating} size={34} /><b className="num">{plainNumber(rating, 1)} of 5</b></div>}
      </div>
    </div>}
    <main className="page recap">
      {onMap && photos.length === 0 && <div className="picture cover-picture"><img src={coverUrl(trip.cover)} alt="" /></div>}
      <Side card className="recap-facts num" label="In short">
        <div><b>{days}</b>{days === 1 ? 'day' : 'days'}</div>
        <div><b>{places.length}</b>{places.length === 1 ? 'place' : 'places'}</div>
        {far > 0 && <div><b>{plainNumber(far)}</b>{miles ? 'miles' : 'km'}{byCar ? ' by car' : ' between places'}</div>}
        {costs.perPerson > 0 && <div><b>{money(costs.perPerson, ex.currency)}</b>{perPerson}</div>}
      </Side>
      {empty && <section className="card row"><h2>How was it?</h2><button className="main-button push" onClick={() => go({ at: 'trip', id: trip.id, tab: 'memories' })}>Add stars, photos and a few words</button></section>}

      <div className={'recap-top' + (dots.length && costs.rows.length ? '' : ' one')}>
        {dots.length > 0 && !onMap && (
          <MapView label="Route of the trip" corners={cornersOf(dots)} padding={{ top: 56, bottom: 56, left: 90, right: 90 }} unit={data.settings.distance}>
            <Route route={stops} passing={found.passing} ways={found.ways.map((w) => ({ ...w, gap: false }))} />
          </MapView>
        )}
        {costs.rows.length > 0 && (
          <Side card className="recap-costs num" label="What it cost">
            <div><h2>What it cost</h2><span className="soft">{trip.people > 1 && 'Per person, '}{money(Math.round(costs.perPerson / days), ex.currency)} a day</span></div>
            <dl>{costs.rows.map((r) => <div key={r.category}><dt>{r.category}</dt><dd>{money(r.perPerson, ex.currency)}</dd><i style={{ width: `${(r.perPerson / most) * 100}%` }} /></div>)}</dl>
            <div className="row whole"><b>{trip.people > 1 ? 'Total per person' : 'Total'}</b><b className="push">{money(costs.perPerson, ex.currency)}</b></div>
            {costs.unknown > 0 && <span className="soft">{costs.unknown === 1 ? '1 price' : `${costs.unknown} prices`} left out, no exchange rate yet</span>}
          </Side>
        )}
      </div>

      <div className="stories">
        {places.map((p) => {
          const [first, second] = photosOf(p.memory)
          const flip = places.filter((x) => x.memory.photos.length).indexOf(p) % 2 === 1
          return (
            <section key={p.name} className={'story' + (first ? '' : ' plain') + (flip ? ' flip' : '') + (tall(first) ? ' tall' : '')} aria-label={p.name}>
              {first && picture(first)}
              <div className={'side' + (second && tall(second) && !tall(first) ? ' two-up' : '')}>
                <div className="card">
                  <div className="row"><h2>{p.name}</h2>{p.memory.rating > 0 && <Stars rating={p.memory.rating} />}</div>
                  <div className="soft num when">{whenText(p)}</div>
                  {p.memory.story.trim() && <p className="words">{p.memory.story}</p>}
                  {p.things.length > 0 && <Things things={p.things} name={p.name} />}
                </div>
                {second && picture(second)}
              </div>
            </section>
          )
        })}
      </div>

      {(best.length > 0 || next.length > 0) && (
        <div className="recap-lists">
          {best.length > 0 && <section className="card"><h2>Best moments</h2><ul className="ticks">{best.map((l, i) => <li key={i}>{l}</li>)}</ul></section>}
          {next.length > 0 && <section className="card"><h2>For next time</h2><ul className="ticks">{next.map((l, i) => <li key={i}>{l}</li>)}</ul></section>}
        </div>
      )}

      {(rest.length > 0 || memories.folder) && (
        <section className="card" aria-label="Favourite photos">
          <div className="row"><h2>{rest.length ? 'More favourite photos' : 'Photos'}</h2>
            {memories.folder && <button className="link-button push num" onClick={() => void act('openPhotoFolder', trip.id)}>{count ? `Open the folder with all ${count.toLocaleString('en-GB')}` : 'Open the folder with all photos'}</button>}
          </div>
          {rest.length > 0 && <div className="wall">{rest.map(picture)}</div>}
        </section>
      )}
    </main>
    {look !== null && photos[look] && <Lightbox photos={photos} at={look} onMove={setLook} onClose={() => setLook(null)} />}
  </>
}

const Picture = ({ photo, name, frame, shape, onOpen, onShape }: { photo: Photo; name: string; frame: Frame | undefined; shape: number | undefined; onOpen: (photo: Photo) => void; onShape: (shape: number) => void }) => (
  <button type="button" className="picture" style={{ '--shape': shape ?? FRAMED } as CSSProperties} aria-label={`Enlarge the photo of ${name}`} onClick={() => onOpen(photo)}><Framed photo={photo} frame={frame} onSize={(width, height) => onShape(width / height)} /></button>
)

/** What happened in a place, the first few by day. The rest opens with a click. */
function Things({ things, name }: { things: Visited['things']; name: string }) {
  const [all, setAll] = useState(false)
  const more = things.length - FEW
  return <>
    <ul>{(all ? things : things.slice(0, FEW)).map((t, i) => <li key={i}><Icon name={iconOf(t.kind)} size={20} />{t.text}</li>)}</ul>
    {more > 0 && <button type="button" className="link-button more" aria-expanded={all} aria-label={all ? `Show fewer of ${name}` : `and ${more} more of ${name}`} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `and ${more} more`}<Icon name="chevron" size={18} /></button>}
  </>
}

/** One photo as large as the window, with the others a click or an arrow key away. */
function Lightbox({ photos, at, onMove, onClose }: { photos: Look[]; at: number; onMove: (at: number) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => box.current!.showModal(), [])
  const { photo, name } = photos[at]!
  const move = (by: number): void => onMove((at + by + photos.length) % photos.length)
  return (
    <dialog className="lightbox" ref={box} aria-label={`Photo of ${name}`} onCancel={(e) => { e.preventDefault(); onClose() }}
      onKeyDown={(e) => { if (e.key === 'ArrowRight') move(1); else if (e.key === 'ArrowLeft') move(-1) }} onClick={(e) => { if (e.target === box.current) onClose() }}>
      <img src={photoUrl(photo)} alt={name} />
      <div className="row num"><b>{name}</b><span>{at + 1} of {photos.length}</span>
        {photos.length > 1 && <><button className="plain-button push" onClick={() => move(-1)}>Previous</button><button className="plain-button" onClick={() => move(1)}>Next</button></>}
        <button className={'main-button' + (photos.length > 1 ? '' : ' push')} onClick={onClose}>Close</button>
      </div>
    </dialog>
  )
}
