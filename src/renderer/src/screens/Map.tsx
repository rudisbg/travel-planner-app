import { useEffect, useMemo, useRef, useState } from 'react'
import { SPOT_COLORS } from '../../../shared/kml'
import { dateNumber, rangeLabel, shortDay, weekday } from '../../../shared/dates'
import { cornersOf, distance, googleMapsLink, height, kindsOf, metersBetween, nearest, sameName, SPOT_TYPES, SPOT_TYPE_NAMES, type DistanceUnit, type Point, type RouteStop, type SpotFields, type SpotType } from '../../../shared/spots'
import type { FoundPlace, Item, Kind, Spot, Trail, Trip } from '../../../shared/types'
import { pick, SPOT_CHECKS, spotProblems } from '../../../shared/validate'
import { useApp } from '../app-context'
import { readTrail } from '../map/gpx'
import { MapView, useMap } from '../map/MapView'
import { Pin, Route, Trails, TypeDot } from '../map/marks'
import { useRoute } from '../map/use-route'
import { Choices, Dialog, Field } from '../parts/controls'

/** What the next click on the map, or the next place found by name, is for. */
type Placing = { for: 'new' } | { for: 'spot'; spot: Spot } | { for: 'stop'; name: string }
interface Draft { spot: Spot | null; fields: SpotFields; trail: Trail | null }

const kindsLine = (s: Spot): string => `${SPOT_TYPES[s.type].label}, ${s.kind.toLowerCase()}`
const trailLine = (t: Trail, unit: DistanceUnit): string => distance(t.meters, unit) + (t.climb === null ? '' : `, ${height(t.climb, unit)} up`)
const blank = (at: Point, name = ''): SpotFields => ({ name, type: 'nature', kind: kindsOf('nature')[0]!, note: '', link: '', lat: at.lat, lon: at.lon })

export function TripMap({ trip }: { trip: Trip }) {
  const { data, act, say, go, editItem } = useApp()
  const { route, ways, list, missing } = useRoute(trip)
  const unit = data.settings.distance
  const spots = data.spots.filter((s) => s.tripId === trip.id)
  const [type, setType] = useState<SpotType | 'all'>('all')
  const [sort, setSort] = useState<'type' | 'stop'>('type')
  const [picked, setPicked] = useState<{ spot: string } | { stop: string } | null>(null)
  const [placing, setPlacing] = useState<Placing | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [sending, setSending] = useState<string | null>(null)

  const shown = spots.filter((s) => type === 'all' || s.type === type)
  const byName = (a: Spot, b: Spot): number => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)
  const groups: [title: string, spots: Spot[]][] = (sort === 'type' || !route.length
    ? SPOT_TYPE_NAMES.map((t): [string, Spot[]] => [SPOT_TYPES[t].label, shown.filter((s) => s.type === t).sort(byName)])
    : [...new Set(route.map((s) => s.name))].map((name): [string, Spot[]] => [`Near ${name}`, shown.filter((s) => nearest(route, s)?.name === name).sort(byName)])
  ).filter(([, l]) => l.length)
  const spot = picked && 'spot' in picked ? shown.find((s) => s.id === picked.spot) : undefined
  const stop = picked && 'stop' in picked ? route.find((s) => s.name === picked.stop) : undefined
  const all = [...route, ...spots]
  const corners = cornersOf(all)
  const toItem = (id: string): void => go({ at: 'trip', id: trip.id, tab: 'calendar', itemId: id })

  useEffect(() => {
    if (!placing) return
    const stopPlacing = (e: KeyboardEvent): void => { if (e.key === 'Escape') setPlacing(null) }
    window.addEventListener('keydown', stopPlacing)
    return () => window.removeEventListener('keydown', stopPlacing)
  }, [placing])

  const moveSpot = async ({ id, name, lat, lon }: Spot, at: Point): Promise<void> => {
    if (await act('changeSpot', id, { lat: at.lat, lon: at.lon })) say({ text: `${name} moved.`, undo: () => void act('changeSpot', id, { lat, lon }) })
  }
  const moveStop = async (name: string, at: Point): Promise<void> => {
    const before = route.find((s) => sameName(s.name, name))
    if (await act('setPlace', trip.id, name, { lat: at.lat, lon: at.lon })) say({ text: before ? `${name} moved.` : `${name} is on the map.`, undo: before && (() => void act('setPlace', trip.id, name, { lat: before.lat, lon: before.lon })) })
  }
  const place = async (at: Point, found?: FoundPlace): Promise<void> => {
    if (!placing) return
    setPlacing(null)
    if (placing.for === 'new') {
      const kind = found?.type ? { type: found.type, kind: found.kind ?? kindsOf(found.type)[0]! } : {}
      setDraft({ spot: null, fields: { ...blank(at, found?.name), ...kind }, trail: null })
    } else if (placing.for === 'spot') {
      await moveSpot(placing.spot, at)
      setPicked({ spot: placing.spot.id })
    } else await moveStop(placing.name, at)
  }
  const remove = async (s: Spot): Promise<void> => {
    if (await act('removeSpot', s.id)) say({ text: `${s.name} removed.`, undo: () => void act('restore', 'spot', s.id) })
  }
  const putOnDay = (s: Spot): void => {
    const kind: Kind = s.kind === 'Hike' ? 'hike' : s.type === 'food' || s.type === 'drinks' ? 'food' : 'activity'
    editItem(trip, null, { kind, title: s.name, place: nearest(route, s)?.name ?? '', link: s.link, info: s.note }, (itemId) => void act('linkSpot', s.id, itemId))
  }

  return <>
    {placing ? <Finder key={JSON.stringify(placing)} placing={placing} near={route[0] ?? null} onCancel={() => setPlacing(null)} onFound={(f) => void place(f, f)}
      onTrail={(name, trail, start) => { setPlacing(null); setDraft({ spot: null, fields: { ...blank(start, name), kind: 'Hike' }, trail }) }} /> : (
      <section className="card spots" aria-label="Saved places">
        <header>
          <h2>{spots.length === 1 ? '1 saved place' : spots.length ? `${spots.length} saved places` : 'Saved places'}</h2>
          {spots.length > 0 && route.length > 0 && <Choices label="Sort by" options={[['type', 'By type'], ['stop', 'By stop']]} value={sort} onPick={setSort} />}
        </header>
        <div className="scroll">
          {!spots.length && <p className="none">Nothing saved yet.</p>}
          {groups.map(([title, places]) => (
            <section key={title}>
              <h3>{title} <span>{places.length}</span></h3>
              {places.map((s) => (
                <button key={s.id} className="spot" aria-pressed={s === spot} onClick={() => setPicked({ spot: s.id })}>
                  <TypeDot type={s.type} />
                  <span><b>{s.name}</b><small>{sort === 'type' ? s.kind : kindsLine(s)}</small></span>
                </button>
              ))}
            </section>
          ))}
          {missing.length > 0 && <section>
            <h3>Not on the map yet</h3>
            {missing.map((name) => <div className="lost" key={name}><b>{name}</b><button className="link-button" onClick={() => setPlacing({ for: 'stop', name })}>Show where it is</button></div>)}
          </section>}
        </div>
        <footer>
          <button className="main-button" onClick={() => { setPlacing({ for: 'new' }); setPicked(null) }}>Add a place</button>
          {all.length > 0 && <button className="plain-button" onClick={() => void act('exportMap', trip.id).then((r) => r?.value && setSending(r.value))}>Send to Google Maps</button>}
        </footer>
      </section>
    )}

    <MapView label={`Map of ${trip.name}`} className={placing ? 'placing' : ''} corners={corners} padding={{ top: 90, bottom: 60, left: 60, right: 80 }} remember={trip.id} unit={unit}
      onClick={(at) => (placing ? void place(at) : setPicked(null))}
      over={<>
        {spots.length > 0 && !placing && (
          <div className="map-types" role="group" aria-label="Show">
            {(['all', ...SPOT_TYPE_NAMES] as const).filter((t) => t === 'all' || spots.some((s) => s.type === t)).map((t) => (
              <button key={t} className={t === type ? 'main-button' : 'plain-button'} aria-pressed={t === type} onClick={() => setType(t)}>
                {t !== 'all' && <i style={{ background: SPOT_COLORS[t] }} />}{t === 'all' ? 'All' : SPOT_TYPES[t].label}
              </button>
            ))}
          </div>
        )}
        {spot && !placing && <SpotCard spot={spot} near={nearest(route, spot)} unit={unit} item={data.items.find((i) => i.id === spot.itemId)} onClose={() => setPicked(null)} onItem={toItem}
          onEdit={() => setDraft({ spot, fields: pick(spot, SPOT_CHECKS) as unknown as SpotFields, trail: spot.trail })} onMove={() => setPlacing({ for: 'spot', spot })} onDay={() => putOnDay(spot)} onRemove={() => void remove(spot)} />}
        {stop && !placing && (
          <section className="card spot-card" aria-label={stop.name}>
            <button className="icon-button close" aria-label="Close" onClick={() => setPicked(null)}>✕</button>
            <h2>{stop.name}</h2>
            {list.filter((s) => s.name === stop.name).map((s) => <p key={s.from}>{s.from === s.to ? shortDay(s.from) : rangeLabel(s.from, s.to)}</p>)}
            <div className="row">
              <button className="link-button" onClick={() => setPlacing({ for: 'stop', name: stop.name })}>Move it</button>
              <button className="link-button" onClick={() => void act('openLink', googleMapsLink(stop))}>Open in Google Maps</button>
            </div>
          </section>
        )}
      </>}>
      <Trails spots={shown} />
      <Route route={route} ways={ways} onPick={(name) => setPicked({ stop: name })} onDrop={(name, at) => void moveStop(name, at)} />
      {shown.map((s) => <Pin key={s.id} spot={s} picked={s === spot} onPick={() => setPicked({ spot: s.id })} onDrop={(at) => void moveSpot(s, at)} />)}
      <Follow at={spot ?? null} />
    </MapView>

    {draft && <SpotForm trip={trip} draft={draft} onClose={() => setDraft(null)} onSaved={(id) => { setDraft(null); setType('all'); setPicked({ spot: id }) }} />}
    {sending && <SendSteps file={sending} onClose={() => setSending(null)} />}
  </>
}

/** Brings the picked place into view, clear of its own card and the buttons. */
function Follow({ at }: { at: Spot | null }) {
  const map = useMap()
  const id = at?.id
  useEffect(() => {
    if (!at) return
    const { x, y } = map.project([at.lon, at.lat])
    const { clientWidth: w, clientHeight: h } = map.getContainer()
    const covered = x < 380 && y > h - 300
    if (x > 40 && x < w - 70 && y > 110 && y < h - 40 && !covered) return
    map.easeTo({ center: [at.lon, at.lat], zoom: Math.max(map.getZoom(), 9), offset: [Math.min(120, w * 0.1), -40], duration: 500 })
    // Only a new choice moves the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, id])
  return null
}

function SpotCard({ spot, near, unit, item, onClose, onItem, onEdit, onMove, onDay, onRemove }: {
  spot: Spot; near: RouteStop | undefined; unit: DistanceUnit; item: Item | undefined
  onClose: () => void; onItem: (id: string) => void; onEdit: () => void; onMove: () => void; onDay: () => void; onRemove: () => void
}) {
  const { act } = useApp()
  return (
    <section className="card spot-card" aria-label={spot.name}>
      <button className="icon-button close" aria-label="Close" onClick={onClose}>✕</button>
      <h2>{spot.name}</h2>
      <div className="soft">{kindsLine(spot)}{near && `, ${distance(metersBetween(near, spot), unit)} from ${near.name}`}</div>
      {spot.note && <p className="note">{spot.note}</p>}
      {spot.trail && <p><b>Trail:</b> {trailLine(spot.trail, unit)}</p>}
      <p>{item ? <button className="link-button" onClick={() => onItem(item.id)}>{item.startDate ? `In the calendar, ${weekday(item.startDate)} ${dateNumber(item.startDate)}` : 'In the calendar, without a day'}</button>
        : <button className="link-button" onClick={onDay}>Put it on a day</button>}</p>
      <div className="row">
        <button className="link-button" onClick={onEdit}>Edit</button>
        <button className="link-button" onClick={onMove}>Move it</button>
        {spot.link && <button className="link-button" onClick={() => void act('openLink', spot.link)}>Open its page</button>}
        <button className="link-button" onClick={() => void act('openLink', googleMapsLink(spot))}>Open in Google Maps</button>
        <button className="link-button" onClick={onRemove}>Remove</button>
      </div>
    </section>
  )
}

function Finder({ placing, near, onCancel, onFound, onTrail }: {
  placing: Placing; near: Point | null; onCancel: () => void; onFound: (f: FoundPlace) => void; onTrail: (name: string, trail: Trail, start: Point) => void
}) {
  const [words, setWords] = useState(placing.for === 'stop' ? placing.name : '')
  const [found, setFound] = useState<FoundPlace[] | null>(null)
  const [error, setError] = useState('')
  const lat = near?.lat, lon = near?.lon
  useEffect(() => {
    setError('')
    if (words.trim().length < 3) { setFound(null); return }
    let old = false
    // Waits until the person stops typing, so the free search service isn't asked for every letter.
    const timer = setTimeout(() => void window.planner.call('searchPlaces', words, lat === undefined || lon === undefined ? null : { lat, lon }).then((r) => {
      if (old) return
      setFound(r.ok ? r.value : null)
      if (!r.ok) setError(r.error)
    }), 400)
    return () => { old = true; clearTimeout(timer) }
  }, [words, lat, lon])
  const title = placing.for === 'new' ? 'Add a place' : placing.for === 'spot' ? `Move ${placing.spot.name}` : `Where is ${placing.name}?`
  return (
    <section className="card spots" aria-label={title}>
      <header>
        <h2>{title}</h2>
        <p>Click the map where it is, or find it by name.</p>
        <input className="find" autoFocus aria-label="Find it by name" placeholder="Name, town" value={words} onChange={(e) => setWords(e.target.value)} />
      </header>
      <div className="scroll" aria-live="polite">
        {error && <p className="none warn">{error}</p>}
        {found?.length === 0 && <p className="none">Nothing found with that name. Try adding the town, or click the map.</p>}
        {found?.map((f, i) => (
          <button key={i} className="spot" onClick={() => onFound(f)}><span><b>{f.name}</b><small>{[f.kind, f.detail].filter(Boolean).join(', ')}</small></span></button>
        ))}
      </div>
      <footer>
        {placing.for === 'new' && <TrailButton className="plain-button" label="Open a trail file" onTrail={onTrail} onError={setError} />}
        <button className="plain-button" onClick={onCancel}>Cancel</button>
      </footer>
    </section>
  )
}

function TrailButton({ label, className, onTrail, onError }: { label: string; className: string; onTrail: (name: string, trail: Trail, start: Point) => void; onError: (text: string) => void }) {
  const file = useRef<HTMLInputElement>(null)
  const open = async (picked: File): Promise<void> => {
    const read = readTrail(await picked.text())
    if (read) onTrail(read.name || picked.name.replace(/\.gpx$/i, ''), read.trail, read.start)
    else onError('There is no route in that file. Trail files from hiking sites and watches end in .gpx.')
  }
  return <>
    <button type="button" className={className} onClick={() => file.current!.click()}>{label}</button>
    <input ref={file} type="file" accept=".gpx" hidden aria-label="Trail file" onChange={(e) => {
      const picked = e.target.files?.[0]
      if (picked) void open(picked)
      e.target.value = ''
    }} />
  </>
}

function SpotForm({ trip, draft, onClose, onSaved }: { trip: Trip; draft: Draft; onClose: () => void; onSaved: (id: string) => void }) {
  const { act, data } = useApp()
  const { spot } = draft
  const [form, setForm] = useState(draft.fields)
  const [trail, setTrail] = useState(draft.trail)
  const [error, setError] = useState('')
  const set = (changes: Partial<SpotFields>): void => { setForm((f) => ({ ...f, ...changes })); setError('') }
  const kinds = useMemo(() => [...new Set([...kindsOf(form.type), form.kind])], [form.type, form.kind])
  const save = async (): Promise<void> => {
    const full = { ...form, name: form.name.trim() }
    if (!full.name) return setError('Give it a name first.')
    const wrong = spotProblems(full)
    if (wrong.length) return setError(wrong[0]!.replace(/^"(\w+)"/, 'The $1') + '.')
    if (!spot) {
      const done = await act('addSpot', trip.id, full, trail)
      if (done) onSaved(done.value)
      return
    }
    if (!(await act('changeSpot', spot.id, full))) return
    if (trail !== spot.trail && !(await act('setTrail', spot.id, trail))) return
    onSaved(spot.id)
  }
  return (
    <Dialog title={spot ? `Edit ${spot.name}` : 'Add a place'} onClose={onClose} onSubmit={() => void save()} footer={<>
      <button className="main-button">{spot ? 'Save' : 'Add to the map'}</button>
      <button type="button" className="plain-button" onClick={onClose}>Cancel</button>
      {error && <p className="warn" role="alert" style={{ flexBasis: '100%' }}>{error}</p>}
    </>}>
      <Field label="Name" size="all">{(id) => <input id={id} autoFocus value={form.name} placeholder="Waterfall by the road" onChange={(e) => set({ name: e.target.value })} />}</Field>
      <Field label="Type">{(id) => (
        <select id={id} value={form.type} onChange={(e) => { const type = e.target.value as SpotType; set({ type, kind: kindsOf(type)[0]! }) }}>
          {SPOT_TYPE_NAMES.map((t) => <option key={t} value={t}>{SPOT_TYPES[t].label}</option>)}
        </select>
      )}</Field>
      <Field label="Kind">{(id) => <select id={id} value={form.kind} onChange={(e) => set({ kind: e.target.value })}>{kinds.map((k) => <option key={k}>{k}</option>)}</select>}</Field>
      {(form.kind === 'Hike' || trail) && (
        <div className="field all">
          <span className="label">Trail</span>
          <div className="row">
            {trail && <span>{trailLine(trail, data.settings.distance)}</span>}
            <TrailButton className="link-button" label={trail ? 'Open another file' : 'Open a trail file'} onError={setError} onTrail={(name, next) => { setTrail(next); set(form.name ? {} : { name }) }} />
            {trail && <button type="button" className="link-button" onClick={() => setTrail(null)}>Remove the trail</button>}
          </div>
        </div>
      )}
      <Field label="Notes" size="all">{(id) => <textarea id={id} value={form.note} onChange={(e) => set({ note: e.target.value })} />}</Field>
      <Field label="Link" size="all">{(id) => <input id={id} type="url" placeholder="https://" value={form.link} onChange={(e) => set({ link: e.target.value.trim() })} />}</Field>
    </Dialog>
  )
}

function SendSteps({ file, onClose }: { file: string; onClose: () => void }) {
  const { act } = useApp()
  return (
    <Dialog title="Send to Google Maps" onClose={onClose} onSubmit={onClose} footer={<button className="main-button">Done</button>}>
      <ol className="field all steps">
        <li><b>{file}</b> is saved.</li>
        <li><button type="button" className="link-button" onClick={() => void act('openGoogleMyMaps')}>Open Google My Maps</button> and press Create a new map.</li>
        <li>Press Import there and choose the file.</li>
        <li>On your phone, open Google Maps with the same Google account. The map is under your saved places, in Maps.</li>
      </ol>
      <p className="field all soft">Later changes here need a new export.</p>
    </Dialog>
  )
}
