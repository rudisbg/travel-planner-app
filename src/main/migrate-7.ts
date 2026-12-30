import type { DatabaseSync } from 'node:sqlite'

/** Version 7 remembers the hour that something without a time was dragged to, and how photos are framed. */
export function hoursAndFrames(db: DatabaseSync): void {
  db.exec('ALTER TABLE items ADD COLUMN near TEXT')
  const save = db.prepare('UPDATE memories SET data = ? WHERE tripId = ?')
  for (const { tripId, data } of db.prepare('SELECT tripId, data FROM memories').all() as { tripId: string; data: string }[]) {
    const memories = JSON.parse(data) as { places: Record<string, unknown>[] }
    save.run(JSON.stringify({ ...memories, places: memories.places.map((p) => ({ ...p, frames: {} })) }), tripId)
  }
}
