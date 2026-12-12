-- D-281: folders added to a Game media source by hand, beside those found (the emulators' own
-- screenshot folders). The sources themselves start off in a new library; one that had them keeps
-- them as they were (reshape, version 44).
CREATE TABLE game_media_source_folders (
    key  TEXT NOT NULL,
    path TEXT NOT NULL,
    PRIMARY KEY (key, path)
);
