-- D-316: lyrics found on LRCLIB and picked for a song are kept as lyrics given to it in Digitify
-- (D-292), with LRCLIB's id for the record they came from; NULL for a .lrc picked from a file.
ALTER TABLE track_lyrics ADD COLUMN lrclib_id INTEGER;
