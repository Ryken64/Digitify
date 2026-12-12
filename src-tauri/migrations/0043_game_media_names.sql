-- D-279: each clip or screenshot keeps the name it was matched by (a Medal folder's, a capture's),
-- so unlinking a name takes only its own files off the game; and the names the owner unlinked, so
-- a name that matches a game by itself stays unlinked until it's linked again.
ALTER TABLE game_media ADD COLUMN name TEXT;
CREATE TABLE game_media_blocked (
    name TEXT PRIMARY KEY
);
