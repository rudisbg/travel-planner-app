/** Version 3 adds the map, currencies, and plans that leave out what is booked in another one. */
export const MAP_AND_CURRENCIES = `
  ALTER TABLE items ADD COLUMN currency TEXT NOT NULL DEFAULT 'EUR';
  ALTER TABLE plans ADD COLUMN fresh INTEGER NOT NULL DEFAULT 0;
  -- An empty second plan was meant to start from nothing, but it already counted what was booked.
  UPDATE plans SET fresh = 1
    WHERE NOT EXISTS (SELECT 1 FROM stops WHERE stops.planId = plans.id AND stops.deletedAt IS NULL)
      AND EXISTS (SELECT 1 FROM plans AS first WHERE first.tripId = plans.tripId AND first.deletedAt IS NULL AND first.rowid < plans.rowid);
  CREATE TABLE spots (
    id TEXT PRIMARY KEY, tripId TEXT NOT NULL REFERENCES trips(id), name TEXT NOT NULL, type TEXT NOT NULL, kind TEXT NOT NULL,
    lat REAL NOT NULL, lon REAL NOT NULL, note TEXT NOT NULL, link TEXT NOT NULL, trail TEXT, itemId TEXT,
    source TEXT NOT NULL, batchId TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, deletedAt TEXT
  ) STRICT;
  CREATE INDEX spots_by_trip ON spots(tripId);
  CREATE TABLE places (
    tripId TEXT NOT NULL REFERENCES trips(id), name TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, PRIMARY KEY (tripId, name)
  ) STRICT;`
