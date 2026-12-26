import { useCallback, useEffect, useMemo, useState } from 'react'
import { rangeLabel, today } from '../../shared/dates'
import { notesSince } from '../../shared/notes'
import type { Item, Snapshot, Stop, Trip, UpdateState } from '../../shared/types'
import { Context, type AppContext, type Place, type Tab, type Toast } from './app-context'
import { ItemForm } from './parts/ItemForm'
import { NOTES, PatchNotes } from './parts/PatchNotes'
import { StayForm } from './parts/StayForm'
import { TripForm } from './parts/TripForm'
import { Contours } from './parts/wood'
import { Calendar } from './screens/Calendar'
import { Overview } from './screens/Overview'
import { SettingsPage } from './screens/Settings'
import { Stays } from './screens/Stays'
import { Trips } from './screens/Trips'

type Form = { type: 'item'; trip: Trip; item: Item | null } | { type: 'stay'; trip: Trip; stay: Item | null; stop: Stop | null } | { type: 'trip'; trip: Trip | null }

export function App() {
  const [data, setData] = useState<Snapshot | null>(null)
  const [place, setPlace] = useState<Place>({ at: 'trips' })
  const [form, setForm] = useState<Form | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [update, setUpdate] = useState<UpdateState>({ step: 'off' })
  const [later, setLater] = useState(false)
  const [version, setVersion] = useState<string | null>(null)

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

  const strong = data?.settings.strongContrast
  useEffect(() => { document.documentElement.dataset.contrast = strong ? 'strong' : 'normal' }, [strong])
  useEffect(() => { window.scrollTo(0, 0) }, [place.at, place.at === 'trip' && place.id, place.at === 'trip' && place.tab])

  const context = useMemo<AppContext | null>(() => data && {
    data, update, act, go: setPlace, say: setToast,
    editItem: (trip, item) => setForm(item?.kind === 'stay' ? { type: 'stay', trip, stay: item, stop: null } : { type: 'item', trip, item }),
    editStay: (trip, stay, stop) => setForm({ type: 'stay', trip, stay, stop }),
    editTrip: (trip) => setForm({ type: 'trip', trip }),
    removeItem: (item) => void act('removeItem', item.id).then((done) => {
      if (done) setToast({ text: `${item.title} removed.`, undo: () => void act('restore', 'item', item.id) })
    })
  }, [data, update, act])

  if (!data || !context) return toast ? <p className="page" role="alert">{toast.text}</p> : null

  const trip = place.at === 'trip' ? data.trips.find((t) => t.id === place.id) : undefined
  const now = today()
  const open = data.trips.filter((t) => t.endDate >= now || t.id === trip?.id)
  const tabs: [Tab, string][] = [['overview', 'Overview'], ['calendar', 'Calendar'], ['stays', 'Stays']]

  return (
    <Context value={context}>
      <div className="app">
        <Contours />
        <nav className="tabs" aria-label="Trips">
          <button aria-current={place.at === 'trips' || (place.at === 'trip' && !trip) ? 'page' : undefined} onClick={() => setPlace({ at: 'trips' })}>All trips</button>
          {open.map((t) => (
            <button key={t.id} aria-current={t.id === trip?.id ? 'page' : undefined} onClick={() => setPlace({ at: 'trip', id: t.id, tab: place.at === 'trip' ? place.tab : 'overview' })}>{t.name}</button>
          ))}
          <button className="push" aria-current={place.at === 'settings' ? 'page' : undefined} onClick={() => setPlace({ at: 'settings' })}>Settings</button>
        </nav>

        {update.step === 'ready' && !later && (
          <div className="update" role="status">
            <span>Version {update.version} is ready. Your trips stay as they are.</span>
            <button className="plank-button" onClick={() => void act('installUpdate')}>Restart and update</button>
            <button className="plain-button" onClick={() => setLater(true)}>When I close the app</button>
          </div>
        )}

        {trip && place.at === 'trip' ? <>
          <header className="bar">
            <h1>{trip.name}</h1>
            <div className="dates">{rangeLabel(trip.startDate, trip.endDate)}</div>
            <nav aria-label="Trip">
              {tabs.map(([tab, label]) => <button key={tab} aria-current={place.tab === tab ? 'page' : undefined} onClick={() => setPlace({ at: 'trip', id: trip.id, tab })}>{label}</button>)}
              <button onClick={() => context.editTrip(trip)}>Edit trip</button>
            </nav>
          </header>
          <main className="page">
            {place.tab === 'overview' ? <Overview key={trip.id} trip={trip} /> : place.tab === 'stays' ? <Stays key={trip.id} trip={trip} /> : <Calendar key={trip.id} trip={trip} openItem={place.itemId} />}
          </main>
        </> : place.at === 'settings' ? <SettingsPage /> : <Trips />}

        {form?.type === 'item' && <ItemForm {...form} onClose={() => setForm(null)} onAdded={(itemId) => setPlace((p) => (p.at === 'trip' && p.tab === 'calendar' ? { ...p, itemId } : p))} />}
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
    </Context>
  )
}
