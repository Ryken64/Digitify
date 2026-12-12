-- D-300: the screenshots D-269 brought in (source 'screenshots', from before Game media, D-274)
-- come from no source Game media reads now. Like the Xbox Game Bar's and the emulators' (D-293),
-- they're files linked one by one, each unlinked or moved by itself; unlinked ones stay so.
UPDATE game_media SET source = 'added', pinned = 1
    WHERE source NOT IN ('medal', 'steam', 'folder', 'added', 'library');
