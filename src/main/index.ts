import { mkdirSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, session, shell } from 'electron'
import type { Actions } from '../shared/api'
import { toCalendarFile } from '../shared/ics'
import type { Result } from '../shared/types'
import { isWebLink } from '../shared/validate'
import { AiFolder } from './aifolder'
import { backUp, restoreBackup } from './backup'
import { Store, UserError } from './store'
import { Updater } from './updater'

const GOOGLE_IMPORT = 'https://calendar.google.com/calendar/u/0/r/settings/export'
const COVER_FILE = /^[0-9a-f-]{36}\.jpg$/

if (!app.isPackaged) app.setPath('userData', join(app.getPath('appData'), 'Travel planner dev'))
if (process.env.TRAVEL_PLANNER_HOME) app.setPath('userData', process.env.TRAVEL_PLANNER_HOME)

// Date fields follow this language, so they read day/month/year on any computer.
app.commandLine.appendSwitch('lang', 'en-GB')

let win: BrowserWindow | null = null
let store: Store
let ai: AiFolder | null = null
const updater = new Updater((state) => win?.webContents.send('update', state))

protocol.registerSchemesAsPrivileged([{ scheme: 'cover', privileges: { standard: true, secure: true } }])

const actions: { [K in keyof Actions]: (...args: Parameters<Actions[K]>) => ReturnType<Actions[K]> } = {
  load: () => store.snapshot(),
  addTrip: (fields) => store.addTrip(fields).id,
  changeTrip: (id, changes) => store.changeTrip(id, changes),
  removeTrip: (id) => store.removeTrip(id),
  addItem: (tripId, fields) => store.addItem(tripId, fields).id,
  changeItem: (id, changes) => store.changeItem(id, changes),
  removeItem: (id) => store.removeItem(id),
  restore: (target, id) => store.restore(target, id),
  addPlan: (tripId, copyOf) => store.addPlan(tripId, copyOf),
  removePlan: (id) => store.removePlan(id),
  addStop: (planId, fields) => store.addStop(planId, fields),
  changeStops: (changes) => store.changeStops(changes),
  removeStop: (id) => store.removeStop(id),
  pickStay: (stopId, itemId) => store.pickStay(stopId, itemId),
  addOption: (stopId, fields) => store.addOption(stopId, fields).id,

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
    const { trips, items } = store.snapshot()
    const trip = trips.find((t) => t.id === tripId)
    if (!trip) throw new UserError('That trip is no longer here.')
    const chosen = items.filter((i) => i.tripId === tripId && i.startDate && (i.booked || (!bookedOnly && i.kind !== 'stay')))
    if (!chosen.length) throw new UserError(bookedOnly ? 'Nothing is booked yet, so there is nothing to export.' : 'Nothing has a day yet, so there is nothing to export.')
    const { filePath } = await dialog.showSaveDialog(win!, {
      title: 'Save the calendar file', filters: [{ name: 'Calendar file', extensions: ['ics'] }],
      defaultPath: join(app.getPath('downloads'), trip.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').trim() + '.ics')
    })
    if (!filePath) return null
    writeFileSync(filePath, toCalendarFile(trip, chosen))
    return basename(filePath)
  },
  openGoogleImport: () => shell.openExternal(GOOGLE_IMPORT),
  openLink: async (url) => {
    if (!isWebLink(url)) throw new UserError('That is not a web address.')
    await shell.openExternal(url)
  },

  changeSettings: (changes) => {
    const { time24, textSize, strongContrast, aiShareReferences } = changes
    store.changeSettings(Object.fromEntries(Object.entries({ time24, textSize, strongContrast, aiShareReferences }).filter(([, v]) => v !== undefined)))
    win?.webContents.setZoomFactor(store.settings().textSize / 100)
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

const QUIET = new Set<string>(['load', 'version', 'openTicket', 'openLink', 'openGoogleImport', 'openDataFolder', 'openAiFolder', 'exportCalendar',
  'updateState', 'checkForUpdate', 'installUpdate'])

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
  win = new BrowserWindow({
    width: 1320, height: 900, minWidth: 760, minHeight: 560, show: false, backgroundColor: '#b9cb9f', title: 'Travel planner',
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false }
  })
  win.once('ready-to-show', () => {
    win?.webContents.setZoomFactor(store.settings().textSize / 100)
    win?.show()
  })
  win.on('closed', () => { win = null })
  // The window only ever shows the app itself.
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  if (process.env.ELECTRON_RENDERER_URL && !app.isPackaged) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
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
    protocol.handle('cover', (request) => {
      const name = basename(new URL(request.url).pathname)
      if (!COVER_FILE.test(name)) return new Response(null, { status: 404 })
      return net.fetch(pathToFileURL(join(store.folder, 'covers', name)).href)
    })
    const folder = join(app.getPath('userData'), 'data')
    try {
      mkdirSync(folder, { recursive: true })
      store = new Store(folder)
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
    openWindow()
    watchInbox()
    updater.start()
  })
}

