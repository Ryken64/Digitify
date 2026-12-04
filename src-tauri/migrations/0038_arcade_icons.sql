-- D-199: a game's own icon, chosen by the user for Arcade's list (a small PNG, as a data URL); the
-- icon found for it on this computer, or its console's symbol, without one.
ALTER TABLE arcade_games ADD COLUMN icon TEXT;
