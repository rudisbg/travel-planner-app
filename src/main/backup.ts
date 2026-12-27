import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Store } from './store'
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
    for (const sub of ['tickets', 'covers']) cpSync(join(store.folder, sub), join(folder, sub), { recursive: true })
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
  store.close()
  try {
    for (const end of ['', '-wal', '-shm']) rmSync(store.dbFile + end, { force: true })
    cpSync(join(from, 'trips.db'), store.dbFile)
    for (const sub of ['tickets', 'covers']) {
      rmSync(join(store.folder, sub), { recursive: true, force: true })
      if (existsSync(join(from, sub))) cpSync(join(from, sub), join(store.folder, sub), { recursive: true })
    }
  } finally {
    store.open()
  }
  // Folders and preferences belong to this computer, not to the backup.
  store.changeSettings(settings)
}

function checkBackup(folder: string): void {
  const file = join(folder, 'trips.db')
  if (!existsSync(file)) throw new UserError('That folder is not a backup. Pick one named "Travel planner backup" with a date.')
  let ok = false
  try {
    const db = new DatabaseSync(file, { readOnly: true })
    try {
      const check = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }
      db.prepare('SELECT count(*) FROM trips').get()
      ok = check.integrity_check === 'ok'
    } finally {
      db.close()
    }
  } catch {
    ok = false
  }
  if (!ok) throw new UserError('That backup is damaged, so nothing was changed.')
}
