import { app } from 'electron'
import electronUpdater from 'electron-updater'
import type { UpdateState } from '../shared/types'

const EVERY = 4 * 60 * 60 * 1000

/**
 * Finds newer versions, downloads them in the background and installs them on
 * restart. Where it looks is set under "publish" in electron-builder.yml.
 * Trips are kept, because they are saved outside the app's own folder.
 */
export class Updater {
  state: UpdateState = { step: 'off' }

  constructor(private tell: (state: UpdateState) => void) {}

  private set(state: UpdateState): void {
    this.state = state
    this.tell(state)
  }

  start(): void {
    if (!app.isPackaged) return
    const { autoUpdater } = electronUpdater
    autoUpdater.autoDownload = true
    // Closing the app installs a downloaded version too.
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.on('update-available', ({ version }) => this.set({ step: 'downloading', version }))
    autoUpdater.on('update-not-available', () => this.set({ step: 'current' }))
    autoUpdater.on('update-downloaded', ({ version }) => this.set({ step: 'ready', version }))
    autoUpdater.on('error', (error) => {
      console.error('Update failed', error)
      if (this.state.step !== 'ready') this.set({ step: 'failed' })
    })
    this.set({ step: 'current' })
    this.check()
    setInterval(() => this.check(), EVERY)
  }

  check(): void {
    if (['off', 'checking', 'downloading', 'ready'].includes(this.state.step)) return
    this.set({ step: 'checking' })
    // A failure also arrives as an "error" event, which is where it is handled.
    electronUpdater.autoUpdater.checkForUpdates().catch(() => {})
  }

  install(): void {
    if (this.state.step === 'ready') electronUpdater.autoUpdater.quitAndInstall(true, true)
  }
}
