-- D-185: an item can be in several collections of its category, as a game in several of Arcade's
-- and a song in several playlists, so its collections get their own table. Online media goes in no
-- collection and no playlist: any that was is taken out. `items.collection_id` stays, unused
-- (SQLite can't drop a column a foreign key uses).
CREATE TABLE item_collections (
    item_id       INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    added_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (item_id, collection_id)
);
CREATE INDEX item_collections_collection ON item_collections (collection_id, item_id);

INSERT INTO item_collections (item_id, collection_id)
    SELECT i.id, i.collection_id FROM items i
    WHERE i.collection_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM online_sources o WHERE o.item_id = i.id AND o.downloaded = 0);
UPDATE items SET collection_id = NULL WHERE collection_id IS NOT NULL;

DELETE FROM playlist_tracks WHERE part_id IN (
    SELECT p.id FROM parts p JOIN online_sources o ON o.item_id = p.item_id AND o.downloaded = 0);
