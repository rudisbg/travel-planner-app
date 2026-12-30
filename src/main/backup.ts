import { cpSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { MIGRATIONS, SUBFOLDERS, type Store } from './store'
import { UserError } from './user-error'

const stamp = (now: Date): string => {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`
}

/** Copies everything into a new dated folder and returns its path. */
export function backUp(store: Store, into: string, now = new Date()): string {
  const folder = join(into, `Travel planner backup ${stamp(now)}`)
  mkdirSync(folder)
  try {
    store.copyDatabase(join(folder, 'trips.db'))
    for (const sub of SUBFOLDERS) cpSync(join(store.folder, sub), join(folder, sub), { recursive: true })
  } catch (error) {
    rmSync(folder, { recursive: true, force: true })
    throw error
  }
  return folder
}

/** Replaces the current data with a backup. The current data is backed up first. */
export function restoreBackup(store: Store, from: string, now = new Date()): void {
  checkBackup(from)
  const settings = store.settings()
  const safety = join(store.folder, 'before-restore')
  mkdirSync(safety, { recursive: true })
  backUp(store, safety, now)
  // The copy is made next to the current data, so a full disk or an unplugged drive leaves everything as it is.
  const fresh = join(store.folder, 'restoring'), old = join(store.folder, 'replaced')
  const clear = (): void => { for (const folder of [fresh, old]) rmSync(folder, { recursive: true, force: true }) }
  const parts = ['trips.db', 'trips.db-wal', 'trips.db-shm', ...SUBFOLDERS]
  const move = (here: string, there: string): void => { for (const part of parts) if (existsSync(join(here, part))) renameSync(join(here, part), join(there, part)) }
  clear()
  try {
    mkdirSync(fresh)
    cpSync(join(from, 'trips.db'), join(fresh, 'trips.db'))
    for (const sub of SUBFOLDERS) if (existsSync(join(from, sub))) cpSync(join(from, sub), join(fresh, sub), { recursive: true })
  } catch (error) {
    clear()
    throw new UserError(`The backup could not be copied, so nothing was changed. ${(error as Error).message}`)
  }
  mkdirSync(old)
  store.close()
  try {
    move(store.folder, old)
    move(fresh, store.folder)
    store.open()
  } catch (error) {
    // Whatever arrived goes away again, and what was there comes back.
    for (const part of parts) if (existsSync(join(old, part))) rmSync(join(store.folder, part), { recursive: true, force: true })
    move(old, store.folder)
    store.open()
    clear()
    throw new UserError(`The backup could not be put in place, so your trips are as they were. ${(error as Error).message}`)
  }
  clear()
  // Folders and preferences belong to this computer, not to the backup.
  store.changeSettings(settings)
}

function checkBackup(folder: string): void {
  const file = join(folder, 'trips.db')
  if (!existsSync(file)) throw new UserError('That folder is not a backup. Pick one named "Travel planner backup" with a date.')
  let ok = false, version = 0
  try {
    const db = new DatabaseSync(file, { readOnly: true })
    try {
      const check = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }
      db.prepare('SELECT count(*) FROM trips').get()
      ok = check.integrity_check === 'ok'
      version = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
    } finally {
      db.close()
    }
  } catch {
    ok = false
  }
  if (!ok) throw new UserError('That backup is damaged, so nothing was changed.')
  if (version > MIGRATIONS.length) throw new UserError('That backup was made by a newer version of the app, so nothing was changed. Update the app first.')
}
