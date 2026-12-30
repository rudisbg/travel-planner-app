import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type CSSProperties } from 'react'
import { rangeLabel, today, writeDatesAs } from '../../shared/dates'
import { notesSince } from '../../shared/notes'
import type { Item, ItemFields, Snapshot, Stop, Trip, UpdateState } from '../../shared/types'
import { Context, type AppContext, type Place, type Tab, type Toast } from './app-context'
import { wear } from './look'
import { Backdrop } from './maplook/Backdrop'
import { askAgain } from './parts/ask-again'
import { Bar } from './parts/Bar'
import { ItemForm } from './parts/ItemForm'
import { NOTES, PatchNotes } from './parts/PatchNotes'
import { AroundContext, type Around, type Lit } from './parts/Side'
import { StayForm } from './parts/StayForm'
import { TripForm } from './parts/TripForm'
import { Calendar } from './screens/Calendar'
import { TripMap } from './screens/Map'
import { Overview, TripAbout } from './screens/Overview'
import { SettingsPage } from './screens/Settings'
import { Memories } from './screens/Memories'
import { Recap } from './screens/Recap'
import { Stays } from './screens/Stays'
import { Trips } from './screens/Trips'
import { Transport } from './transport/Transport'

type Form = { type: 'item'; trip: Trip; item: Item | null; start?: Partial<ItemFields>; onAdded?: (id: string) => void } | { type: 'stay'; trip: Trip; stay: Item | null; stop: Stop | null } | { type: 'trip'; trip: Trip | null }

export function App() {
  const [data, setData] = useState<Snapshot | null>(null)
  const [place, setPlace] = useState<Place>({ at: 'trips' })
  const [form, setForm] = useState<Form | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [update, setUpdate] = useState<UpdateState>({ step: 'off' })
  const [later, setLater] = useState(false)
  const [version, setVersion] = useState<string | null>(null)
  const [column, setColumn] = useState<HTMLElement | null>(null)
  const [lit, light] = useState<Lit | null>(null)
  const [covered, cover] = useState<number | null>(null)
  const around = useMemo<Around>(() => ({ column, light, cover }), [column])

  // The settings know the way back to the trip they were opened from.
  const go = useCallback((next: Place) => setPlace((now) => (next.at === 'settings' && now.at === 'trip' ? { at: 'settings', from: { ...now, pin: undefined } } : next)), [])

  const act = useCallback<AppContext['act']>(async (name, ...args) => {
    const result = await window.planner.call(name, ...args)
    if (result.ok) return { value: result.value }
    setToast({ text: result.error, bad: true })
    return undefined
  }, [])

  useEffect(() => {
    void act('load').then((r) => r && setData(r.value))
    return window.planner.onChange((snapshot, note) => {
      setData(snapshot)
      if (note) setToast({ text: note })
    })
  }, [act])

  useEffect(() => {
    void act('updateState').then((r) => r && setUpdate(r.value))
    return window.planner.onUpdate(setUpdate)
  }, [act])

  useEffect(() => { void act('version').then((r) => r && setVersion(r.value)) }, [act])
  // A first start has nothing to compare with, so only an updated copy shows what changed.
  const seen = data?.settings.seenVersion ?? null
  const unseen = data !== null && version !== null && seen !== version
  const news = notesSince(NOTES, seen)
  const updated = unseen && news.length > 0 && (seen !== null || data.trips.length > 0)
  useEffect(() => { if (unseen && !updated) void act('notesSeen') }, [act, unseen, updated])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.undo || toast.bad ? 10_000 : 5000)
    return () => clearTimeout(timer)
  }, [toast])

  // What went wrong on one page says nothing about the next.
  useEffect(() => setToast((now) => (now?.bad ? null : now)), [place.at, place.at === 'trip' && place.id, place.at === 'trip' && place.tab])

  const strong = data?.settings.strongContrast
  const look = data?.settings.look, colour = data?.settings.colour
  // Before anything is drawn, because the map takes its colours from the page.
  useLayoutEffect(() => { if (look && colour) wear(look, colour) }, [look, colour])
  useEffect(() => { document.documentElement.dataset.contrast = strong ? 'strong' : 'normal' }, [strong])
  useEffect(() => { window.scrollTo(0, 0) }, [place.at, place.at === 'trip' && place.id, place.at === 'trip' && place.tab])

  // Whatever has a place and no spot on the map yet is looked up quietly, also what an AI chat or the sentence box added.
  const opened = place.at === 'trip' ? place.id : null
  const unplaced = opened && data ? JSON.stringify([...data.places.filter((p) => p.tripId === opened).map((p) => p.name),
    ...data.items.filter((i) => i.tripId === opened && i.kind !== 'stay' && (i.place || i.endPlace) && !i.pin && (i.lat === null || i.endLat === null)).map((i) => [i.id, i.kind, i.title, i.place, i.endPlace])]) : ''
  useEffect(() => {
    if (!opened) return
    // Goes on until the search service has answered.
    return askAgain(async () => {
      const r = await window.planner.call('findPlans', opened)
      return r.ok && !r.value ? { ok: false, error: '' } : r
    }, () => {})
  }, [opened, unplaced])

  const context = useMemo<AppContext | null>(() => data && {
    data, update, act, go, say: setToast,
    editItem: (trip, item, start, onAdded) => setForm(item?.kind === 'stay' ? { type: 'stay', trip, stay: item, stop: null } : { type: 'item', trip, item, start, onAdded }),
    editStay: (trip, stay, stop) => setForm({ type: 'stay', trip, stay, stop }),
    editTrip: (trip) => setForm({ type: 'trip', trip }),
    removeItem: (item) => void act('removeItem', item.id).then((done) => {
      if (done) setToast({ text: `${item.title} removed.`, undo: () => void act('restore', 'item', item.id) })
    })
  }, [data, update, act, go])

  if (!data || !context) return toast ? <p className="page" role="alert">{toast.text}</p> : null

  // Every date below is written this way.
  writeDatesAs(data.settings.dateFormat)

  const trip = place.at === 'trip' ? data.trips.find((t) => t.id === place.id) : undefined
  const past = trip !== undefined && trip.endDate < today()
  const tabs: [Tab, string][] = [['overview', 'Overview'], ['calendar', 'Calendar'], ['stays', 'Stays'], ['transport', 'Transport'], ['map', 'Map'], ...(past ? [['memories', 'Memories'] as [Tab, string]] : [])]

  const onMap = look === 'map'
  const where = place.at === 'trip' && trip ? place.tab : place.at === 'settings' ? 'settings' : 'trips'

  return (
    <Context value={context}>
     <AroundContext value={onMap ? around : null}>
      <div className={'app' + (onMap ? ` map-look on-${where}` : '')} style={covered === null ? undefined : { '--covered': `${covered}px` } as CSSProperties}>
        {onMap && where !== 'map' && <Backdrop trip={trip} at={where} lit={lit} covered={covered} />}
        {onMap && <div className="column" ref={setColumn} />}
        {update.step === 'ready' && !later && (
          <div className="update" role="status">
            <span>Version {update.version} is ready.</span>
            <button className="main-button" onClick={() => void act('installUpdate')}>Restart and update</button>
            <button className="plain-button" onClick={() => setLater(true)}>When I close the app</button>
          </div>
        )}

        {trip && place.at === 'trip' && place.tab === 'recap' ? <Recap key={trip.id} trip={trip} /> : trip && place.at === 'trip' ? <>
          <Bar at="trip" title={trip.name} dates={rangeLabel(trip.startDate, trip.endDate)} about={<TripAbout trip={trip} />}
            tabs={tabs.map(([tab, label]) => <button key={tab} aria-current={place.tab === tab ? 'page' : undefined} onClick={() => setPlace({ at: 'trip', id: trip.id, tab })}>{label}</button>)}
            actions={<button className={onMap ? 'plain-button' : undefined} onClick={() => context.editTrip(trip)}>Edit trip</button>}
            back={past && <button className="main-button" onClick={() => setPlace({ at: 'trip', id: trip.id, tab: 'recap' })}>Back to recap</button>} />
          <main className={'page' + (place.tab === 'overview' ? ' overview' : place.tab === 'map' ? ' map-page' : '')}>
            {place.tab === 'overview' ? <Overview key={trip.id} trip={trip} /> : place.tab === 'map' ? <TripMap key={trip.id} trip={trip} pinFor={place.pin} /> : place.tab === 'stays' ? <Stays key={trip.id} trip={trip} />
              : place.tab === 'transport' ? <Transport key={trip.id} trip={trip} start={place.part} /> : place.tab === 'memories' ? <Memories key={trip.id} trip={trip} /> : <Calendar key={trip.id} trip={trip} openItem={place.itemId} />}
          </main>
        </> : place.at === 'settings' ? <SettingsPage from={place.from} /> : <Trips />}

        {form?.type === 'item' && <ItemForm {...form} onClose={() => setForm(null)} onAdded={(itemId) => { form.onAdded?.(itemId); setPlace((p) => (p.at === 'trip' && p.tab === 'calendar' ? { ...p, itemId } : p)) }} />}
        {form?.type === 'stay' && <StayForm {...form} onClose={() => setForm(null)} />}
        {updated && <PatchNotes news={news} onClose={() => void act('notesSeen')} />}
        {form?.type === 'trip' && <TripForm trip={form.trip} onClose={() => setForm(null)} />}
        <div role="status">
          {toast && (
            <div className={'toast' + (toast.bad ? ' bad' : '')}>
              <span>{toast.text}</span>
              {toast.undo && <button onClick={() => { toast.undo!(); setToast(null) }}>Undo</button>}
              <button aria-label="Close message" onClick={() => setToast(null)}>✕</button>
            </div>
          )}
        </div>
      </div>
     </AroundContext>
    </Context>
  )
}
