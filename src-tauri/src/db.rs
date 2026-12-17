//! SQLite connection, schema migrations and whole-database operations (snapshots, restore).

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use rusqlite::Connection;

use crate::error::{AppError, AppResult};

/// SQL: this moment, as the library keeps every time (UTC to the millisecond, as the schema's
/// defaults write it). A literal, for `concat!`.
macro_rules! now {
    () => {
        "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')"
    };
}
pub(crate) use now;

/// Schema migrations in order. `PRAGMA user_version` records how many have been applied.
pub const MIGRATIONS: &[&str] = &[
    include_str!("../migrations/0001_init.sql"),
    include_str!("../migrations/0002_library.sql"),
    include_str!("../migrations/0003_music.sql"),
    include_str!("../migrations/0004_activity.sql"),
    include_str!("../migrations/0005_custom_order.sql"),
    include_str!("../migrations/0006_playlist_once.sql"),
    include_str!("../migrations/0007_videos_tracks.sql"),
    include_str!("../migrations/0008_online.sql"),
    include_str!("../migrations/0009_one_item_per_file.sql"),
    include_str!("../migrations/0010_pictures.sql"),
    include_str!("../migrations/0011_arcade.sql"),
    include_str!("../migrations/0012_arcade_more.sql"),
    include_str!("../migrations/0013_custom_order_collections.sql"),
    include_str!("../migrations/0014_arcade_stores.sql"),
    include_str!("../migrations/0015_fixed_categories.sql"),
    include_str!("../migrations/0016_arcade_activity.sql"),
    include_str!("../migrations/0017_arcade_extra_time.sql"),
    include_str!("../migrations/0018_notes_ratings.sql"),
    include_str!("../migrations/0019_smart_lists.sql"),
    include_str!("../migrations/0020_watched_folders.sql"),
    include_str!("../migrations/0021_later.sql"),
    include_str!("../migrations/0022_achievements.sql"),
    include_str!("../migrations/0023_simplify.sql"),
    include_str!("../migrations/0024_music_playlists.sql"),
    include_str!("../migrations/0025_arcade_consoles.sql"),
    include_str!("../migrations/0026_arcade_cartridges.sql"),
    include_str!("../migrations/0027_arcade_any_emulator.sql"),
    include_str!("../migrations/0028_arcade_ignored.sql"),
    include_str!("../migrations/0029_import_history.sql"),
    include_str!("../migrations/0030_arcade_collections.sql"),
    include_str!("../migrations/0031_completed_no_smart_lists.sql"),
    include_str!("../migrations/0032_arcade_keywords.sql"),
    include_str!("../migrations/0033_no_tags_or_later.sql"),
    include_str!("../migrations/0034_fixed_categories.sql"),
    include_str!("../migrations/0035_books_together.sql"),
    include_str!("../migrations/0036_cover_views.sql"),
    include_str!("../migrations/0037_item_collections.sql"),
    include_str!("../migrations/0038_arcade_icons.sql"),
    include_str!("../migrations/0039_history_everything.sql"),
    include_str!("../migrations/0040_arcade_screenshots.sql"),
    include_str!("../migrations/0041_game_media.sql"),
    include_str!("../migrations/0042_category_order.sql"),
    include_str!("../migrations/0043_game_media_names.sql"),
    include_str!("../migrations/0044_game_media_sources.sql"),
    include_str!("../migrations/0045_watched_folders_paused.sql"),
    include_str!("../migrations/0046_track_lyrics.sql"),
    include_str!("../migrations/0047_game_media_links.sql"),
    include_str!("../migrations/0048_game_media_by_source.sql"),
    include_str!("../migrations/0049_game_media_legacy.sql"),
    include_str!("../migrations/0050_watched_folders_by_category.sql"),
    include_str!("../migrations/0051_game_media_titles.sql"),
    include_str!("../migrations/0052_track_lyrics_lrclib.sql"),
    include_str!("../migrations/0053_activity_hours.sql"),
];

pub struct Database {
    path: PathBuf,
    conn: Mutex<Connection>,
}

impl Database {
    /// Opens (creating if needed) and migrates the database. Before an existing library is
    /// upgraded to a newer schema, a copy is saved in `backups`.
    pub fn open(path: &Path, backups: &Path) -> AppResult<Self> {
        let mut conn = connect(path)?;
        migrate(&mut conn, backups)?;
        Ok(Self { path: path.to_path_buf(), conn: Mutex::new(conn) })
    }

    /// Runs `f` with exclusive access to the connection.
    pub fn with<T>(&self, f: impl FnOnce(&mut Connection) -> AppResult<T>) -> AppResult<T> {
        let mut conn = self.conn.lock().map_err(|_| AppError::msg("database lock poisoned"))?;
        f(&mut conn)
    }

    /// Writes a consistent copy of the live database to `target` (safe while in use).
    pub fn snapshot(&self, target: &Path) -> AppResult<()> {
        self.with(|conn| snapshot(conn, target))
    }

    /// Replaces the database with `source` (a validated backup), then reopens and migrates it.
    pub fn replace_with(&self, source: &Path, backups: &Path) -> AppResult<()> {
        let mut conn = self.conn.lock().map_err(|_| AppError::msg("database lock poisoned"))?;
        let staged = self.path.with_extension("db.restoring");
        fs::copy(source, &staged)?;
        let current = std::mem::replace(&mut *conn, Connection::open_in_memory()?);
        if let Err((current, e)) = current.close() {
            *conn = current;
            let _ = fs::remove_file(&staged);
            return Err(e.into());
        }
        for suffix in ["-wal", "-shm"] {
            let _ = fs::remove_file(PathBuf::from(format!("{}{suffix}", self.path.display())));
        }
        let reopened = fs::rename(&staged, &self.path).map_err(AppError::from).and_then(|_| {
            let mut fresh = connect(&self.path)?;
            migrate(&mut fresh, backups)?;
            Ok(fresh)
        });
        match reopened {
            Ok(fresh) => {
                *conn = fresh;
                Ok(())
            }
            Err(e) => {
                let _ = fs::remove_file(&staged);
                *conn = connect(&self.path)?;
                Err(e)
            }
        }
    }
}

fn connect(path: &Path) -> AppResult<Connection> {
    let conn = Connection::open(path)?;
    conn.pragma_update_and_check(None, "journal_mode", "WAL", |row| row.get::<_, String>(0))?;
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    conn.busy_timeout(Duration::from_secs(5))?;
    Ok(conn)
}

/// A fresh, fully migrated in-memory library for unit tests.
#[cfg(test)]
pub fn memory() -> Connection {
    let conn = Connection::open_in_memory().expect("in-memory database");
    conn.pragma_update(None, "foreign_keys", "ON").expect("foreign keys");
    for (index, sql) in MIGRATIONS.iter().enumerate() {
        conn.execute_batch(sql).expect("migration");
        crate::reshape::after(&conn, index as i64 + 1).expect("migration");
    }
    conn
}

fn snapshot(conn: &Connection, target: &Path) -> AppResult<()> {
    if target.exists() {
        return Err(AppError::msg(format!("{} already exists", target.display())));
    }
    conn.execute("VACUUM INTO ?1", [target.to_string_lossy()])?;
    Ok(())
}

/// Local time as `YYYYMMDD-HHMMSS`, for backup file names.
pub fn timestamp(conn: &Connection) -> AppResult<String> {
    Ok(conn.query_row("SELECT strftime('%Y%m%d-%H%M%S', 'now', 'localtime')", [], |row| row.get(0))?)
}

fn migrate(conn: &mut Connection, backups: &Path) -> AppResult<()> {
    let applied: i64 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;
    if applied > MIGRATIONS.len() as i64 {
        return Err(AppError::msg(
            "This library was saved by a newer version of Digitify. Please update Digitify to open it.",
        ));
    }
    if applied > 0 && applied < MIGRATIONS.len() as i64 {
        fs::create_dir_all(backups)?;
        let target = backups.join(format!("library-{}-before-upgrade.db", timestamp(conn)?));
        snapshot(conn, &target)?;
        log::info!("saved {} before upgrading the library schema", target.display());
    }
    for (index, sql) in MIGRATIONS.iter().enumerate().skip(applied.max(0) as usize) {
        let version = index as i64 + 1;
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        crate::reshape::after(&tx, version)?;
        tx.pragma_update(None, "user_version", version)?;
        tx.commit()?;
        log::info!("applied database migration {version}");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// D-174: a category made in an early version goes on the way to schema 34, with what it held;
    /// the fixed categories and their items stay.
    #[test]
    fn categories_made_in_early_versions_go() {
        let conn = Connection::open_in_memory().unwrap();
        conn.pragma_update(None, "foreign_keys", "ON").unwrap();
        for (index, sql) in MIGRATIONS[..33].iter().enumerate() {
            conn.execute_batch(sql).unwrap();
            crate::reshape::after(&conn, index as i64 + 1).unwrap();
        }
        conn.execute("INSERT INTO categories (key, name, icon, handler, sort_order, is_builtin, settings) VALUES ('recipes', 'Recipes', 'book', 'book', 20, 0, '{}')", []).unwrap();
        let custom = conn.last_insert_rowid();
        conn.execute("INSERT INTO collections (category_id, name, sort_name) VALUES (?1, 'Desserts', 'desserts')", [custom]).unwrap();
        for (category, title) in [(custom, "Pancakes"), (conn.query_row("SELECT id FROM categories WHERE key = 'books'", [], |r| r.get(0)).unwrap(), "A Book")] {
            conn.execute("INSERT INTO items (category_id, title, sort_title) VALUES (?1, ?2, ?2)", rusqlite::params![category, title]).unwrap();
            let item = conn.last_insert_rowid();
            conn.execute("INSERT INTO versions (item_id, kind, format, is_primary) VALUES (?1, 'digital', 'pdf', 1)", [item]).unwrap();
            let version = conn.last_insert_rowid();
            conn.execute("INSERT INTO files (version_id, position, path, storage, size, status) VALUES (?1, 0, ?2, 'referenced', 1, 'ok')", rusqlite::params![version, format!("C:/{title}.pdf")]).unwrap();
            crate::library::reindex_before_d185(&conn, item).unwrap();
        }
        let builtin: i64 = conn.query_row("SELECT count(*) FROM categories WHERE is_builtin = 1", [], |r| r.get(0)).unwrap();

        conn.execute_batch(MIGRATIONS[33]).unwrap();
        crate::reshape::after(&conn, 34).unwrap();
        let count = |sql: &str| conn.query_row(sql, [], |r| r.get::<_, i64>(0)).unwrap();
        assert_eq!(count("SELECT count(*) FROM categories WHERE is_builtin = 0"), 0);
        assert_eq!(count("SELECT count(*) FROM categories"), builtin);
        assert_eq!(count("SELECT count(*) FROM items"), 1, "only the book is left");
        assert_eq!(count("SELECT count(*) FROM files"), 1);
        assert_eq!(count("SELECT count(*) FROM collections"), 0);
        assert_eq!(count("SELECT count(*) FROM items_fts WHERE items_fts MATCH 'Pancakes'"), 0);
        assert_eq!(count("SELECT count(*) FROM items_fts WHERE items_fts MATCH 'Book'"), 1);
    }

    /// D-307: the watched folders already there stay as they were (id, category, paused, last
    /// look); then the same folder can be watched for another category, not twice for one.
    #[test]
    fn watched_folders_stay_and_can_be_watched_for_another_category() {
        let conn = Connection::open_in_memory().unwrap();
        conn.pragma_update(None, "foreign_keys", "ON").unwrap();
        let at = MIGRATIONS.iter().position(|m| m.contains("watched_folders_new")).unwrap();
        for (index, sql) in MIGRATIONS[..at].iter().enumerate() {
            conn.execute_batch(sql).unwrap();
            crate::reshape::after(&conn, index as i64 + 1).unwrap();
        }
        let id = |key: &str| -> i64 { conn.query_row("SELECT id FROM categories WHERE key = ?1", [key], |r| r.get(0)).unwrap() };
        conn.execute("INSERT INTO watched_folders (id, path, category_id, enabled, looked_at) VALUES (7, 'C:\\Shots', ?1, 0, '2026-12-01')", [id("pictures")]).unwrap();
        conn.execute("INSERT INTO watched_folders (id, path, category_id) VALUES (9, 'C:\\Downloads', ?1)", [id("videos")]).unwrap();
        for (index, sql) in MIGRATIONS[at..].iter().enumerate() {
            conn.execute_batch(sql).unwrap();
            crate::reshape::after(&conn, (at + index) as i64 + 1).unwrap();
        }
        let rows: Vec<(i64, String, i64, bool, Option<String>)> = conn
            .prepare("SELECT id, path, category_id, enabled, looked_at FROM watched_folders ORDER BY id")
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(rows, vec![(7, "C:\\Shots".into(), id("pictures"), false, Some("2026-12-01".into())), (9, "C:\\Downloads".into(), id("videos"), true, None)]);
        conn.execute("INSERT INTO watched_folders (path, category_id) VALUES ('C:\\Shots', ?1)", [id("videos")]).unwrap();
        assert!(conn.execute("INSERT INTO watched_folders (path, category_id) VALUES ('C:\\Shots', ?1)", [id("pictures")]).is_err());
    }

    /// D-185: an item's collection moves to the new table (where it can have several), and online
    /// media leaves the collections and playlists it was in.
    #[test]
    fn collections_get_their_own_table_without_online_media() {
        let conn = Connection::open_in_memory().unwrap();
        conn.pragma_update(None, "foreign_keys", "ON").unwrap();
        for (index, sql) in MIGRATIONS[..36].iter().enumerate() {
            conn.execute_batch(sql).unwrap();
            crate::reshape::after(&conn, index as i64 + 1).unwrap();
        }
        let videos: i64 = conn.query_row("SELECT id FROM categories WHERE key = 'videos'", [], |r| r.get(0)).unwrap();
        conn.execute("INSERT INTO collections (id, category_id, name, sort_name) VALUES (7, ?1, 'Trips', 'trips')", [videos]).unwrap();
        for (id, title) in [(1, "Mine"), (2, "A link"), (3, "Loose")] {
            conn.execute("INSERT INTO items (id, category_id, title, sort_title, collection_id) VALUES (?1, ?2, ?3, ?3, CASE WHEN ?1 < 3 THEN 7 END)", rusqlite::params![id, videos, title]).unwrap();
        }
        conn.execute("INSERT INTO online_sources (item_id, provider, service, kind, external_id, url) VALUES (2, 'youtube', 'YouTube', 'video', 'x', 'https://example.com')", []).unwrap();
        conn.execute("INSERT INTO parts (id, item_id, kind, number) VALUES (20, 2, 'track', 1)", []).unwrap();
        conn.execute("INSERT INTO playlists (id, name) VALUES (1, 'Mix')", []).unwrap();
        conn.execute("INSERT INTO playlist_tracks (playlist_id, part_id, position) VALUES (1, 20, 1)", []).unwrap();

        conn.execute_batch(MIGRATIONS[36]).unwrap();
        crate::reshape::after(&conn, 37).unwrap();
        let members: Vec<(i64, i64)> = conn
            .prepare("SELECT item_id, collection_id FROM item_collections ORDER BY item_id")
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(members, [(1, 7)], "the item of one's own keeps its collection; the online one leaves it");
        let count = |sql: &str| conn.query_row(sql, [], |r| r.get::<_, i64>(0)).unwrap();
        assert_eq!(count("SELECT count(*) FROM items WHERE collection_id IS NOT NULL"), 0);
        assert_eq!(count("SELECT count(*) FROM playlist_tracks"), 0, "online media leaves playlists too");
    }

    /// D-293: the Xbox Game Bar and the emulators leave Game media; what they brought stays with
    /// its game, as files linked one by one, and the files and folders themselves aren't touched.
    #[test]
    fn game_bar_and_emulators_leave_their_files_linked() {
        let conn = Connection::open_in_memory().unwrap();
        conn.pragma_update(None, "foreign_keys", "ON").unwrap();
        for (index, sql) in MIGRATIONS[..46].iter().enumerate() {
            conn.execute_batch(sql).unwrap();
            crate::reshape::after(&conn, index as i64 + 1).unwrap();
        }
        conn.execute("INSERT INTO arcade_games (id, path, platform, title, sort_title) VALUES (1, '/f.exe', 'pc', 'Fortnite', 'fortnite')", []).unwrap();
        let videos: i64 = conn.query_row("SELECT id FROM categories WHERE key = 'videos'", [], |r| r.get(0)).unwrap();
        for (id, path, source, game) in [(1, "C:/cap/a.mp4", "gamebar", Some(1)), (2, "C:/dolphin/b.png", "emulators", Some(1)), (3, "C:/medal/c.mp4", "medal", Some(1)), (4, "C:/medal/d.mp4", "medal", None), (5, "C:/lib/e.mp4", "library", Some(1))] {
            conn.execute("INSERT INTO items (id, category_id, title, sort_title) VALUES (?1, ?2, 'x', 'x')", rusqlite::params![id, videos]).unwrap();
            conn.execute("INSERT INTO game_media (path, game_id, item_id, source, kind) VALUES (?1, ?2, ?3, ?4, 'video')", rusqlite::params![path, game, id, source]).unwrap();
        }
        for key in ["medal", "gamebar", "steam", "emulators"] {
            conn.execute("INSERT INTO game_media_sources (key, enabled) VALUES (?1, 1)", [key]).unwrap();
        }
        conn.execute("INSERT INTO game_media_source_folders (key, path) VALUES ('emulators', 'C:/dolphin')", []).unwrap();

        conn.execute_batch(MIGRATIONS[46]).unwrap();
        crate::reshape::after(&conn, 47).unwrap();
        let rows: Vec<(i64, String, Option<i64>, bool)> = conn
            .prepare("SELECT item_id, source, game_id, pinned FROM game_media ORDER BY item_id")
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(
            rows,
            [(1, "added".into(), Some(1), true), (2, "added".into(), Some(1), true), (3, "medal".into(), Some(1), false), (4, "medal".into(), None, false), (5, "library".into(), Some(1), true)],
            "every file stays with its game; the two sources' as files linked one by one"
        );
        let sources: Vec<String> = conn.prepare("SELECT key FROM game_media_sources ORDER BY key").unwrap().query_map([], |r| r.get(0)).unwrap().collect::<Result<_, _>>().unwrap();
        assert_eq!(sources, ["medal", "steam"]);
        let table: i64 = conn.query_row("SELECT count(*) FROM sqlite_master WHERE name = 'game_media_source_folders'", [], |r| r.get(0)).unwrap();
        assert_eq!(table, 0);
    }
}
