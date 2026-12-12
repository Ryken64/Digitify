-- D-293: Game media reads Medal, Steam and Other folders only; the Xbox Game Bar and the emulators
-- go. What came from those two stays with its game, as files linked one by one ('added'), with
-- their favorites, collections and the rest; the two sources' settings, and the folders added to
-- a source by hand (the emulators'), go.
UPDATE game_media SET source = 'added' WHERE source IN ('gamebar', 'emulators');
DELETE FROM game_media_sources WHERE key IN ('gamebar', 'emulators');
DROP TABLE game_media_source_folders;

-- D-294: a file whose game was set by hand: moved to another game, given to one, or unlinked (no
-- game). A look leaves it as it is, and unlinking its name or its folder doesn't take it.
ALTER TABLE game_media ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
UPDATE game_media SET pinned = 1 WHERE source IN ('added', 'library');
