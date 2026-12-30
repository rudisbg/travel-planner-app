import { useEffect, useMemo, useRef, useState } from 'react'
import { categoryLine, guessCategory, kindFor } from '../../../shared/categories'
import { googleLinkIn } from '../../../shared/google-link'
import { SPOT_COLORS } from '../../../shared/kml'
import { dateNumber, dayRange, longDay, rangeLabel, shortDay, weekday } from '../../../shared/dates'
import { cornersOf, distance, googleMapsLink, height, kindsOf, metersBetween, nearest, sameName, SPOT_TYPES, SPOT_TYPE_NAMES, type DistanceUnit, type Point, type RouteStop, type SpotFields, type SpotType } from '../../../shared/spots'
import { KIND_LABEL, type FoundPlace, type Item, type Spot, type Trail, type Trip } from '../../../shared/types'
import { pick, SPOT_CHECKS, spotProblems } from '../../../shared/validate'
import { planPins } from '../../../shared/where'
import { useApp } from '../app-context'
import { readTrail } from '../map/gpx'
import { MapView, useMap, viewOf } from '../map/MapView'
import { Pins, Route, Trails, TypeDot, type Pinned } from '../map/marks'
import { useRoute } from '../map/use-route'
import { askAgain } from '../parts/ask-again'
import { Choices, Dialog, Field } from '../parts/controls'
import { useNarrow } from '../maplook/use-narrow'
import { nearTrip } from '../parts/near'
import { Side, useOnMap } from '../parts/Side'

/** What the next click on the map, or the next place found by name, is for. */
type Placing = { for: 'new' } | { for: 'spot'; spot: Spot } | { for: 'plan'; plan: Item; /** Cancelling leads back to the calendar, where this began. */ back?: boolean } | { for: 'stop'; name: string }
/** The type stays open until the name or the person says what it is. */
type Fields = Omit<SpotFields, 'type'> & { type: SpotType | '' }
interface Draft { spot: Spot | null; fields: Fields; trail: Trail | null; check?: boolean }
/** A thing to do from the calendar, with its place on the map. */
type Plan = Item & Point
/** One pin: a saved place or a plan, with what it is in the calendar. */
interface Pin extends Pinned { id: string; spot?: Spot; plan?: Plan; item?: Item }

const kindsLine = ({ type, kind }: Pin): string => (type ? categoryLine(type, kind) : kind)
const dayLine = (item: Item): string => (item.startDate ? `${weekday(item.startDate)} ${dateNumber(item.startDate)}` : 'without a day')
const trailLine = (t: Trail, unit: DistanceUnit): string => distance(t.meters, unit) + (t.climb === null ? '' : `, ${height(t.climb, unit)} up`)
const blank = (at: Point, name = ''): Fields => ({ name, type: '', kind: '', note: '', link: '', lat: at.lat, lon: at.lon, ...guessCategory(name) })

export function TripMap({ trip, pinFor }: { trip: Trip; pinFor?: string }) {
  const { data, act, say, go, editItem } = useApp()
  const { route, passing, ways, list, missing } = useRoute(trip)
  const unit = data.settings.distance
  const spots = data.spots.filter((s) => s.tripId === trip.id)
  const plans = planPins(data.items.filter((i) => i.tripId === trip.id), spots)
  const [type, setType] = useState<SpotType | 'all'>('all')
  const [sort, setSort] = useState<'type' | 'stop'>('type')
  const [picked, setPicked] = useState<{ pin: string; /** The map goes there and closer, because it was not picked on the map itself. */ closer?: boolean } | { stop: string } | null>(null)
  const [placing, setPlacing] = useState<Placing | null>(() => {
    const plan = data.items.find((i) => i.id === pinFor)
    return plan ? { for: 'plan', plan, back: true } : null
  })
  const [draft, setDraft] = useState<Draft | null>(null)
  const [sending, setSending] = useState<string | null>(null)

  // A saved place and a plan from the calendar stand in the same list, each under its type.
  const pins: Pin[] = [
    ...spots.map((s): Pin => ({ id: s.id, name: s.name, type: s.type, kind: s.kind, lat: s.lat, lon: s.lon, spot: s, item: data.items.find((i) => i.id === s.itemId) })),
    ...plans.map((p): Pin => ({ id: p.id, name: p.title, type: p.category, kind: p.category ? p.subcategory : KIND_LABEL[p.kind], lat: p.lat, lon: p.lon, plan: p, item: p }))
  ]
  const shown = pins.filter((p) => type === 'all' || p.type === type)
  const byKind = (a: Pin, b: Pin): number => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)
  const groups: [title: string, pins: Pin[]][] = (sort === 'type' || !route.length
    ? [...SPOT_TYPE_NAMES, '' as const].map((t): [string, Pin[]] => [t ? SPOT_TYPES[t].label : 'Without a type', shown.filter((p) => p.type === t).sort(byKind)])
    : [...new Set(route.map((s) => s.name))].map((name): [string, Pin[]] => [`Near ${name}`, shown.filter((p) => nearest(route, p)?.name === name).sort(byKind)])
  ).filter(([, l]) => l.length)
  const pin = picked && 'pin' in picked ? shown.find((p) => p.id === picked.pin) : undefined
  const stop = picked && 'stop' in picked ? route.find((s) => s.name === picked.stop) : undefined
  const all = [...route, ...passing, ...spots, ...plans]
  const near = nearTrip(data, trip)
  // In the Map look the list lies on the map.
  const onMap = useOnMap(), narrow = useNarrow()
  const beside = onMap && !narrow ? 312 : 0
  const corners = cornersOf(all)
  const toItem = (id: string): void => go({ at: 'trip', id: trip.id, tab: 'calendar', itemId: id })

  const cancel = (): void => { if (placing?.for === 'plan' && placing.back) toItem(placing.plan.id); else setPlacing(null) }
  useEffect(() => {
    if (!placing) return
    const stopPlacing = (e: KeyboardEvent): void => { if (e.key === 'Escape') cancel() }
    window.addEventListener('keydown', stopPlacing)
    return () => window.removeEventListener('keydown', stopPlacing)
  }, [placing])

  const moveSpot = async ({ id, name, lat, lon }: Spot, at: Point): Promise<void> => {
    if (await act('changeSpot', id, { lat: at.lat, lon: at.lon })) say({ text: `${name} moved.`, undo: () => void act('changeSpot', id, { lat, lon }) })
  }
  const movePlan = async ({ id, title, lat, lon, pin }: Item, at: Point): Promise<void> => {
    if (await act('changeItem', id, { lat: at.lat, lon: at.lon, pin: 'you' })) say({ text: `${title} ${lat === null || pin === 'none' ? 'is on the map' : 'moved'}.`, undo: () => void act('changeItem', id, { lat, lon, pin }) })
  }
  const hidePlan = async ({ id, title, pin }: Plan): Promise<void> => {
    if (await act('changeItem', id, { pin: 'none' })) say({ text: `${title} is off the map. It is still in the calendar.`, undo: () => void act('changeItem', id, { pin }) })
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
      setDraft({ spot: null, fields: { ...blank(at, found?.name), ...kind, link: found?.link ?? '' }, trail: null, check: found?.check })
    } else if (placing.for === 'spot') {
      await moveSpot(placing.spot, at)
      setPicked({ pin: placing.spot.id, closer: true })
    } else if (placing.for === 'plan') {
      await movePlan(placing.plan, at)
      setPicked({ pin: placing.plan.id, closer: true })
    } else await moveStop(placing.name, at)
  }
  const remove = async (s: Spot): Promise<void> => {
    if (await act('removeSpot', s.id)) say({ text: `${s.name} removed.`, undo: () => void act('restore', 'spot', s.id) })
  }
  const putOnDay = async (s: Spot, day: string | null): Promise<void> => {
    const start = { kind: kindFor(s.type, s.kind), category: s.type, subcategory: s.kind, title: s.name, place: nearest(route, s)?.name ?? '', link: s.link, info: s.note }
    if (!day) return editItem(trip, null, start, (itemId) => void act('linkSpot', s.id, itemId))
    const done = await act('addItem', trip.id, { ...start, startDate: day, currency: data.settings.currency })
    if (done && (await act('linkSpot', s.id, done.value))) say({ text: `${s.name} is on ${longDay(day)}.`, undo: () => void act('removeItem', done.value) })
  }

  return <>
    {placing ? <Finder key={JSON.stringify(placing)} placing={placing} near={near} stays={route} view={() => viewOf(trip.id)} unit={unit} onCancel={cancel} onFound={(f) => void place(f, f)}
      onTrail={(name, trail, start) => { setPlacing(null); setDraft({ spot: null, fields: { ...blank(start, name), type: 'nature', kind: 'Hike' }, trail }) }} /> : (
      <Side card className="spots" label="Saved places">
        <header>
          <h2>{pins.length === 1 ? '1 saved place' : pins.length ? `${pins.length} saved places` : 'Saved places'}</h2>
          {pins.length > 0 && route.length > 0 && <Choices label="Sort by" options={[['type', 'By type'], ['stop', 'By stop']]} value={sort} onPick={setSort} />}
        </header>
        <div className="scroll">
          {!pins.length && <p className="none">Nothing saved yet.</p>}
          {groups.map(([title, places]) => (
            <section key={title}>
              <h3>{title} <span>{places.length}</span></h3>
              {places.map((p) => (
                <button key={p.id} className="spot" aria-pressed={p === pin} onClick={() => setPicked({ pin: p.id, closer: true })}>
                  <TypeDot type={p.type} />
                  <span><b>{p.name}</b><small className="num">{[sort === 'type' ? p.kind : kindsLine(p), p.item && dayLine(p.item)].filter(Boolean).join(', ')}</small></span>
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
          {pins.length > 0 && <button className="plain-button" onClick={() => void act('exportMap', trip.id).then((r) => r?.value && setSending(r.value))}>Send to Google Maps</button>}
        </footer>
      </Side>
    )}

    <MapView label={`Map of ${trip.name}`} className={placing ? 'placing' : ''} corners={corners} padding={{ top: onMap ? 150 : 90, bottom: 80, left: beside + 90, right: 130 }} remember={trip.id} unit={unit}
      onClick={(at) => (placing ? void place(at) : setPicked(null))}
      over={<>
        {pins.length > 0 && !placing && (
          <div className="map-types" role="group" aria-label="Show">
            {(['all', ...SPOT_TYPE_NAMES] as const).filter((t) => t === 'all' || pins.some((p) => p.type === t)).map((t) => (
              <button key={t} className={t === type ? 'main-button' : 'plain-button'} aria-pressed={t === type} onClick={() => setType(t)}>
                {t !== 'all' && <i style={{ background: SPOT_COLORS[t] }} />}{t === 'all' ? 'All' : SPOT_TYPES[t].label}
              </button>
            ))}
          </div>
        )}
        {pin && !placing && <PinCard key={pin.id} trip={trip} pin={pin} near={nearest(route, pin)} unit={unit} onClose={() => setPicked(null)} onItem={toItem}
          {...(pin.spot ? {
            onEdit: () => setDraft({ spot: pin.spot!, fields: pick(pin.spot!, SPOT_CHECKS) as unknown as SpotFields, trail: pin.spot!.trail }),
            onMove: () => setPlacing({ for: 'spot', spot: pin.spot! }), onDay: (day) => void putOnDay(pin.spot!, day), onRemove: () => void remove(pin.spot!)
          } : { onEdit: () => editItem(trip, pin.plan!), onMove: () => setPlacing({ for: 'plan', plan: pin.plan! }), onRemove: () => void hidePlan(pin.plan!) })} />}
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
      <Trails spots={shown.flatMap((p) => p.spot ?? [])} />
      <Route route={route} passing={passing} ways={ways} onPick={(name) => setPicked({ stop: name })} onDrop={(name, at) => void moveStop(name, at)} />
      <Pins spots={shown} picked={pin?.id ?? null} onPick={(p) => setPicked({ pin: p.id })} onDrop={(p, at) => void (p.spot ? moveSpot(p.spot, at) : movePlan(p.plan!, at))} />
      <Follow pin={pin ?? null} closer={picked !== null && 'pin' in picked && picked.closer === true} picked={picked} from={beside} />
    </MapView>

    {draft && <SpotForm trip={trip} draft={draft} onClose={() => setDraft(null)} onSaved={(id) => { setDraft(null); setType('all'); setPicked({ pin: id, closer: true }) }} />}
    {sending && <SendSteps file={sending} onClose={() => setSending(null)} />}
  </>
}

/** How close the map goes to a place that was picked in the list, found or added: near enough to see the streets around it. */
const CLOSE = 13.5

/** Brings the picked place into view, clear of its own card and the buttons. */
function Follow({ pin, closer, picked, from }: { pin: Pin | null; closer: boolean; picked: unknown; from: number }) {
  const map = useMap()
  useEffect(() => {
    const at = pin
    if (!at) return
    const trail = at.spot?.trail
    if (closer && trail) {
      const corners = cornersOf(trail.lines.flat().map(([lon, lat]) => ({ lon, lat })))
      if (corners) map.fitBounds(corners, { padding: { top: 140, bottom: 80, left: from + 380, right: 90 }, maxZoom: 14, duration: 600 })
      return
    }
    if (closer && map.getZoom() < CLOSE - 1) {
      map.easeTo({ center: [at.lon, at.lat], zoom: CLOSE, offset: [from / 2 + Math.min(120, map.getContainer().clientWidth * 0.1), -40], duration: 700 })
      return
    }
    const { x, y } = map.project([at.lon, at.lat])
    const { clientWidth: w, clientHeight: h } = map.getContainer()
    const covered = x < from + 380 && y > h - 300
    if (x > from + 40 && x < w - 70 && y > 110 && y < h - 40 && !covered) return
    map.easeTo({ center: [at.lon, at.lat], zoom: Math.max(map.getZoom(), 9), offset: [from / 2 + Math.min(120, w * 0.1), -40], duration: 500 })
    // Only a new choice moves the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, picked])
  return null
}

function PinCard({ trip, pin, near, unit, onClose, onItem, onEdit, onMove, onDay, onRemove }: {
  trip: Trip; pin: Pin; near: RouteStop | undefined; unit: DistanceUnit
  onClose: () => void; onItem: (id: string) => void; onEdit: () => void; onMove: () => void; /** Puts it on a day. Without one the form opens. */ onDay?: (day: string | null) => void; onRemove: () => void
}) {
  const { act } = useApp()
  const { spot, plan, item } = pin
  const [days, setDays] = useState(false)
  const note = spot ? spot.note : plan!.info, link = spot ? spot.link : plan!.link
  return (
    <section className="card spot-card" aria-label={pin.name}>
      <button className="icon-button close" aria-label="Close" onClick={onClose}>✕</button>
      <h2>{pin.name}</h2>
      <div className="soft">{kindsLine(pin)}{near && `, ${distance(metersBetween(near, pin), unit)} from ${near.name}`}</div>
      {note && <p className="note">{note}</p>}
      {spot?.trail && <p><b>Trail:</b> {trailLine(spot.trail, unit)}</p>}
      {item ? <p className="num"><button className="link-button" onClick={() => onItem(item.id)}>In the calendar, {dayLine(item)}{item.startTime && `, ${item.startTime}`}</button></p>
        : !days ? <p><button className="link-button" onClick={() => setDays(true)}>Put it on a day</button></p> : <>
          <div className="day-buttons num" role="group" aria-label="Which day">
            {dayRange(trip.startDate, trip.endDate).map((d, i) => <button key={d} className="plain-button" autoFocus={!i} aria-label={longDay(d)} onClick={() => onDay!(d)}>{weekday(d)} {dateNumber(d)}</button>)}
          </div>
          <button className="link-button" onClick={() => onDay!(null)}>Add with details</button>
        </>}
      <div className="row">
        <button className="link-button" onClick={onEdit}>Edit</button>
        <button className="link-button" onClick={onMove}>Move it</button>
        {link && <button className="link-button" onClick={() => void act('openLink', link)}>Open its page</button>}
        <button className="link-button" onClick={() => void act('openLink', googleMapsLink(pin))}>Open in Google Maps</button>
        <button className="link-button" onClick={onRemove}>{spot ? 'Remove' : 'Take off the map'}</button>
      </div>
    </section>
  )
}

function Finder({ placing, near, stays, view, unit, onCancel, onFound, onTrail }: {
  placing: Placing; near: Point[]; stays: RouteStop[]; view: () => (Point & { zoom: number }) | null; unit: DistanceUnit
  onCancel: () => void; onFound: (f: FoundPlace) => void; onTrail: (name: string, trail: Trail, start: Point) => void
}) {
  const [words, setWords] = useState(placing.for === 'stop' ? placing.name : '')
  const [found, setFound] = useState<FoundPlace[] | null>(null)
  const [error, setError] = useState('')
  const link = googleLinkIn(words)
  const latest = useRef({ near, view, onFound })
  latest.current = { near, view, onFound }
  useEffect(() => {
    setError('')
    setFound(null)
    if (words.trim().length < 3) return
    let old = false
    const { near, view } = latest.current
    if (link) {
      void window.planner.call('openMapLink', words, near).then((r) => {
        if (old) return
        if (r.ok) latest.current.onFound(r.value)
        else setError(r.error)
      })
      return () => { old = true }
    }
    // Waits until the person stops typing, so the free search service isn't asked for every letter.
    return askAgain(() => window.planner.call('searchPlaces', words, near, view()), (r) => {
      setFound(r.ok ? r.value : null)
      setError(r.ok ? '' : `${r.error} You can also click the spot on the map.`)
    }, 400)
  }, [words, link])
  const away = (f: FoundPlace): string => {
    const stop = nearest(stays, f)
    return stop ? `${distance(metersBetween(stop, f), unit)} from ${stop.name}` : ''
  }
  const title = placing.for === 'new' ? 'Add a place' : placing.for === 'spot' ? `Move ${placing.spot.name}` : placing.for === 'plan' ? `${placing.back ? 'Where is' : 'Move'} ${placing.plan.title}${placing.back ? '?' : ''}` : `Where is ${placing.name}?`
  return (
    <Side card className="spots" label={title}>
      <header>
        <h2>{title}</h2>
        <p>Click the map where it is, find it by name, or paste a Google Maps link.</p>
        <input className="find" autoFocus aria-label="Find it by name" placeholder="Name, town" value={words} onChange={(e) => setWords(e.target.value)} />
      </header>
      <div className="scroll" aria-live="polite">
        {link && !error && <p className="none">Opening the link…</p>}
        {error && <p className="none warn">{error}</p>}
        {found?.length === 0 && <p className="none">Nothing found with that name. Try adding the town, click the map, or paste its Google Maps link.</p>}
        {found?.map((f, i) => (
          <button key={i} className="spot" onClick={() => onFound(f)}><span><b>{f.name}</b><small>{[f.kind ?? f.town, f.detail].filter(Boolean).join(', ')}</small>{placing.for !== 'stop' && away(f) && <small className="away num">{away(f)}</small>}</span></button>
        ))}
      </div>
      <footer>
        {placing.for === 'new' && <TrailButton className="plain-button" label="Open a trail file" onTrail={onTrail} onError={setError} />}
        <button className="plain-button" onClick={onCancel}>Cancel</button>
      </footer>
    </Side>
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
  const set = (changes: Partial<Fields>): void => { setForm((f) => ({ ...f, ...changes })); setError('') }
  /** The type follows the name until it is chosen, or known from the map. */
  const [own, setOwn] = useState(spot !== null || draft.fields.type !== '')
  const kinds = useMemo(() => (form.type ? [...new Set([...kindsOf(form.type), form.kind])] : []), [form.type, form.kind])
  const save = async (): Promise<void> => {
    const full = { ...form, name: form.name.trim() }
    if (!full.name) return setError('Give it a name first.')
    if (!full.type) return setError('Pick what type of place it is.')
    const fields = { ...full, type: full.type }
    const wrong = spotProblems(fields)
    if (wrong.length) return setError(wrong[0]!.replace(/^"(\w+)"/, 'The $1') + '.')
    if (!spot) {
      const done = await act('addSpot', trip.id, fields, trail)
      if (done) onSaved(done.value)
      return
    }
    if (!(await act('changeSpot', spot.id, fields))) return
    if (trail !== spot.trail && !(await act('setTrail', spot.id, trail))) return
    onSaved(spot.id)
  }
  return (
    <Dialog title={spot ? `Edit ${spot.name}` : 'Add a place'} onClose={onClose} onSubmit={save} footer={<>
      <button className="main-button">{spot ? 'Save' : 'Add to the map'}</button>
      <button type="button" className="plain-button" onClick={onClose}>Cancel</button>
      {error && <p className="warn" role="alert" style={{ flexBasis: '100%' }}>{error}</p>}
    </>}>
      <Field label="Name" size="all">{(id) => <input id={id} autoFocus value={form.name} placeholder="Waterfall by the road" onChange={(e) => set({ name: e.target.value, ...(own ? {} : guessCategory(e.target.value) ?? { type: '', kind: '' }) })} />}</Field>
      <Field label="Type">{(id) => (
        <select id={id} value={form.type} onChange={(e) => { const type = e.target.value as SpotType; setOwn(true); set({ type, kind: kindsOf(type)[0]! }) }}>
          {!form.type && <option value="">Pick one</option>}
          {SPOT_TYPE_NAMES.map((t) => <option key={t} value={t}>{SPOT_TYPES[t].label}</option>)}
        </select>
      )}</Field>
      <Field label="Kind">{(id) => <select id={id} value={form.kind} disabled={!form.type} onChange={(e) => { setOwn(true); set({ kind: e.target.value }) }}>{kinds.map((k) => <option key={k}>{k}</option>)}</select>}</Field>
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
      {draft.check && <p className="field all hint">The link has no exact spot in it, so check the pin on the map afterwards. You can drag it.</p>}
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
