-- D-298: each clip and screenshot goes with where it came from. Medal's and Steam's go with their
-- integration and a game's Other folder's with that folder: none is moved or unlinked by itself, and
-- they're in the library only while they have their game. Those added by hand (from files or from
-- the Library) are still each their own.
--
-- Put away: out of the library while it has no game there (its integration off, its name or folder
-- unlinked, its game gone), remembered so it comes back as it was (`kept`: its details, favorite,
-- collections and its file's fingerprint), never as a second one. Its file is never touched.
ALTER TABLE game_media ADD COLUMN away INTEGER NOT NULL DEFAULT 0;
ALTER TABLE game_media ADD COLUMN kept TEXT;
-- Already in the Library as your own before Game media found it: it stays there, as it was, when
-- its game goes. Those from before this one: their item is older than when Game media found them.
ALTER TABLE game_media ADD COLUMN adopted INTEGER NOT NULL DEFAULT 0;
UPDATE game_media SET adopted = 1 WHERE source IN ('medal', 'steam', 'folder') AND item_id IS NOT NULL
    AND (SELECT julianday(i.added_at) FROM items i WHERE i.id = game_media.item_id) < julianday(game_media.added_at) - 1.0 / 1440;

-- Those moved or unlinked by hand go back to where they came from: a look gives each its game again.
UPDATE game_media SET game_id = NULL, pinned = 0 WHERE pinned = 1 AND source IN ('medal', 'steam', 'folder');
