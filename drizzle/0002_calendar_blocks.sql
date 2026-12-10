CREATE TABLE calendar_blocks (id TEXT PRIMARY KEY, start INTEGER NOT NULL, end INTEGER NOT NULL CHECK (end > start), label TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX calendar_block_window ON calendar_blocks(start,end);
