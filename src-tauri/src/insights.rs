//! The profile's deeper figures (D-354), all from this library's own records: what a day of the
//! activity calendar held, the streaks with their dates, time by console, genre, category, weekday
//! and hour, what's started and not finished, what happened lately, and how this year's goals go.

use rusqlite::{params, Connection};
use serde::Serialize;
use tauri::State;

use crate::error::AppResult;
use crate::library::with_library;
use crate::stats::ALL_ACTIVITY as ALL;
use crate::AppState;

// ---------------------------------------------------------------------------------------------
// A day of the calendar

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DayItem {
    pub id: i64,
    pub kind: String,
    pub seconds: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DayDetail {
    pub day: String,
    /// What was read, watched or listened to, longest first.
    pub items: Vec<DayItem>,
    /// Games played (their ids and seconds), longest first.
    pub games: Vec<DayItem>,
    pub tracks: i64,
    /// Titles finished and items added that day.
    pub finished: Vec<String>,
    pub added: i64,
}

pub fn day(conn: &Connection, day: &str) -> AppResult<DayDetail> {
    let rows = |sql: &str| -> AppResult<Vec<DayItem>> {
        Ok(conn.prepare(sql)?.query_map([day], |row| Ok(DayItem { id: row.get(0)?, kind: row.get(1)?, seconds: row.get(2)? }))?.collect::<Result<_, _>>()?)
    };
    Ok(DayDetail {
        day: day.to_string(),
        items: rows("SELECT item_id, kind, seconds FROM activity WHERE day = ?1 AND seconds > 0 ORDER BY seconds DESC LIMIT 30")?,
        games: rows("SELECT game_id, 'play', seconds FROM arcade_activity WHERE day = ?1 AND seconds > 0 ORDER BY seconds DESC LIMIT 30")?,
        tracks: conn.query_row("SELECT count(*) FROM plays WHERE date(played_at, 'localtime') = ?1", [day], |row| row.get(0))?,
        finished: conn
            .prepare("SELECT i.title FROM progress p JOIN items i ON i.id = p.item_id WHERE p.part_id = 0 AND p.completed = 1 AND date(p.updated_at, 'localtime') = ?1 ORDER BY p.updated_at")?
            .query_map([day], |row| row.get(0))?
            .collect::<Result<_, _>>()?,
        added: conn.query_row("SELECT count(*) FROM items WHERE date(added_at, 'localtime') = ?1", [day], |row| row.get(0))?,
    })
}

#[tauri::command]
pub async fn activity_day(state: State<'_, AppState>, day: String) -> AppResult<DayDetail> {
    if day.len() != 10 || !day.bytes().all(|b| b.is_ascii_digit() || b == b'-') {
        return Err(crate::error::AppError::msg("That isn't a day."));
    }
    with_library(&state, move |library| library.db.with(|conn| self::day(conn, &day))).await
}

// ---------------------------------------------------------------------------------------------
// Streaks with their dates

#[derive(Debug, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Run {
    pub days: i64,
    pub start: Option<String>,
    pub end: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Streaks {
    /// Up to today, or yesterday until something is done today.
    pub current: Run,
    pub best: Run,
    /// Whether something was done today (the current run is safe).
    pub today: bool,
    /// The last 7 days, oldest first: whether each had some time.
    pub week: Vec<bool>,
}

/// Runs of days in a row among `days` (day numbers, oldest first): the longest, and the one
/// ending on `today` or the day before.
pub fn runs(days: &[i64], today: i64) -> ((i64, i64, i64), (i64, i64, i64)) {
    let (mut best, mut current) = ((0, 0, 0), (0, 0, 0));
    let mut start = 0;
    for (i, &d) in days.iter().enumerate() {
        if i == 0 || days[i - 1] + 1 != d {
            start = d;
        }
        let length = d - start + 1;
        if length > best.0 {
            best = (length, start, d);
        }
        if d == today || d == today - 1 {
            current = (length, start, d);
        }
    }
    (current, best)
}

pub fn streaks(conn: &Connection) -> AppResult<Streaks> {
    let days: Vec<i64> = conn
        .prepare(&format!("SELECT DISTINCT CAST(julianday(day) AS INTEGER) FROM {ALL} WHERE seconds > 0 ORDER BY 1"))?
        .query_map([], |row| row.get(0))?
        .collect::<Result<_, _>>()?;
    let today: i64 = conn.query_row("SELECT CAST(julianday(date('now', 'localtime')) AS INTEGER)", [], |row| row.get(0))?;
    let ((cd, cs, ce), (bd, bs, be)) = runs(&days, today);
    let date = |n: i64| -> Option<String> { conn.query_row("SELECT date(?1 + 0.5)", [n], |row| row.get(0)).ok() };
    let run = |d: i64, s: i64, e: i64| if d > 0 { Run { days: d, start: date(s), end: date(e) } } else { Run::default() };
    let set: std::collections::HashSet<i64> = days.iter().copied().collect();
    Ok(Streaks { current: run(cd, cs, ce), best: run(bd, bs, be), today: set.contains(&today), week: (0..7).rev().map(|n| set.contains(&(today - n))).collect() })
}

// ---------------------------------------------------------------------------------------------
// Where the time goes

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NamedSeconds {
    pub name: String,
    pub seconds: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConsoleTime {
    pub platform: String,
    pub store: Option<String>,
    pub seconds: i64,
    pub games: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Insights {
    pub streaks: Streaks,
    /// All the time played in Arcade, per console or store.
    pub consoles: Vec<ConsoleTime>,
    /// Time with the library per genre and per category, most first.
    pub genres: Vec<NamedSeconds>,
    pub categories: Vec<NamedSeconds>,
    /// Seconds per weekday, Sunday first (all time).
    pub weekdays: Vec<i64>,
    /// Seconds per hour of the day, from midnight (since hours are kept, D-354).
    pub hours: Vec<i64>,
    pub hours_since: Option<String>,
}

pub fn insights(conn: &Connection) -> AppResult<Insights> {
    let named = |sql: &str| -> AppResult<Vec<NamedSeconds>> { Ok(conn.prepare(sql)?.query_map([], |row| Ok(NamedSeconds { name: row.get(0)?, seconds: row.get(1)? }))?.collect::<Result<_, _>>()?) };
    let mut weekdays = vec![0; 7];
    for row in conn.prepare(&format!("SELECT CAST(strftime('%w', day) AS INTEGER), sum(seconds) FROM {ALL} GROUP BY 1"))?.query_map([], |row| Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)?)))? {
        let (day, seconds) = row?;
        if (0..7).contains(&day) {
            weekdays[day as usize] = seconds;
        }
    }
    let mut hours = vec![0; 24];
    for row in conn.prepare("SELECT hour, sum(seconds) FROM activity_hours GROUP BY hour")?.query_map([], |row| Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)?)))? {
        let (hour, seconds) = row?;
        if (0..24).contains(&hour) {
            hours[hour as usize] = seconds;
        }
    }
    Ok(Insights {
        streaks: streaks(conn)?,
        consoles: conn
            .prepare(
                "SELECT platform, store, sum(play_seconds + extra_seconds) AS s, count(*) FROM arcade_games WHERE hidden = 0 AND play_seconds + extra_seconds > 0 \
                 GROUP BY platform, store ORDER BY s DESC",
            )?
            .query_map([], |row| Ok(ConsoleTime { platform: row.get(0)?, store: row.get(1)?, seconds: row.get(2)?, games: row.get(3)? }))?
            .collect::<Result<_, _>>()?,
        genres: named(
            "SELECT trim(json_extract(i.metadata, '$.genre')) AS g, sum(a.seconds) AS s FROM activity a JOIN items i ON i.id = a.item_id \
             WHERE coalesce(trim(json_extract(i.metadata, '$.genre')), '') <> '' GROUP BY lower(g) ORDER BY s DESC LIMIT 8",
        )?,
        categories: named(
            "SELECT c.name, sum(a.seconds) AS s FROM activity a JOIN items i ON i.id = a.item_id JOIN categories c ON c.id = i.category_id \
             GROUP BY c.id HAVING s > 0 ORDER BY s DESC",
        )?,
        weekdays,
        hours,
        hours_since: conn.query_row("SELECT min(day) FROM activity_hours", [], |row| row.get(0))?,
    })
}

#[tauri::command]
pub async fn profile_insights(state: State<'_, AppState>) -> AppResult<Insights> {
    with_library(&state, |library| library.db.with(|conn| insights(conn))).await
}

// ---------------------------------------------------------------------------------------------
// Started and not finished

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Started {
    pub id: i64,
    pub fraction: f64,
    pub at: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Backlog {
    /// Books, comics, films and series begun and not finished, latest first.
    pub items: Vec<Started>,
    /// Games played and not marked completed, latest first.
    pub games: Vec<Started>,
}

pub fn backlog(conn: &Connection) -> AppResult<Backlog> {
    Ok(Backlog {
        items: conn
            .prepare(
                "SELECT p.item_id, p.fraction, p.updated_at FROM progress p JOIN items i ON i.id = p.item_id JOIN categories c ON c.id = i.category_id \
                 WHERE p.part_id = 0 AND p.completed = 0 AND p.fraction > 0.01 AND p.fraction < 0.98 AND c.handler <> 'audio' \
                 ORDER BY p.updated_at DESC LIMIT 12",
            )?
            .query_map([], |row| Ok(Started { id: row.get(0)?, fraction: row.get(1)?, at: row.get(2)? }))?
            .collect::<Result<_, _>>()?,
        games: conn
            .prepare(
                "SELECT id, 0.0, coalesce(last_played_at, added_at) FROM arcade_games WHERE play_count > 0 AND completed_at IS NULL AND hidden = 0 AND missing = 0 \
                 ORDER BY last_played_at DESC LIMIT 12",
            )?
            .query_map([], |row| Ok(Started { id: row.get(0)?, fraction: row.get(1)?, at: row.get(2)? }))?
            .collect::<Result<_, _>>()?,
    })
}

#[tauri::command]
pub async fn profile_backlog(state: State<'_, AppState>) -> AppResult<Backlog> {
    with_library(&state, |library| library.db.with(|conn| backlog(conn))).await
}

// ---------------------------------------------------------------------------------------------
// What happened lately

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    /// `finished`, `completed`, `started`, `added`, `achievement` or `rated`.
    pub kind: String,
    /// When (UTC, or a local day for `started` and `added`).
    pub at: String,
    pub title: String,
    /// The item or game, when it's one.
    pub id: Option<i64>,
    /// How many were added, or the stars given.
    pub count: i64,
    /// The category (added, finished) or the console (started, completed).
    pub place: Option<String>,
}

pub fn timeline(conn: &Connection, before: Option<&str>, limit: i64) -> AppResult<Vec<Event>> {
    let before = before.unwrap_or("9999");
    let sql = "SELECT kind, at, title, id, count, place FROM ( \
        SELECT 'finished' AS kind, p.updated_at AS at, i.title AS title, i.id AS id, 0 AS count, c.name AS place \
          FROM progress p JOIN items i ON i.id = p.item_id JOIN categories c ON c.id = i.category_id WHERE p.part_id = 0 AND p.completed = 1 \
        UNION ALL SELECT 'completed', completed_at, title, id, 0, platform FROM arcade_games WHERE completed_at IS NOT NULL AND hidden = 0 \
        UNION ALL SELECT 'started', min(a.day) || 'T12:00:00.000Z', g.title, g.id, 0, g.platform FROM arcade_activity a JOIN arcade_games g ON g.id = a.game_id \
          WHERE g.hidden = 0 GROUP BY g.id \
        UNION ALL SELECT 'added', date(i.added_at, 'localtime') || 'T12:00:00.000Z', \
          CASE count(*) WHEN 1 THEN min(i.title) ELSE '' END, CASE count(*) WHEN 1 THEN min(i.id) END, count(*), c.name \
          FROM items i JOIN categories c ON c.id = i.category_id GROUP BY date(i.added_at, 'localtime'), c.id \
        UNION ALL SELECT 'achievement', unlocked_at, key, NULL, 0, NULL FROM achievements \
      ) WHERE at < ?1 ORDER BY at DESC LIMIT ?2";
    let mut events: Vec<Event> = conn
        .prepare(sql)?
        .query_map(params![before, limit.clamp(1, 100)], |row| Ok(Event { kind: row.get(0)?, at: row.get(1)?, title: row.get(2)?, id: row.get(3)?, count: row.get(4)?, place: row.get(5)? }))?
        .collect::<Result<_, _>>()?;
    for event in events.iter_mut().filter(|e| e.kind == "achievement") {
        event.title = crate::year::achievement_title(&event.title).unwrap_or_else(|| event.title.clone());
    }
    Ok(events)
}

#[tauri::command]
pub async fn profile_timeline(state: State<'_, AppState>, before: Option<String>) -> AppResult<Vec<Event>> {
    with_library(&state, move |library| library.db.with(|conn| timeline(conn, before.as_deref(), 30))).await
}

// ---------------------------------------------------------------------------------------------
// This year's goals

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryCount {
    pub key: String,
    pub name: String,
    pub count: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YearProgress {
    pub year: i64,
    /// Things finished this year, in all and per category.
    pub finished: i64,
    pub by_category: Vec<CategoryCount>,
    pub games: i64,
    /// Seconds of each activity this year.
    pub read: i64,
    pub watch: i64,
    pub listen: i64,
    pub play: i64,
}

pub fn year_progress(conn: &Connection, year: i64) -> AppResult<YearProgress> {
    let y = year.to_string();
    let kind = |k: &str| -> AppResult<i64> { Ok(conn.query_row(&format!("SELECT coalesce(sum(seconds), 0) FROM {ALL} WHERE kind = ?1 AND substr(day, 1, 4) = ?2"), params![k, y], |row| row.get(0))?) };
    let by_category: Vec<CategoryCount> = conn
        .prepare(
            "SELECT c.key, c.name, count(*) FROM progress p JOIN items i ON i.id = p.item_id JOIN categories c ON c.id = i.category_id \
             WHERE p.part_id = 0 AND p.completed = 1 AND strftime('%Y', p.updated_at, 'localtime') = ?1 GROUP BY c.id ORDER BY 3 DESC",
        )?
        .query_map([&y], |row| Ok(CategoryCount { key: row.get(0)?, name: row.get(1)?, count: row.get(2)? }))?
        .collect::<Result<_, _>>()?;
    Ok(YearProgress {
        year,
        finished: by_category.iter().map(|c| c.count).sum(),
        by_category,
        games: conn.query_row("SELECT count(*) FROM arcade_games WHERE strftime('%Y', completed_at, 'localtime') = ?1", [&y], |row| row.get(0))?,
        read: kind("read")?,
        watch: kind("watch")?,
        listen: kind("listen")?,
        play: kind("play")?,
    })
}

#[tauri::command]
pub async fn profile_year_progress(state: State<'_, AppState>, year: i64) -> AppResult<YearProgress> {
    with_library(&state, move |library| library.db.with(|conn| year_progress(conn, year))).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    fn book(conn: &Connection, title: &str) -> i64 {
        conn.execute("INSERT INTO items (category_id, title, sort_title, metadata) VALUES ((SELECT id FROM categories WHERE key = 'books'), ?1, ?1, '{\"genre\":\"Sci-fi\"}')", [title]).unwrap();
        conn.last_insert_rowid()
    }

    #[test]
    fn runs_have_their_dates() {
        // Days 1-3 and 10-11; today is 12: the current run is 10-11 (yesterday), the best 1-3.
        assert_eq!(runs(&[1, 2, 3, 10, 11], 12), ((2, 10, 11), (3, 1, 3)));
        assert_eq!(runs(&[1, 2, 3], 12), ((0, 0, 0), (3, 1, 3)), "nothing lately: no current run");
        assert_eq!(runs(&[], 12), ((0, 0, 0), (0, 0, 0)));
    }

    #[test]
    fn a_day_the_insights_the_backlog_and_the_year_add_up() {
        let conn = db::memory();
        let dune = book(&conn, "Dune");
        let emma = book(&conn, "Emma");
        conn.execute("INSERT INTO activity (day, item_id, kind, seconds) VALUES ('2026-03-04', ?1, 'read', 600), ('2026-03-04', ?2, 'read', 1200), ('2026-03-05', ?1, 'read', 60)", [dune, emma]).unwrap();
        conn.execute("INSERT INTO progress (item_id, part_id, fraction, completed, updated_at) VALUES (?1, 0, 1.0, 1, '2026-03-04T15:00:00.000Z'), (?2, 0, 0.4, 0, '2026-03-05T10:00:00.000Z')", [dune, emma]).unwrap();
        let d = day(&conn, "2026-03-04").unwrap();
        assert_eq!(d.items.iter().map(|i| (i.id, i.seconds)).collect::<Vec<_>>(), vec![(emma, 1200), (dune, 600)], "longest first");
        assert_eq!(d.finished, vec!["Dune".to_string()]);
        let i = insights(&conn).unwrap();
        assert_eq!(i.genres[0].name, "Sci-fi");
        assert_eq!(i.genres[0].seconds, 1860);
        assert_eq!(i.weekdays.iter().sum::<i64>(), 1860);
        // 2026-03-04 is a Wednesday.
        assert_eq!(i.weekdays[3], 1800);
        assert_eq!(i.streaks.best.days, 2);
        assert_eq!(i.streaks.best.start.as_deref(), Some("2026-03-04"));
        let b = backlog(&conn).unwrap();
        assert_eq!(b.items.iter().map(|s| s.id).collect::<Vec<_>>(), vec![emma], "begun and not finished");
        let y = year_progress(&conn, 2026).unwrap();
        assert_eq!((y.finished, y.read), (1, 1860));
        assert_eq!(y.by_category[0].key, "books");
        let events = timeline(&conn, None, 30).unwrap();
        assert!(events.iter().any(|e| e.kind == "finished" && e.title == "Dune"));
        assert!(events.iter().any(|e| e.kind == "added" && e.count == 2 && e.place.as_deref() == Some("Books")));
        assert!(timeline(&conn, Some("2000"), 30).unwrap().is_empty(), "nothing before 2000");
    }
}
