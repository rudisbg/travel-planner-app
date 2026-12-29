import type { DatabaseSync } from 'node:sqlite'
import { categoryOf } from '../shared/categories'
import { newKind } from '../shared/spots'
import type { Kind } from '../shared/types'

/**
 * Version 5 gives plans a category and a place on the map, sorts saved places into the new kinds, and stops guessing how
 * many rides people take in a city. Nothing that was saved goes away, and nothing counts as edited.
 */
export function pinsAndKinds(db: DatabaseSync): void {
  db.exec(`
    ALTER TABLE items ADD COLUMN category TEXT NOT NULL DEFAULT '';
    ALTER TABLE items ADD COLUMN subcategory TEXT NOT NULL DEFAULT '';
    ALTER TABLE items ADD COLUMN lat REAL;
    ALTER TABLE items ADD COLUMN lon REAL;
    ALTER TABLE items ADD COLUMN endLat REAL;
    ALTER TABLE items ADD COLUMN endLon REAL;
    ALTER TABLE items ADD COLUMN pin TEXT NOT NULL DEFAULT '';
  `)
  const spots = db.prepare('SELECT id, name, type, kind FROM spots').all() as { id: string; name: string; type: string; kind: string }[]
  for (const spot of spots) {
    const now = newKind(spot.type, spot.kind, spot.name)
    if (now.type !== spot.type || now.kind !== spot.kind) db.prepare('UPDATE spots SET type = ?, kind = ? WHERE id = ?').run(now.type, now.kind, spot.id)
  }
  // Changes that an AI asked for and that still wait for an answer.
  for (const p of db.prepare("SELECT id, targetId, changes FROM proposals WHERE target = 'spot' AND action = 'change'").all() as { id: string; targetId: string; changes: string }[]) {
    const set = JSON.parse(p.changes) as Record<string, unknown>
    const old = spots.find((s) => s.id === p.targetId)
    if (typeof set.kind !== 'string' || !old) continue
    const now = newKind(String(set.type ?? old.type), set.kind, String(set.name ?? old.name))
    db.prepare('UPDATE proposals SET changes = ? WHERE id = ?').run(JSON.stringify({ ...set, ...now }), p.id)
  }
  for (const item of db.prepare('SELECT id, kind, title, place FROM items').all() as { id: string; kind: Kind; title: string; place: string }[]) {
    const found = categoryOf(item)
    if (found) db.prepare('UPDATE items SET category = ?, subcategory = ? WHERE id = ?').run(found.type, found.kind, item.id)
  }
  for (const row of db.prepare('SELECT tripId, data FROM transport').all() as { tripId: string; data: string }[]) {
    const transport = JSON.parse(row.data) as { tickets: Record<string, unknown>[] }
    for (const ticket of transport.tickets) delete ticket.rides
    db.prepare('UPDATE transport SET data = ? WHERE tripId = ?').run(JSON.stringify(transport), row.tripId)
  }
}
