-- D-285: a watched folder can be paused (kept, not looked at) and says when it was last looked at,
-- now that Downloads & Imports manages them. Every folder already watched stays watched.
ALTER TABLE watched_folders ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE watched_folders ADD COLUMN looked_at TEXT;
