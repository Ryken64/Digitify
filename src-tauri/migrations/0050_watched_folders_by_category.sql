-- D-307: a Library watched folder keeps its category; the same folder can be watched again for
-- another category, each its own entry. Every folder already watched is kept as it is (its id,
-- category, paused or not, and last look).
CREATE TABLE watched_folders_new (
    id          INTEGER PRIMARY KEY,
    path        TEXT NOT NULL,
    category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    added_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    enabled     INTEGER NOT NULL DEFAULT 1,
    looked_at   TEXT,
    UNIQUE (path, category_id)
);
INSERT INTO watched_folders_new (id, path, category_id, added_at, enabled, looked_at)
    SELECT id, path, category_id, added_at, enabled, looked_at FROM watched_folders;
DROP TABLE watched_folders;
ALTER TABLE watched_folders_new RENAME TO watched_folders;
