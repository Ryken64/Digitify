-- D-246: History holds everything that came into the Library and Arcade, and what left them: film
-- links, games Arcade found or was given, items and games removed, and (once) what was there before.
-- The kinds widen in reshape.rs (SQLite can't change a CHECK in place).
-- library or arcade
ALTER TABLE import_history ADD COLUMN area TEXT NOT NULL DEFAULT 'library';
-- A game's entry: the game.
ALTER TABLE import_history ADD COLUMN game_id INTEGER;
-- A group's entry (a scan's new games, a day's items, what was removed): [{"id", "title"}], items'
-- or games' ids by its area.
ALTER TABLE import_history ADD COLUMN members TEXT NOT NULL DEFAULT '[]';
