-- D-274: game media. The clips and screenshots of the games in Arcade, from Medal, the Xbox Game
-- Bar, Steam, the emulators and folders of a game's own, each remembered once brought in (so one
-- taken off Digitify stays off); a game's are in its own collection in Pictures and in Videos
-- (`collections.kind = 'game'`, its game in `settings`). They replace D-269's screenshots, which
-- went in an album per game under "Screenshots": those albums go, their pictures stay and join
-- their games' collections.
CREATE TABLE game_media (
    path     TEXT PRIMARY KEY,
    game_id  INTEGER REFERENCES arcade_games(id) ON DELETE SET NULL,
    item_id  INTEGER REFERENCES items(id) ON DELETE SET NULL,
    -- 'medal', 'gamebar', 'steam', 'emulators', 'folder' (a game's own) or 'added' (picked by hand).
    source   TEXT NOT NULL,
    -- 'picture' or 'video'.
    kind     TEXT NOT NULL,
    added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX game_media_game ON game_media (game_id);
CREATE INDEX game_media_item ON game_media (item_id);

INSERT INTO game_media (path, game_id, item_id, source, kind, added_at)
    SELECT path, game_id, item_id, 'screenshots', 'picture', added_at FROM arcade_screenshots;

DELETE FROM item_collections WHERE item_id IN (SELECT item_id FROM arcade_screenshots WHERE item_id IS NOT NULL)
    AND collection_id IN (SELECT c.id FROM collections c JOIN collections p ON p.id = c.parent_id
                          WHERE p.parent_id IS NULL AND p.name = 'Screenshots' AND p.category_id = (SELECT id FROM categories WHERE key = 'pictures'));
DELETE FROM collections WHERE parent_id IN (SELECT id FROM collections WHERE parent_id IS NULL AND name = 'Screenshots' AND category_id = (SELECT id FROM categories WHERE key = 'pictures'))
    AND NOT EXISTS (SELECT 1 FROM item_collections ic WHERE ic.collection_id = collections.id)
    AND NOT EXISTS (SELECT 1 FROM collections k WHERE k.parent_id = collections.id);
DELETE FROM collections WHERE parent_id IS NULL AND name = 'Screenshots' AND category_id = (SELECT id FROM categories WHERE key = 'pictures')
    AND NOT EXISTS (SELECT 1 FROM item_collections ic WHERE ic.collection_id = collections.id)
    AND NOT EXISTS (SELECT 1 FROM collections k WHERE k.parent_id = collections.id);
DROP TABLE arcade_screenshots;

-- Folders of one game's own: whatever is in them is that game's.
CREATE TABLE game_media_folders (
    id      INTEGER PRIMARY KEY,
    game_id INTEGER NOT NULL REFERENCES arcade_games(id) ON DELETE CASCADE,
    path    TEXT NOT NULL,
    UNIQUE (game_id, path)
);

-- A name found (a Medal folder, a Game Bar capture's) that matches no game, linked to one. `name`
-- is kept as matched: lowercase letters and numbers only.
CREATE TABLE game_media_links (
    name    TEXT PRIMARY KEY,
    game_id INTEGER NOT NULL REFERENCES arcade_games(id) ON DELETE CASCADE
);

-- Each source on or off, and the folder chosen for it (none: the one found).
CREATE TABLE game_media_sources (
    key     TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    folder  TEXT
);
