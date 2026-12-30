import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { basename, extname, join, normalize, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, session, screen, shell } from 'electron'
import type { Actions } from '../shared/api'
import { writeDatesAs, DATE_FORMATS } from '../shared/dates'
import { toCalendarFile } from '../shared/ics'
import { toMapFile } from '../shared/kml'
import { CURRENCIES } from '../shared/money'
import { stretches } from '../shared/places'
import { metersBetween, sameName, type Point } from '../shared/spots'
import { ACTIVITY_KINDS } from '../shared/categories'
import { sameTown, simple } from '../shared/names'
import { COLOURS, LOOKS, PATH_MODES, TRAVEL_KINDS, type ItemFields, type MovedPlace, type Result } from '../shared/types'
import { planPins } from '../shared/where'
import { isWebLink } from '../shared/validate'
import { AiFolder } from './aifolder'
import { backUp, restoreBackup } from './backup'
import { follow } from './follow'
import { Geo } from './geo'
import { fetchRates, ratesAreOld } from './rates'
import { Store } from './store'
import { Updater } from './updater'
import { keepPlace, openAt, readPlace, SMALLEST } from './window-place'
import { findTrackAside } from './tracks-thread'
import { Ways } from './ways'
import { UserError } from './user-error'

const GOOGLE_IMPORT = 'https://calendar.google.com/calendar/u/0/r/settings/export'
const GOOGLE_MY_MAPS = 'https://www.google.com/maps/d/'
/** Photos in a folder of the person's own. */
const PHOTO = /\.(jpe?g|png|heic|heif|webp|tiff?|dng|cr2|cr3|nef|arw|raf|orf|rw2)$/i
const COVER_FILE = /^[0-9a-f-]{36}\.jpg$/

if (!app.isPackaged) app.setPath('userData', join(app.getPath('appData'), 'Travel planner dev'))
if (process.env.TRAVEL_PLANNER_HOME) app.setPath('userData', process.env.TRAVEL_PLANNER_HOME)

let win: BrowserWindow | null = null
let store: Store
let ai: AiFolder | null = null
const geo = new Geo((url, init) => net.fetch(url, init), follow, () => net.isOnline())
const ways = new Ways((url, init) => net.fetch(url, init), () => store, findTrackAside)
const updater = new Updater((state) => win?.webContents.send('update', state))

// The screens get an address of their own, because the map can't load its parts from a page opened as a plain file.
const SCREENS = join(import.meta.dirname, '../renderer')
const SCREENS_URL = 'planner://app/index.html'
const FILE_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml'
}
protocol.registerSchemesAsPrivileged([
  { scheme: 'cover', privileges: { standard: true, secure: true } },
  { scheme: 'planner', privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

const actions: { [K in keyof Actions]: (...args: Parameters<Actions[K]>) => ReturnType<Actions[K]> } = {
  load: () => store.snapshot(),
  addTrip: (fields) => store.addTrip(fields).id,
  changeTrip: (id, changes) => store.changeTrip(id, changes),
  moveTrip: (id, changes, days) => store.moveTrip(id, changes, days),
  removeTrip: (id) => store.removeTrip(id),
  addItem: (tripId, fields) => store.addItem(tripId, fields).id,
  changeItem: (id, changes) => store.changeItem(id, changes),
  removeItem: (id) => store.removeItem(id),
  placeItems: (placings) => store.placeItems(placings),
  restore: (target, id) => store.restore(target, id),
  addPlan: (tripId, copyOf) => store.addPlan(tripId, copyOf),
  setPlanFresh: (id, fresh) => store.setPlanFresh(id, fresh),
  removePlan: (id) => store.removePlan(id),
  addStop: (planId, fields) => store.addStop(planId, fields),
  changeStops: (changes) => store.changeStops(changes),
  removeStop: (id) => store.removeStop(id),
  pickStay: (stopId, itemId) => store.pickStay(stopId, itemId),
  addOption: (stopId, fields) => store.addOption(stopId, fields).id,

  addSpot: (tripId, fields, trail) => store.addSpot(tripId, fields, trail).id,
  changeSpot: (id, changes) => store.changeSpot(id, changes),
  setTrail: (id, trail) => store.setTrail(id, trail),
  removeSpot: (id) => store.removeSpot(id),
  linkSpot: (id, itemId) => store.linkSpot(id, itemId),
  setPlace: (tripId, name, at) => store.setPlace(tripId, name, at),
  findPlaces: async (tripId, names) => {
    const unanswered: string[] = []
    let found = false
    for (const name of names) {
      const trip = store.trips().find((t) => t.id === tripId)
      if (!trip) break
      const known = store.places().filter((p) => p.tripId === tripId)
      if (known.some((p) => sameName(p.name, name))) continue
      const at = await geo.locate(name, trip.timeZone, known, !sameName(name, trip.name)).catch(() => { unanswered.push(name); return null })
      // The person can have put it on the map, or removed the trip, while the search was busy.
      const still = store.trips().some((t) => t.id === tripId) && !store.places().some((p) => p.tripId === tripId && sameName(p.name, name))
      if (at && still) { store.setPlace(tripId, name, at, 'found'); found = true }
    }
    if (found) changed()
    return unanswered
  },
  recheckPlaces: async (tripId) => {
    const moved: MovedPlace[] = []
    for (const old of store.oldPlaces(tripId)) {
      const trip = store.trips().find((t) => t.id === tripId)
      if (!trip) break
      const others = store.places().filter((p) => p.tripId === tripId && p.name !== old.name)
      let at
      try {
        at = await geo.locate(old.name, trip.timeZone, [old, ...others])
      } catch {
        // Without internet this waits for the next time.
        break
      }
      // Further away it is another place with the same name, or somebody put the pin there on purpose.
      const off = at ? metersBetween(at, old) : 0
      if (!store.oldPlaces(tripId).some((p) => p.name === old.name)) continue
      if (at && off > 2_000 && off < 60_000) {
        store.setPlace(tripId, old.name, at, 'found')
        moved.push({ name: old.name, from: { lat: old.lat, lon: old.lon } })
      } else store.checkedPlace(tripId, old.name)
    }
    if (moved.length) changed()
    return moved
  },
  findPath: (mode, from, to) => {
    if (!PATH_MODES.includes(mode)) throw new Error('Unknown way to travel: ' + mode)
    return ways.find(mode, from, to)
  },
  suggestTowns: (query, near) => geo.suggestTowns(query, near),
  searchPlaces: (query, near, view) => geo.search(query, near, view),
  suggestStops: (query, near) => geo.suggestStops(query, near),
  openMapLink: (text, near) => geo.fromLink(text, near),
  findPlans: (tripId) => findPlans(tripId),
  guessZone: (name, destinations) => geo.guessZone(name, destinations),
  exportMap: async (tripId) => {
    await soon(findPlans(tripId))
    const { trips, items, spots } = store.snapshot()
    const trip = trips.find((t) => t.id === tripId)
    if (!trip) throw new UserError('That trip is no longer here.')
    const saved = spots.filter((s) => s.tripId === tripId)
    const file = toMapFile(trip, saved, planPins(items.filter((i) => i.tripId === tripId), saved))
    const path = await askWhereToSave(trip.name, 'Save the map file', 'Map file', 'kml')
    if (!path) return null
    writeFileSync(path, file)
    return basename(path)
  },
  saveTransport: (tripId, transport) => store.saveTransport(tripId, transport),
  bookTransport: (tripId, id, fields) => store.bookTransport(tripId, id, fields),
  unbookTransport: (tripId, id) => store.unbookTransport(tripId, id),

  saveMemories: (tripId, memories) => store.saveMemories(tripId, memories),
  addPhoto: (jpeg) => {
    const name = randomUUID() + '.jpg'
    writeFileSync(join(store.folder, 'photos', name), jpeg)
    return 'file:' + name
  },
  choosePhotoFolder: async (tripId) => {
    const { filePaths } = await dialog.showOpenDialog(win!, {
      title: 'Choose the folder with the photos of this trip', buttonLabel: 'Use this folder',
      defaultPath: photoFolder(tripId) ?? app.getPath('pictures'), properties: ['openDirectory']
    })
    return filePaths[0] ?? null
  },
  countPhotos: (tripId) => {
    const folder = photoFolder(tripId)
    try {
      return folder ? readdirSync(folder, { recursive: true }).filter((name) => PHOTO.test(String(name))).length : null
    } catch {
      return null
    }
  },
  openPhotoFolder: async (tripId) => {
    const folder = photoFolder(tripId)
    if (!folder || (await shell.openPath(folder))) throw new UserError('That folder is not there anymore. Choose it again under Memories.')
  },

  openGoogleMyMaps: () => shell.openExternal(GOOGLE_MY_MAPS),

  attachTickets: async (itemId) => {
    const { filePaths } = await dialog.showOpenDialog(win!, {
      title: 'Attach a ticket', properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Tickets', extensions: ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'heic', 'pkpass'] }]
    })
    for (const path of filePaths) store.addTicket(itemId, path, basename(path))
    return filePaths.length
  },
  openTicket: async (id) => {
    const problem = await shell.openPath(store.ticketFile(id))
    if (problem) throw new UserError('Windows could not open that file. ' + problem)
  },
  removeTicket: (id) => store.removeTicket(id),
  restoreTicket: (id) => store.restoreTicket(id),

  setCoverPhoto: (tripId, jpeg) => {
    const name = randomUUID() + '.jpg'
    writeFileSync(join(store.folder, 'covers', name), jpeg)
    store.setCover(tripId, 'file:' + name)
  },
  setPresetCover: (tripId, name) => {
    if (!/^[a-z]+$/.test(name)) throw new UserError('Unknown photo.')
    store.setCover(tripId, 'preset:' + name)
  },

  exportCalendar: async (tripId, bookedOnly) => {
    // The time zones of a flight come from its places.
    await soon(findPlans(tripId))
    const { trips, items, places } = store.snapshot()
    const trip = trips.find((t) => t.id === tripId)
    if (!trip) throw new UserError('That trip is no longer here.')
    const chosen = items.filter((i) => i.tripId === tripId && i.startDate && (i.booked || (!bookedOnly && i.kind !== 'stay')))
    if (!chosen.length) throw new UserError(bookedOnly ? 'Nothing is booked yet, so there is nothing to export.' : 'Nothing has a day yet, so there is nothing to export.')
    const filePath = await askWhereToSave(trip.name, 'Save the calendar file', 'Calendar file', 'ics')
    if (!filePath) return null
    writeFileSync(filePath, toCalendarFile(trip, chosen, places.filter((p) => p.tripId === tripId)))
    return basename(filePath)
  },
  openGoogleImport: () => shell.openExternal(GOOGLE_IMPORT),
  openLink: async (url) => {
    if (!isWebLink(url)) throw new UserError('That is not a web address.')
    await shell.openExternal(url)
  },

  changeSettings: (changes) => {
    const { look, colour, dateFormat, distance, currency, textSize, strongContrast, aiShareReferences } = changes
    if (currency !== undefined && !CURRENCIES.includes(currency)) throw new UserError('The app does not know that currency.')
    if (dateFormat !== undefined && !DATE_FORMATS.includes(dateFormat)) throw new UserError('The app does not know that way to write a date.')
    if (look !== undefined && !LOOKS.includes(look)) throw new UserError('The app does not know that look.')
    if (colour !== undefined && !COLOURS.includes(colour)) throw new UserError('The app does not know that colour.')
    const chosen = { look, colour, dateFormat, distance, currency, textSize, strongContrast, aiShareReferences }
    store.changeSettings(Object.fromEntries(Object.entries(chosen).filter(([, v]) => v !== undefined)))
    writeDatesAs(store.settings().dateFormat)
    win?.webContents.setZoomFactor(store.settings().textSize / 100)
  },

  refreshRates: async () => {
    if (!(await updateRates(true))) throw new UserError('The exchange rates could not be reached. Check the internet connection and try again.')
  },

  backUp: async () => {
    const { filePaths } = await dialog.showOpenDialog(win!, {
      title: 'Choose where to keep the backup', buttonLabel: 'Back up here',
      defaultPath: store.settings().backupFolder ?? app.getPath('documents'), properties: ['openDirectory', 'createDirectory']
    })
    if (!filePaths[0]) return null
    const made = backUp(store, filePaths[0])
    store.changeSettings({ backupFolder: filePaths[0], lastBackup: new Date().toISOString() })
    return made
  },
  restoreBackup: async () => {
    const { filePaths } = await dialog.showOpenDialog(win!, {
      title: 'Choose the backup folder to bring back', buttonLabel: 'Restore this backup',
      defaultPath: store.settings().backupFolder ?? app.getPath('documents'), properties: ['openDirectory']
    })
    if (!filePaths[0]) return false
    restoreBackup(store, filePaths[0])
    return true
  },
  openDataFolder: async () => { await shell.openPath(store.folder) },

  turnOnAiFolder: async () => {
    const folder = join(app.getPath('documents'), 'Travel planner for AI')
    ai = new AiFolder(store, folder)
    ai.write()
    store.changeSettings({ aiFolder: folder })
    await shell.openPath(folder)
  },
  turnOffAiFolder: () => {
    ai = null
    store.changeSettings({ aiFolder: null })
  },
  openAiFolder: async () => {
    if (ai) await shell.openPath(ai.folder)
  },
  undoBatch: (id) => store.undoBatch(id),
  decideProposal: (id, approve) => store.decideProposal(id, approve),
  version: () => app.getVersion(),
  notesSeen: () => store.changeSettings({ seenVersion: app.getVersion() }),
  updateState: () => updater.state,
  checkForUpdate: () => updater.check(),
  installUpdate: () => updater.install()
}

const QUIET = new Set<string>(['load', 'version', 'findPlaces', 'recheckPlaces', 'findPlans', 'findPath', 'suggestTowns', 'suggestStops', 'openMapLink', 'addPhoto', 'choosePhotoFolder', 'countPhotos', 'openPhotoFolder', 'searchPlaces', 'guessZone', 'exportMap', 'openGoogleMyMaps', 'refreshRates', 'openTicket', 'openLink', 'openGoogleImport', 'openDataFolder', 'openAiFolder', 'exportCalendar',
  'updateState', 'checkForUpdate', 'installUpdate'])

/** What was looked for since the app started, so a plan that nobody can find isn't asked for again and again. */
const askedFor = new Set<string>()
let searching: Promise<unknown> = Promise.resolve()
/** Waits for a search, but not for long: a file is worth more now than complete much later. */
const soon = (work: Promise<unknown>): Promise<unknown> => Promise.race([work.catch(() => null), new Promise((done) => setTimeout(done, 8_000))])

/** Finds out where the plans of a trip are, one after the other to stay easy on the free search service. */
function findPlans(tripId: string): Promise<boolean> {
  const next = searching.then(() => lookForPlans(tripId))
  searching = next.catch(() => null)
  return next
}
async function lookForPlans(tripId: string): Promise<boolean> {
  const trip = store.trips().find((t) => t.id === tripId)
  if (!trip) return true
  let any = false
  const keep = (id: string, before: ItemFields, found: Parameters<Store['foundItem']>[1]): void => {
    // Somebody can have changed or removed it while the search was busy.
    const now = store.items().find((i) => i.id === id)
    if (!now || now.title !== before.title || now.place !== before.place || now.endPlace !== before.endPlace || now.pin !== before.pin || now.kind !== before.kind) return
    store.foundItem(id, { ...found, ...(now.category ? { category: now.category, subcategory: now.subcategory } : {}) })
    any = true
  }
  // Without internet the cities that the app knows still give a flight its time zones.
  const stop = async (name: string, item: ItemFields): Promise<Point | null> => {
    if (online) try { return await geo.locateStop(name, item.kind, trip.timeZone, known()) } catch (error) { if (!(error instanceof UserError)) throw error; online = false }
    return geo.locateStop(name, item.kind, trip.timeZone, known(), false)
  }
  const known = () => store.places().filter((p) => p.tripId === tripId)
  let online = true
  for (const item of store.items().filter((i) => i.tripId === tripId)) {
    const key = [item.id, item.kind, item.title, item.place, item.endPlace, known().length].join('|')
    if (askedFor.has(key)) continue
    try {
      if (TRAVEL_KINDS.includes(item.kind)) {
        const missing = (name: string, lat: number | null): boolean => Boolean(simple(name)) && lat === null && !known().some((t) => sameTown(t.name, name))
        const start = missing(item.place, item.lat) ? await stop(item.place, item) : null
        if (start) keep(item.id, item, { lat: start.lat, lon: start.lon })
        const end = missing(item.endPlace, item.endLat) ? await stop(item.endPlace, item) : null
        if (end) keep(item.id, item, { endLat: end.lat, endLon: end.lon })
      } else if (online && ACTIVITY_KINDS.includes(item.kind) && item.lat === null && !item.pin && simple(item.place)) {
        const { spots } = store.snapshot()
        const mine = spots.filter((s) => s.tripId === tripId)
        if (mine.some((s) => s.itemId === item.id)) continue
        const saved = mine.find((s) => simple(s.name) === simple(item.title) || simple(s.name) === simple(item.place))
        if (saved) keep(item.id, item, { lat: saved.lat, lon: saved.lon, pin: 'found', category: saved.type, subcategory: saved.kind })
        else {
          const slept = placeOn(tripId, item.startDate)
          const at = await geo.locatePlan(item.title, item.place, [...(slept ? [slept] : []), ...known()], known())
          if (at) keep(item.id, item, { lat: at.lat, lon: at.lon, pin: 'found', ...(at.type ? { category: at.type, subcategory: at.kind ?? 'Other' } : {}) })
        }
      }
      if (online) askedFor.add(key)
    } catch (error) {
      // Without internet this waits for the next time.
      if (error instanceof UserError) { online = false; continue }
      console.error('Could not look up where a plan is.', error)
      askedFor.add(key)
    }
  }
  if (any) changed()
  return online
}
/** Where the trip sleeps on a day. */
function placeOn(tripId: string, day: string | null): Point | null {
  const { trips, items, plans, places } = store.snapshot()
  const trip = trips.find((t) => t.id === tripId)
  if (!trip || !day) return null
  const list = stretches(trip, items.filter((i) => i.tripId === tripId), plans.find((p) => p.tripId === tripId))
  const there = list.find((s) => s.from <= day && day < s.to) ?? list.at(-1)
  return places.find((p) => p.tripId === tripId && there && sameName(p.name, there.name)) ?? null
}

const photoFolder = (tripId: string): string | null => store.snapshot().memories[tripId]?.folder ?? null

/** Gives the chosen path, or an empty text when the person cancelled. */
async function askWhereToSave(name: string, title: string, kind: string, extension: string): Promise<string> {
  const { filePath } = await dialog.showSaveDialog(win!, {
    title, filters: [{ name: kind, extensions: [extension] }],
    defaultPath: join(app.getPath('downloads'), `${name.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').trim()}.${extension}`)
  })
  return filePath
}

/** Keeps the exchange rates of the last time they could be reached. Gives false when they can't be reached now. */
async function updateRates(now = false): Promise<boolean> {
  if (!now && !ratesAreOld(store.settings().rates)) return true
  try {
    store.changeSettings({ rates: await fetchRates((url, init) => net.fetch(url, init)) })
    changed()
    return true
  } catch (error) {
    console.warn('No new exchange rates.', (error as Error).message)
    return false
  }
}

/** Sends fresh data to the screen and refreshes the copies in the AI folder. */
function changed(note: string | null = null): void {
  win?.webContents.send('changed', store.snapshot(), note)
  try {
    ai?.write()
  } catch (error) {
    console.error('Could not write the AI folder', error)
  }
}

ipcMain.handle('call', async (_event, name: string, args: unknown[]): Promise<Result<unknown>> => {
  try {
    if (!Object.hasOwn(actions, name)) throw new Error('Unknown action: ' + name)
    const value = await (actions[name as keyof Actions] as (...a: unknown[]) => unknown)(...args)
    if (!QUIET.has(name)) changed()
    return { ok: true, value }
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message }
    console.error(name, error)
    return { ok: false, error: 'Something went wrong, and nothing was saved. ' + (error as Error).message }
  }
})

function watchInbox(): void {
  setInterval(() => {
    try {
      const result = ai?.scan()
      if (!result) return
      const parts = [
        result.added && `added ${result.added}`,
        result.waiting && `suggested ${result.waiting} ${result.waiting === 1 ? 'change' : 'changes'} for you to approve`,
        result.problems && `got ${result.problems} wrong, which it can read about in the results folder`
      ].filter(Boolean)
      changed(parts.length ? `The AI chat ${parts.join(', ')}.` : 'The AI chat sent a file, but everything in it was already here.')
    } catch (error) {
      console.error('Could not read the AI inbox', error)
    }
  }, 2000)
}

function openWindow(): void {
  const placeFile = join(app.getPath('userData'), 'window.json')
  const place = readPlace(placeFile)
  win = new BrowserWindow({
    ...openAt(place, screen.getAllDisplays().map((d) => d.workArea)), minWidth: SMALLEST.width, minHeight: SMALLEST.height, show: false, backgroundColor: '#b9cb9f', title: 'Travel planner',
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false }
  })
  win.once('ready-to-show', () => {
    win?.webContents.setZoomFactor(store.settings().textSize / 100)
    if (place?.full) win?.maximize()
    win?.show()
  })
  win.on('close', () => { if (win) keepPlace(placeFile, { ...win.getNormalBounds(), full: win.isMaximized() }) })
  win.on('closed', () => { win = null })
  // The window only ever shows the app itself.
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  // Links in the credits of the map open in the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isWebLink(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  // The page knows its look before it has asked for anything, so a dark one doesn't start with a light flash.
  const { look, colour } = store.settings()
  void win.loadURL(`${process.env.ELECTRON_RENDERER_URL && !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : SCREENS_URL}?look=${look}&colour=${colour}`)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })
  app.on('window-all-closed', () => app.quit())
  void app.whenReady().then(() => {
    if (app.isPackaged) Menu.setApplicationMenu(null)
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, answer) => answer(false))
    protocol.handle('planner', async (request) => {
      const path = normalize(join(SCREENS, decodeURIComponent(new URL(request.url).pathname)))
      const type = FILE_TYPES[extname(path)]
      if (!path.startsWith(SCREENS + sep) || !type) return new Response(null, { status: 404 })
      try {
        return new Response(new Uint8Array(await readFile(path)), { headers: { 'content-type': type } })
      } catch {
        return new Response(null, { status: 404 })
      }
    })
    protocol.handle('cover', (request) => {
      const { host, pathname } = new URL(request.url)
      const name = basename(pathname)
      if (!COVER_FILE.test(name)) return new Response(null, { status: 404 })
      return net.fetch(pathToFileURL(join(store.folder, host === 'memories' ? 'photos' : 'covers', name)).href)
    })
    const folder = join(app.getPath('userData'), 'data')
    try {
      mkdirSync(folder, { recursive: true })
      store = new Store(folder)
      store.sweepFiles()
    } catch (error) {
      dialog.showErrorBox('Travel planner could not open your trips', `${(error as Error).message}\n\nYour data is in:\n${folder}`)
      app.quit()
      return
    }
    const { aiFolder } = store.settings()
    if (aiFolder) {
      ai = new AiFolder(store, aiFolder)
      changed()
    }
    writeDatesAs(store.settings().dateFormat)
    openWindow()
    watchInbox()
    void updateRates()
    setInterval(() => void updateRates(), 3_600_000)
    updater.start()
  })
}

