-- D-269: game screenshots (Steam's, the Xbox Game Bar's, emulators') come into Pictures by
-- themselves, kept where they are, an album per game. Each one seen is remembered, so one taken
-- off Digitify isn't added again; its game, when known, shows it on the game's page in Arcade.
CREATE TABLE arcade_screenshots (
    path     TEXT PRIMARY KEY,
    game_id  INTEGER REFERENCES arcade_games(id) ON DELETE SET NULL,
    item_id  INTEGER REFERENCES items(id) ON DELETE SET NULL,
    added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX arcade_screenshots_game ON arcade_screenshots(game_id);
