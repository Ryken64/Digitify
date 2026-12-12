-- D-311: the title a clip was given in Medal, as Digitify last put it on the clip's item. While the
-- item's title is still that one, a new title in Medal replaces it; a title changed in Digitify stays.
ALTER TABLE game_media ADD COLUMN titled TEXT;
