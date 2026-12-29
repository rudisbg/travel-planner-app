import { useEffect, useState } from 'react'
import { DATE_FORMATS, dateStyle, fullDay } from '../../../shared/dates'
import type { Colour, Look, UpdateState } from '../../../shared/types'
import { firstTab, useApp } from '../app-context'
import { Bar } from '../parts/Bar'
import { Choices, CurrencySelect } from '../parts/controls'
import { NOTES, NotesList } from '../parts/PatchNotes'
import { Heading } from '../parts/Heading'
import { SAMPLES, addSampleTrip } from '../sample'

const LOOKS: [Look, name: string, about: string][] = [['classic', 'Classic', 'Boxes on a coloured page'], ['map', 'Map', 'Your trip on a big map']]
const COLOUR_NAMES: [Colour, string][] = [['original', 'Original'], ['lagoon', 'Lagoon'], ['terracotta', 'Terracotta'], ['forest', 'Forest'], ['winter', 'Winter'], ['oldmap', 'Old map'], ['night', 'Night'], ['campfire', 'Campfire']]
const YES_NO = [['yes', 'On'], ['no', 'Off']] as const

function updateText(update: UpdateState): string {
  switch (update.step) {
    case 'off': return 'This copy does not update itself.'
    case 'checking': return 'Looking for a new version.'
    case 'current': return 'This is the newest version.'
    case 'downloading': return `Downloading version ${update.version}.`
    case 'ready': return `Version ${update.version} is ready to install.`
    case 'failed': return 'Could not look for a new version. The app tries again later.'
  }
}

export function SettingsPage() {
  const { data, update, act, say, go } = useApp()
  const { settings: s, batches } = data
  const [version, setVersion] = useState('')
  const [restoring, setRestoring] = useState(false)
  const [adding, setAdding] = useState(false)
  const [fetching, setFetching] = useState(false)
  const newRates = async (): Promise<void> => {
    setFetching(true)
    if (await act('refreshRates')) say({ text: 'The exchange rates are up to date.' })
    setFetching(false)
  }
  useEffect(() => { void act('version').then((r) => r && setVersion(r.value)) }, [act])

  const backUp = async (): Promise<void> => {
    const done = await act('backUp')
    if (done?.value) say({ text: `Backed up to ${done.value}` })
  }
  const restore = async (): Promise<void> => {
    setRestoring(false)
    const done = await act('restoreBackup')
    if (done?.value) say({ text: 'The backup is back.' })
  }
  const undo = async (id: string): Promise<void> => {
    const done = await act('undoBatch', id)
    if (done) say({ text: done.value ? `Taken back, except ${done.value} you have edited since.` : 'Everything from that file is taken back.' })
  }

  const addSamples = async (samples: typeof SAMPLES): Promise<void> => {
    setAdding(true)
    for (const sample of samples) await addSampleTrip(act, sample)
    setAdding(false)
  }
  const samples = SAMPLES.map((sample) => ({ sample, trip: data.trips.find((t) => t.name === sample.trip.name) }))
  const missing = samples.filter((s) => !s.trip).map((s) => s.sample)

  return <>
    <Bar at="settings" title="Settings" />
    <main className="page stack settings">
      <Heading>How it looks</Heading>
      <section className="card">
        <div className="looks" role="group" aria-label="Look">
          {LOOKS.map(([look, name, about]) => (
            <button key={look} aria-pressed={s.look === look} onClick={() => void act('changeSettings', { look })}><img src={`./looks/${look}.jpg`} alt="" /><b>{name}</b>{about}</button>
          ))}
        </div>
        <div className="setting stacked"><div className="what"><b>Colours</b></div>
          <div className="colours" role="group" aria-label="Colours">
            {COLOUR_NAMES.map(([colour, name]) => (
              // Each one is painted in its own colours, by the same rules as the page.
              <button key={colour} aria-pressed={s.colour === colour} onClick={() => void act('changeSettings', { colour })}><i data-look={s.look} data-colour={colour} />{colour === 'original' && s.look === 'classic' ? 'Sage' : name}</button>
            ))}
          </div></div>
        <div className="setting"><div className="what"><b>Text size</b></div>
          <Choices label="Text size" options={[[100, 'Normal'], [115, 'Larger'], [130, 'Largest']]} value={s.textSize} onPick={(textSize) => void act('changeSettings', { textSize })} /></div>
        <div className="setting"><div className="what"><b>Stronger contrast</b></div>
          <Choices label="Stronger contrast" options={YES_NO} value={s.strongContrast ? 'yes' : 'no'} onPick={(v) => void act('changeSettings', { strongContrast: v === 'yes' })} /></div>
      </section>

      <Heading>Dates, units and money</Heading>
      <section className="card">
        <div className="setting"><div className="what"><b>Dates</b>{{ dmy: 'Day, month, year', mdy: 'Month, day, year', ymd: 'Year, month, day' }[dateStyle().order]}</div>
          <Choices label="Dates" options={DATE_FORMATS.map((f) => [f, f] as const)} value={s.dateFormat} onPick={(dateFormat) => void act('changeSettings', { dateFormat })} /></div>
        <div className="setting"><div className="what"><b>Time</b></div>
          <Choices label="Time" options={[['24', '20:00'], ['12', '8:00 pm']]} value={s.time24 ? '24' : '12'} onPick={(v) => void act('changeSettings', { time24: v === '24' })} /></div>
        <div className="setting"><div className="what"><b>Distance</b></div>
          <Choices label="Distance" options={[['km', 'Kilometers'], ['miles', 'Miles']]} value={s.distance} onPick={(distance) => void act('changeSettings', { distance })} /></div>
        <div className="setting"><div className="what"><b>Temperature</b></div>
          <Choices label="Temperature" options={[['celsius', 'Celsius'], ['fahrenheit', 'Fahrenheit']]} value={s.temperature} onPick={(temperature) => void act('changeSettings', { temperature })} /></div>
        <div className="setting"><div className="what"><label htmlFor="currency"><b>Currency</b></label></div>
          <CurrencySelect id="currency" value={s.currency} onChange={(currency) => void act('changeSettings', { currency })} /></div>
        <div className="setting"><div className="what"><b>Exchange rates</b>{s.rates ? `From ${fullDay(s.rates.day)}` : 'Not here yet. The app gets them as soon as it can reach the internet.'}</div>
          <button className="plain-button" disabled={fetching} onClick={() => void newRates()}>Get the newest</button></div>
      </section>

      <Heading>Planning with an AI chat</Heading>
      <section className="card">
        <p>The app can keep a folder that an AI chat reads and adds to. Give the chat access to the folder and ask it to follow the file “READ ME FIRST”. New things appear in your trips marked “Added by AI”. Changes and removals wait until you approve them.</p>
        {s.aiFolder ? <>
          <div className="setting"><div className="what"><b>The folder is on</b><span style={{ overflowWrap: 'anywhere' }}>{s.aiFolder}</span></div>
            <button className="main-button" onClick={() => void act('openAiFolder')}>Open the folder</button>
            <button className="plain-button" onClick={() => void act('turnOffAiFolder')}>Turn off</button></div>
          <div className="setting"><div className="what"><b>Show booking references to the AI</b>Off by default, because the AI service sees whatever the chat reads.</div>
            <Choices label="Show booking references to the AI" options={YES_NO} value={s.aiShareReferences ? 'yes' : 'no'} onPick={(v) => void act('changeSettings', { aiShareReferences: v === 'yes' })} /></div>
        </> : (
          <div className="setting"><div className="what"><b>The folder is off</b>Turning it on makes “Travel planner for AI” in your Documents.</div>
            <button className="main-button" onClick={() => void act('turnOnAiFolder')}>Turn on</button></div>
        )}
        {batches.map((b) => (
          <div className="setting" key={b.id}>
            <div className="what"><b>{b.file}</b>{b.added === 0 ? 'Only suggestions' : b.added === 1 ? '1 thing added' : `${b.added} things added`} on {fullDay(b.createdAt.slice(0, 10))}</div>
            {b.undone ? <span className="soft">Taken back</span> : b.added > 0 && <button className="plain-button" onClick={() => void undo(b.id)}>Undo this file</button>}
          </div>
        ))}
      </section>

      <Heading>Backup</Heading>
      <section className="card">
        <p>Your trips are saved only on this computer. A backup copies them, with tickets and photos, to a folder you choose. A OneDrive folder or a USB stick keeps them safe if the computer breaks.</p>
        <div className="setting"><div className="what"><b>{s.lastBackup ? `Last backup on ${fullDay(s.lastBackup.slice(0, 10))}` : 'No backup yet'}</b>{s.backupFolder}</div>
          <button className="main-button" onClick={() => void backUp()}>Back up now</button></div>
        <div className="setting">
          {restoring ? <>
            <div className="what"><b>Replace the trips in the app with a backup?</b>A copy of the current ones is kept in the data folder.</div>
            <button className="main-button" onClick={() => void restore()}>Choose the backup</button>
            <button className="plain-button" onClick={() => setRestoring(false)}>Cancel</button>
          </> : <>
            <div className="what"><b>Bring back a backup</b></div>
            <button className="plain-button" onClick={() => setRestoring(true)}>Restore</button>
          </>}
        </div>
        <div className="setting"><div className="what"><b>Where the app keeps your trips</b></div>
          <button className="plain-button" onClick={() => void act('openDataFolder')}>Open the data folder</button></div>
      </section>

      <Heading>Sample trips</Heading>
      <section className="card">
        {samples.map(({ sample, trip }) => (
          <div className="setting" key={sample.trip.name}>
            <div className="what"><b>{sample.trip.name.replace(' (sample)', '')}</b>{sample.about}</div>
            {trip
              ? <button className="plain-button" aria-label={`Open ${trip.name}`} onClick={() => go({ at: 'trip', id: trip.id, tab: firstTab(trip) })}>Open</button>
              : <button className="plain-button" disabled={adding} aria-label={`Add ${sample.trip.name}`} onClick={() => void addSamples([sample])}>Add</button>}
          </div>
        ))}
        {missing.length > 1 && <div className="setting"><button className="main-button" disabled={adding} onClick={() => void addSamples(missing)}>{missing.length === SAMPLES.length ? 'Add all of them' : 'Add the rest'}</button></div>}
      </section>

      <Heading>About</Heading>
      <section className="card">
        <div className="setting"><div className="what"><b>Travel planner {version}</b>{updateText(update)}</div>
          {update.step === 'ready'
            ? <button className="main-button" onClick={() => void act('installUpdate')}>Restart and update</button>
            : update.step !== 'off' && <button className="plain-button" disabled={update.step === 'checking' || update.step === 'downloading'} onClick={() => void act('checkForUpdate')}>Check for a new version</button>}
        </div>
        {NOTES.map((n) => <details key={n.version} className="setting"><summary>What was new in {n.version}</summary><NotesList notes={n} /></details>)}
        <p className="soft">Cover photos from the Ubuntu wallpapers, cropped. CC BY-SA 4.0: hills by arman1992, fjord by madsrh, green lake by Uday Nakade, Mount Fuji by João Amaral, river houses by Keanu Kerr, larches by mendhak. CC BY 2.0: canyon by Rihards Vilks, poppies by Γιωργος Αργυροπουλος. Lettering: National Park and Figtree, SIL Open Font License. Map and routes: OpenFreeMap, © OpenMapTiles, data from © OpenStreetMap contributors. Heights: Terrain Tiles on AWS. Place search: Photon by komoot. Cities: GeoNames, CC BY 4.0. Exchange rates: Frankfurter, from central banks.</p>
      </section>
    </main>
  </>
}
