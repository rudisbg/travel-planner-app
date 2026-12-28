/** Version 4 adds transport, memories of past trips, and the lines that ways follow on the map. */
export const TRANSPORT_AND_MEMORIES = `
  -- These are always read and saved whole, so each trip has them in one piece.
  CREATE TABLE transport (tripId TEXT PRIMARY KEY REFERENCES trips(id), data TEXT NOT NULL) STRICT;
  CREATE TABLE memories (tripId TEXT PRIMARY KEY REFERENCES trips(id), data TEXT NOT NULL) STRICT;
  CREATE TABLE paths (key TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;
  -- "found" was looked up by the app and "you" was put there by hand. Nobody noted that before, so those are "old".
  ALTER TABLE places ADD COLUMN source TEXT NOT NULL DEFAULT 'old';`
