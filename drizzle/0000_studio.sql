CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK (id = 1), value TEXT NOT NULL, revision INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE bookings (id TEXT PRIMARY KEY, slot INTEGER NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL, created INTEGER NOT NULL, fingerprint TEXT NOT NULL);
--> statement-breakpoint
CREATE UNIQUE INDEX one_confirmed_slot ON bookings(slot) WHERE status IN ('approving','confirmed');
--> statement-breakpoint
CREATE INDEX booking_window ON bookings(slot,status);
--> statement-breakpoint
CREATE INDEX recent_requests ON bookings(fingerprint,created);
--> statement-breakpoint
CREATE TABLE messages (booking TEXT NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'waiting', lease INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(booking,kind));
