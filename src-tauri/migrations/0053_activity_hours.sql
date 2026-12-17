-- D-354: time with the library and Arcade by the hour of the day it was spent (local time), for the
-- profile's "When you use Digitify" and Rewind. Kept from this version on; days before have no hours.
CREATE TABLE activity_hours (
    day     TEXT NOT NULL,
    hour    INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23),
    kind    TEXT NOT NULL CHECK (kind IN ('read', 'watch', 'listen', 'play')),
    seconds INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, hour, kind)
);
