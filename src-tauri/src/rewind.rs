//! Digitify Rewind (D-355): a year with the library and Arcade, told as a story at its end. Any year
//! works, with no update needed for the next: December offers the year's (January still offers the
//! last one), and every year with enough in it can be seen from the profile. What it shows is kept
//! (`<config>/profile/rewind/<year>.json`, with copies of its covers), so it can be seen again as it
//! was even after the library changes; until the year is over it's made again each time it's seen.

use std::path::PathBuf;

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};

use crate::error::{AppError, AppResult};
use crate::library::with_library;
use crate::stats::{top_artists_sql, ALL_ACTIVITY as ALL};
use crate::AppState;

/// A year needs at least this many active days, or this much time, for a Rewind.
const ENOUGH_DAYS: i64 = 3;
const ENOUGH_SECONDS: i64 = 3600;

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Entry {
    /// The item's or game's id (none for an artist).
    pub id: Option<i64>,
    pub title: String,
    /// The artist, the console or the category.
    pub place: Option<String>,
    /// Seconds, or plays for a song.
    pub count: i64,
    /// Its cover, kept with the Rewind (a key of its own folder).
    pub cover: Option<String>,
    /// What it is, so its cover keeps its shape: "game" or "item" (none for an artist or a count).
    pub kind: Option<String>,
    /// An item's kind of reader, its category's key, the shape chosen for its cover, and a
    /// photo's own proportions (width ÷ height).
    pub handler: Option<String>,
    pub category: Option<String>,
    pub shape: Option<String>,
    pub aspect: Option<f64>,
    /// A game's console and store, for its box's shape.
    pub platform: Option<String>,
    pub store: Option<String>,
    /// How its cover is framed (D-184): zoomed, moved, or whole (D-347), as the library shows it.
    pub view: Option<crate::library::CoverView>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Rewind {
    pub year: i64,
    /// When it was made (UTC), and whether the year was over then (so it's kept as it is).
    pub made_at: String,
    pub closed: bool,
    /// Seconds of each activity.
    pub read: i64,
    /// Time looking at pictures, counted as reading elsewhere but told apart here.
    #[serde(default)]
    pub pictures: i64,
    pub watch: i64,
    pub listen: i64,
    pub play: i64,
    pub days_active: i64,
    /// The longest run of days in a row, and its first and last day.
    pub streak: i64,
    pub streak_start: Option<String>,
    pub streak_end: Option<String>,
    /// Seconds per month (January first) and per weekday (Sunday first).
    pub months: Vec<i64>,
    pub weekdays: Vec<i64>,
    pub best_day: Option<String>,
    pub best_day_seconds: i64,
    /// The hour with the most time (0-23), where hours were kept.
    pub peak_hour: Option<i64>,
    pub first_day: Option<String>,
    pub top_games: Vec<Entry>,
    pub top_reads: Vec<Entry>,
    pub top_watches: Vec<Entry>,
    pub top_tracks: Vec<Entry>,
    pub top_artists: Vec<Entry>,
    pub tracks_played: i64,
    pub artists: i64,
    pub games_played: i64,
    pub new_games: i64,
    /// Things finished (books, films…) and games completed, with some of their covers.
    pub finished: i64,
    pub finished_list: Vec<Entry>,
    pub completed: Vec<Entry>,
    pub added: i64,
    pub added_by_category: Vec<Entry>,
    /// Achievements reached in the year, by their titles.
    pub achievements: Vec<String>,
    /// All the time of the year before, when it had some.
    pub previous: Option<i64>,
}

impl Rewind {
    pub fn total(&self) -> i64 {
        self.read + self.pictures + self.watch + self.listen + self.play
    }
}

/// Whether a year has enough in it for a Rewind.
fn enough(conn: &Connection, year: i64) -> AppResult<bool> {
    let (days, seconds): (i64, i64) = conn.query_row(
        &format!("SELECT count(DISTINCT day), coalesce(sum(seconds), 0) FROM {ALL} WHERE substr(day, 1, 4) = ?1 AND seconds > 0"),
        [year.to_string()],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    Ok(days >= ENOUGH_DAYS || seconds >= ENOUGH_SECONDS)
}

/// Builds a year's Rewind from the library; the covers are given as the library keeps them (copied
/// beside it by `keep`).
pub fn build(conn: &Connection, year: i64) -> AppResult<Rewind> {
    let y = year.to_string();
    let one = |sql: &str| -> AppResult<i64> { Ok(conn.query_row(sql, [&y], |row| row.get(0))?) };
    let kind = |k: &str| -> AppResult<i64> { Ok(conn.query_row(&format!("SELECT coalesce(sum(seconds), 0) FROM {ALL} WHERE kind = ?1 AND substr(day, 1, 4) = ?2"), params![k, y], |row| row.get(0))?) };
    let entries = |sql: &str| -> AppResult<Vec<Entry>> {
        Ok(conn.prepare(sql)?.query_map([&y], |row| Ok(Entry { id: row.get(0)?, title: row.get(1)?, place: row.get(2)?, count: row.get(3)?, cover: row.get(4)?, ..Default::default() }))?.collect::<Result<_, _>>()?)
    };
    // Days of the year with time, for the streak.
    let days: Vec<i64> = conn
        .prepare(&format!("SELECT DISTINCT CAST(julianday(day) AS INTEGER) FROM {ALL} WHERE substr(day, 1, 4) = ?1 AND seconds > 0 ORDER BY 1"))?
        .query_map([&y], |row| row.get(0))?
        .collect::<Result<_, _>>()?;
    let (_, (streak, start, end)) = crate::insights::runs(&days, i64::MIN / 2);
    let date = |n: i64| -> Option<String> { (streak > 0).then(|| conn.query_row("SELECT date(?1 + 0.5)", [n], |row| row.get(0)).ok()).flatten() };
    let mut months = vec![0; 12];
    for row in conn.prepare(&format!("SELECT CAST(substr(day, 6, 2) AS INTEGER), sum(seconds) FROM {ALL} WHERE substr(day, 1, 4) = ?1 GROUP BY 1"))?.query_map([&y], |row| Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)?)))? {
        let (m, s) = row?;
        if (1..=12).contains(&m) {
            months[(m - 1) as usize] = s;
        }
    }
    let mut weekdays = vec![0; 7];
    for row in conn.prepare(&format!("SELECT CAST(strftime('%w', day) AS INTEGER), sum(seconds) FROM {ALL} WHERE substr(day, 1, 4) = ?1 GROUP BY 1"))?.query_map([&y], |row| Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)?)))? {
        let (d, s) = row?;
        if (0..7).contains(&d) {
            weekdays[d as usize] = s;
        }
    }
    let best: Option<(String, i64)> = conn
        .query_row(&format!("SELECT day, sum(seconds) AS s FROM {ALL} WHERE substr(day, 1, 4) = ?1 GROUP BY day ORDER BY s DESC LIMIT 1"), [&y], |row| Ok((row.get(0)?, row.get(1)?)))
        .ok();
    let peak_hour: Option<i64> = conn.query_row("SELECT hour FROM activity_hours WHERE substr(day, 1, 4) = ?1 GROUP BY hour ORDER BY sum(seconds) DESC LIMIT 1", [&y], |row| row.get(0)).ok();
    let pictures: i64 = conn.query_row(
        "SELECT coalesce(sum(a.seconds), 0) FROM activity a JOIN items i ON i.id = a.item_id JOIN categories c ON c.id = i.category_id \
         WHERE a.kind = 'read' AND c.handler = 'image' AND substr(a.day, 1, 4) = ?1",
        [&y],
        |row| row.get(0),
    )?;
    let top = |kind: &str| -> AppResult<Vec<Entry>> {
        Ok(conn
            .prepare(
                "SELECT i.id, i.title, c.name, sum(a.seconds) AS s, i.cover_key FROM activity a JOIN items i ON i.id = a.item_id JOIN categories c ON c.id = i.category_id \
                 WHERE a.kind = ?2 AND c.handler != 'image' AND substr(a.day, 1, 4) = ?1 GROUP BY i.id HAVING s >= 60 ORDER BY s DESC LIMIT 5",
            )?
            .query_map(params![y, kind], |row| Ok(Entry { id: row.get(0)?, title: row.get(1)?, place: row.get(2)?, count: row.get(3)?, cover: row.get(4)?, ..Default::default() }))?
            .collect::<Result<_, _>>()?)
    };
    let artists: Vec<Entry> = conn
        .prepare(&top_artists_sql("substr(pl.played_at, 1, 4) = ?1", 5))?
        .query_map([&y], |row| Ok(Entry { id: None, title: row.get(0)?, place: None, count: row.get(1)?, cover: None, ..Default::default() }))?
        .collect::<Result<_, _>>()?;
    let previous = conn.query_row(&format!("SELECT coalesce(sum(seconds), 0) FROM {ALL} WHERE substr(day, 1, 4) = ?1"), [(year - 1).to_string()], |row| row.get::<_, i64>(0))?;
    let achievements: Vec<String> = conn
        .prepare("SELECT key FROM achievements WHERE strftime('%Y', unlocked_at, 'localtime') = ?1 ORDER BY unlocked_at")?
        .query_map([&y], |row| row.get::<_, String>(0))?
        .filter_map(|key| key.ok().and_then(|k| crate::year::achievement_title(&k)))
        .collect();
    Ok(Rewind {
        year,
        made_at: conn.query_row("SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now')", [], |row| row.get(0))?,
        closed: false,
        read: kind("read")? - pictures,
        pictures,
        watch: kind("watch")?,
        listen: kind("listen")?,
        play: kind("play")?,
        days_active: days.len() as i64,
        streak,
        streak_start: date(start),
        streak_end: date(end),
        months,
        weekdays,
        best_day_seconds: best.as_ref().map(|b| b.1).unwrap_or(0),
        best_day: best.map(|b| b.0),
        peak_hour,
        first_day: conn.query_row(&format!("SELECT min(day) FROM {ALL} WHERE substr(day, 1, 4) = ?1 AND seconds > 0"), [&y], |row| row.get(0))?,
        top_games: entries(
            "SELECT g.id, g.title, g.platform, sum(a.seconds) AS s, g.cover_key FROM arcade_activity a JOIN arcade_games g ON g.id = a.game_id \
             WHERE substr(a.day, 1, 4) = ?1 GROUP BY g.id HAVING s >= 60 ORDER BY s DESC LIMIT 5",
        )?,
        top_reads: top("read")?,
        top_watches: top("watch")?,
        top_tracks: entries(
            "SELECT i.id, i.title, (SELECT pe.name FROM item_people ip JOIN people pe ON pe.id = ip.person_id WHERE ip.item_id = i.id ORDER BY ip.position LIMIT 1), \
             count(*) AS n, i.cover_key FROM plays pl JOIN parts p ON p.id = pl.part_id JOIN items i ON i.id = p.item_id \
             WHERE substr(pl.played_at, 1, 4) = ?1 GROUP BY i.id ORDER BY n DESC, i.title COLLATE NOCASE LIMIT 5",
        )?,
        top_artists: artists,
        tracks_played: one("SELECT count(*) FROM plays WHERE substr(played_at, 1, 4) = ?1")?,
        artists: one(
            "SELECT count(DISTINCT ip.person_id) FROM plays pl JOIN parts p ON p.id = pl.part_id JOIN item_people ip ON ip.item_id = p.item_id WHERE substr(pl.played_at, 1, 4) = ?1",
        )?,
        games_played: one("SELECT count(DISTINCT game_id) FROM arcade_activity WHERE substr(day, 1, 4) = ?1 AND seconds > 0")?,
        new_games: one("SELECT count(*) FROM (SELECT game_id FROM arcade_activity WHERE seconds > 0 GROUP BY game_id HAVING substr(min(day), 1, 4) = ?1)")?,
        finished: one("SELECT count(*) FROM progress WHERE part_id = 0 AND completed = 1 AND strftime('%Y', updated_at, 'localtime') = ?1")?,
        finished_list: entries(
            "SELECT i.id, i.title, c.name, 0, i.cover_key FROM progress p JOIN items i ON i.id = p.item_id JOIN categories c ON c.id = i.category_id \
             WHERE p.part_id = 0 AND p.completed = 1 AND strftime('%Y', p.updated_at, 'localtime') = ?1 ORDER BY p.updated_at LIMIT 12",
        )?,
        completed: entries(
            "SELECT id, title, platform, 0, cover_key FROM arcade_games WHERE strftime('%Y', completed_at, 'localtime') = ?1 ORDER BY completed_at LIMIT 12",
        )?,
        added: one("SELECT count(*) FROM items WHERE strftime('%Y', added_at, 'localtime') = ?1")?,
        added_by_category: entries(
            "SELECT NULL, c.name, NULL, count(*) AS n, NULL FROM items i JOIN categories c ON c.id = i.category_id \
             WHERE strftime('%Y', i.added_at, 'localtime') = ?1 GROUP BY c.id ORDER BY n DESC",
        )?,
        achievements,
        previous: (previous > 0).then_some(previous),
    })
    .map(|mut rewind| {
        for list in [&mut rewind.top_games, &mut rewind.completed] {
            describe(conn, list, true);
        }
        for list in [&mut rewind.top_reads, &mut rewind.top_watches, &mut rewind.top_tracks, &mut rewind.finished_list] {
            describe(conn, list, false);
        }
        rewind
    })
}

/// What each entry's cover needs to look as the library shows it: its box's shape and its framing.
fn describe(conn: &Connection, list: &mut [Entry], games: bool) {
    for entry in list.iter_mut() {
        let Some(id) = entry.id else { continue };
        if games {
            entry.kind = Some("game".into());
            if let Ok((platform, store, view)) = conn.query_row("SELECT platform, store, cover_view FROM arcade_games WHERE id = ?1", [id], |row| {
                Ok((row.get::<_, Option<String>>(0)?, row.get::<_, Option<String>>(1)?, row.get::<_, Option<String>>(2)?))
            }) {
                entry.platform = platform;
                entry.store = store;
                entry.view = crate::library::CoverView::from_json(view);
            }
        } else {
            entry.kind = Some("item".into());
            let sql = "SELECT CASE WHEN json_extract(i.metadata, '$.kind') IN ('comic', 'manga') THEN 'comic' ELSE c.handler END, c.key,                        coalesce(json_extract(i.metadata, '$.coverShape'), CASE WHEN c.handler = 'image' THEN                          (CASE WHEN json_extract(i.metadata, '$.width') >= 1.2 * json_extract(i.metadata, '$.height') THEN 'landscape'                                WHEN json_extract(i.metadata, '$.height') >= 1.2 * json_extract(i.metadata, '$.width') THEN 'poster' ELSE 'square' END) WHEN json_extract(i.metadata, '$.height') > json_extract(i.metadata, '$.width') THEN 'tall' END),                        CASE WHEN c.handler = 'image' AND json_extract(i.metadata, '$.height') > 0 AND json_extract(i.metadata, '$.width') > 0 THEN                          max(0.4, min(2.6, CAST(json_extract(i.metadata, '$.width') AS REAL) / json_extract(i.metadata, '$.height'))) END,                        json(json_extract(i.metadata, '$.coverView'))                        FROM items i JOIN categories c ON c.id = i.category_id WHERE i.id = ?1";
            if let Ok((handler, category, shape, aspect, view)) = conn.query_row(sql, [id], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?, row.get::<_, Option<String>>(2)?, row.get::<_, Option<f64>>(3)?, row.get::<_, Option<String>>(4)?))
            }) {
                entry.handler = Some(handler);
                entry.category = Some(category);
                entry.shape = shape;
                entry.aspect = aspect;
                entry.view = crate::library::CoverView::from_json(view);
            }
        }
        // A framing is for the cover it was made for.
        if entry.view.as_ref().is_some_and(|v| Some(&v.key) != entry.cover.as_ref()) {
            entry.view = None;
        }
    }
}

fn folder(app: &AppHandle) -> AppResult<PathBuf> {
    Ok(crate::config::config_dir(app)?.join("profile").join("rewind"))
}

fn key_ok(key: &str) -> bool {
    !key.is_empty() && key.len() <= 64 && key.bytes().all(|b| b.is_ascii_alphanumeric())
}

/// A kept cover's file, from `<year>/<key>`.
pub fn cover_file<R: tauri::Runtime>(app: &tauri::AppHandle<R>, cover: &str) -> Option<PathBuf> {
    let (year, key) = cover.split_once('/')?;
    let key = key.split('?').next()?;
    (year.len() == 4 && year.bytes().all(|b| b.is_ascii_digit()) && key_ok(key)).then_some(())?;
    Some(crate::config::config_dir(app).ok()?.join("profile").join("rewind").join(year).join(format!("{key}.jpg")))
}

/// Copies the Rewind's covers beside it (from the library's covers), leaving out any it can't find.
fn keep_covers(rewind: &mut Rewind, covers: &std::path::Path, into: &std::path::Path) {
    let _ = std::fs::create_dir_all(into);
    let lists = [&mut rewind.top_games, &mut rewind.top_reads, &mut rewind.top_watches, &mut rewind.top_tracks, &mut rewind.finished_list, &mut rewind.completed];
    for list in lists {
        for entry in list.iter_mut() {
            entry.cover = entry.cover.take().filter(|key| key_ok(key)).filter(|key| {
                let kept = into.join(format!("{key}.jpg"));
                kept.is_file() || std::fs::copy(covers.join(format!("{key}.jpg")), &kept).is_ok()
            });
        }
    }
}

fn read_saved(dir: &std::path::Path, year: i64) -> Option<Rewind> {
    serde_json::from_str(&std::fs::read_to_string(dir.join(format!("{year}.json"))).ok()?).ok()
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Saved {
    pub year: i64,
    pub closed: bool,
    pub made_at: String,
    pub total: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RewindList {
    /// The year offered now: this one in December, the last one in January (if it had enough).
    pub offer: Option<i64>,
    /// Every year with enough in it, and the ones kept, newest first.
    pub years: Vec<i64>,
    pub saved: Vec<Saved>,
}

fn today(conn: &Connection) -> AppResult<(i64, i64)> {
    Ok(conn.query_row("SELECT CAST(strftime('%Y', 'now', 'localtime') AS INTEGER), CAST(strftime('%m', 'now', 'localtime') AS INTEGER)", [], |row| Ok((row.get(0)?, row.get(1)?)))?)
}

/// The year offered on a day of `year`'s `month`: December's own, or January's last.
pub fn offered(year: i64, month: i64) -> Option<i64> {
    match month {
        12 => Some(year),
        1 => Some(year - 1),
        _ => None,
    }
}

#[tauri::command]
pub async fn rewind_list(app: AppHandle, state: State<'_, AppState>) -> AppResult<RewindList> {
    let dir = folder(&app)?;
    with_library(&state, move |library| {
        library.db.with(|conn| {
            let (year, month) = today(conn)?;
            let mut saved: Vec<Saved> = std::fs::read_dir(&dir)
                .map(|entries| {
                    entries
                        .filter_map(|e| e.ok()?.file_name().to_str()?.strip_suffix(".json")?.parse::<i64>().ok())
                        .filter_map(|y| read_saved(&dir, y))
                        .map(|r| Saved { year: r.year, closed: r.closed, total: r.total(), made_at: r.made_at })
                        .collect()
                })
                .unwrap_or_default();
            saved.sort_by(|a, b| b.year.cmp(&a.year));
            let mut years: Vec<i64> = conn
                .prepare(&format!("SELECT DISTINCT CAST(substr(day, 1, 4) AS INTEGER) FROM {ALL} WHERE seconds > 0 ORDER BY 1 DESC"))?
                .query_map([], |row| row.get(0))?
                .collect::<Result<Vec<i64>, _>>()?
                .into_iter()
                // This year's, from December (or when one was kept).
                .filter(|y| *y < year || (*y == year && month == 12))
                .filter(|y| enough(conn, *y).unwrap_or(false))
                .collect();
            for s in &saved {
                if !years.contains(&s.year) {
                    years.push(s.year);
                }
            }
            years.sort_by(|a, b| b.cmp(a));
            let offer = offered(year, month).filter(|y| years.contains(y));
            Ok(RewindList { offer, years, saved })
        })
    })
    .await
}

/// A year's Rewind: as kept once its year was over, else made now (and kept).
#[tauri::command]
pub async fn rewind_get(app: AppHandle, state: State<'_, AppState>, year: i64) -> AppResult<Rewind> {
    let dir = folder(&app)?;
    if let Some(kept) = read_saved(&dir, year).filter(|r| r.closed) {
        return Ok(kept);
    }
    with_library(&state, move |library| {
        let (mut rewind, this_year) = library.db.with(|conn| {
            let (this_year, _) = today(conn)?;
            if year > this_year || year < 1970 {
                return Err(AppError::msg("There's no Rewind for that year."));
            }
            Ok((build(conn, year)?, this_year))
        })?;
        if rewind.total() == 0 && rewind.added == 0 {
            return Err(AppError::msg(format!("Nothing was recorded in {year}.")));
        }
        rewind.closed = year < this_year;
        keep_covers(&mut rewind, &library.folder.covers_dir(), &dir.join(year.to_string()));
        std::fs::create_dir_all(&dir)?;
        let json = serde_json::to_vec_pretty(&rewind).map_err(|e| AppError::msg(e.to_string()))?;
        std::fs::write(dir.join(format!("{year}.json")), json)?;
        Ok(rewind)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    #[test]
    fn december_offers_this_year_and_january_the_last() {
        assert_eq!(offered(2026, 12), Some(2026));
        assert_eq!(offered(2027, 1), Some(2026));
        assert_eq!(offered(2026, 6), None);
    }

    #[test]
    fn a_year_is_told_from_its_records() {
        let conn = db::memory();
        conn.execute("INSERT INTO items (category_id, title, sort_title, cover_key) VALUES ((SELECT id FROM categories WHERE key = 'books'), 'Dune', 'dune', 'abc123')", []).unwrap();
        conn.execute("UPDATE items SET metadata = json_set(coalesce(metadata, '{}'), '$.coverView', json('{\"zoom\":1.5,\"x\":30,\"y\":40,\"key\":\"abc123\"}')) WHERE title = 'Dune'", []).unwrap();
        conn.execute(
            "INSERT INTO activity (day, item_id, kind, seconds) VALUES ('2025-12-30', 1, 'read', 900), ('2026-03-01', 1, 'read', 1800), ('2026-03-02', 1, 'read', 600), ('2026-03-03', 1, 'read', 60), ('2026-07-04', 1, 'read', 3000)",
            [],
        )
        .unwrap();
        conn.execute("INSERT INTO progress (item_id, part_id, fraction, completed, updated_at) VALUES (1, 0, 1.0, 1, '2026-07-04T15:00:00.000Z')", []).unwrap();
        let r = build(&conn, 2026).unwrap();
        assert_eq!((r.read, r.days_active, r.streak), (5460, 4, 3));
        assert_eq!((r.streak_start.as_deref(), r.streak_end.as_deref()), (Some("2026-03-01"), Some("2026-03-03")));
        assert_eq!(r.months[2], 2460);
        assert_eq!(r.months[6], 3000);
        assert_eq!(r.best_day.as_deref(), Some("2026-07-04"));
        assert_eq!(r.top_reads[0].title, "Dune");
        assert_eq!(r.top_reads[0].cover.as_deref(), Some("abc123"));
        // Its cover keeps its box and its framing.
        assert_eq!(r.top_reads[0].kind.as_deref(), Some("item"));
        assert_eq!(r.top_reads[0].category.as_deref(), Some("books"));
        assert_eq!(r.top_reads[0].view.as_ref().map(|v| (v.zoom, v.x, v.y)), Some((1.5, 30.0, 40.0)));
        assert_eq!((r.finished, r.finished_list.len()), (1, 1));
        assert_eq!(r.previous, Some(900));
        assert_eq!(r.first_day.as_deref(), Some("2026-03-01"));
        assert!(enough(&conn, 2026).unwrap());
        assert!(!enough(&conn, 2025).unwrap(), "one day of 15 minutes isn't enough");
        // Its covers are kept beside it; one it can't find is left out.
        let dir = std::env::temp_dir().join(format!("digitify-rewind-{}", std::process::id()));
        let (covers, into) = (dir.join("covers"), dir.join("2026"));
        std::fs::create_dir_all(&covers).unwrap();
        std::fs::write(covers.join("abc123.jpg"), b"jpeg").unwrap();
        let mut kept = r.clone();
        kept.top_games.push(Entry { title: "Gone".into(), cover: Some("missing1".into()), ..Default::default() });
        keep_covers(&mut kept, &covers, &into);
        assert_eq!(std::fs::read(into.join("abc123.jpg")).unwrap(), b"jpeg");
        assert_eq!(kept.top_games.last().unwrap().cover, None);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
