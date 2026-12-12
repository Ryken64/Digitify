-- D-292: lyrics given to a song in Digitify, from a .lrc picked in Edit details (or brought along
-- when a song is copied into the library). Its words are kept here, with the file's name to show;
-- they're used before a .lrc beside the song and the song's own tags. The .lrc picked is only read.
CREATE TABLE track_lyrics (
    part_id  INTEGER PRIMARY KEY REFERENCES parts(id) ON DELETE CASCADE,
    name     TEXT NOT NULL,
    text     TEXT NOT NULL,
    added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
