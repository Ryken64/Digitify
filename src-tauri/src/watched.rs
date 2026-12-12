//! Watched folders (D-060): folders Digitify keeps an eye on; what's new in one is imported by
//! itself into the category chosen for it, left where it is. Checked a little after start and
//! then every two minutes; a file still being written (changed in the last minute) waits for the
//! next look.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime};

use rusqlite::params;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use crate::error::{AppError, AppResult};
use crate::import::{ImportMode, ImportRequest};
use crate::library::with_library;
use crate::AppState;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchedFolder {
    pub id: i64,
    pub path: String,
    pub category: String,
    /// The folder isn't there right now (a drive unplugged).
    pub missing: bool,
    /// Looked at every two minutes (else paused, D-285).
    pub enabled: bool,
    /// When it was last looked at.
    pub looked_at: Option<String>,
    /// How many files in the library are from it.
    pub files: i64,
}

/// Files already handed to the importer this session (path, category, size, modified), so a file the
/// importer skipped (a duplicate, an unsupported kind) isn't read again every two minutes.
static TRIED: Mutex<Option<HashSet<(String, String, u64, u64)>>> = Mutex::new(None);

#[tauri::command]
pub async fn watched_list(state: State<'_, AppState>) -> AppResult<Vec<WatchedFolder>> {
    with_library(&state, |library| {
        library.db.with(|conn| {
            let folders: Vec<(i64, String, String, bool, Option<String>)> = conn
                .prepare("SELECT w.id, w.path, c.key, w.enabled, w.looked_at FROM watched_folders w JOIN categories c ON c.id = w.category_id ORDER BY w.path, c.sort_order, c.id")?
                .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)))?
                .collect::<Result<_, _>>()?;
            // Its files: those inside it, as this system writes the folder (D-280), never a
            // neighbour whose name starts the same; Windows paths in any letter case; in its own
            // category (the same folder can be watched for another, D-307).
            let mut count = conn.prepare(
                "SELECT count(*) FROM files f JOIN versions v ON v.id = f.version_id JOIN items i ON i.id = v.item_id \
                 WHERE i.category_id = (SELECT id FROM categories WHERE key = ?3) \
                 AND (CASE WHEN ?2 THEN lower(substr(f.path, 1, length(?1))) ELSE substr(f.path, 1, length(?1)) END) = ?1",
            )?;
            let mut rows = Vec::with_capacity(folders.len());
            for (id, stored, category, enabled, looked_at) in folders {
                let path = crate::files::native(&stored);
                let mut prefix = path.clone();
                if !prefix.ends_with(std::path::MAIN_SEPARATOR) {
                    prefix.push(std::path::MAIN_SEPARATOR);
                }
                if cfg!(windows) {
                    // As SQLite lowers it: ASCII letters only.
                    prefix = prefix.to_ascii_lowercase();
                }
                let files: i64 = count.query_row(params![prefix, cfg!(windows), category], |row| row.get(0))?;
                rows.push(WatchedFolder { id, missing: !Path::new(&path).is_dir(), path, category, enabled, looked_at, files });
            }
            Ok(rows)
        })
    })
    .await
}

#[tauri::command]
pub async fn watched_add(app: AppHandle, state: State<'_, AppState>, path: String, category: String) -> AppResult<()> {
    let path = crate::files::native(&path);
    if !Path::new(&path).is_dir() {
        return Err(AppError::msg("That folder isn't there."));
    }
    with_library(&state, move |library| {
        library.db.with(|conn| {
            conn.execute(
                "INSERT INTO watched_folders (path, category_id) VALUES (?1, (SELECT id FROM categories WHERE key = ?2)) \
                 ON CONFLICT(path, category_id) DO UPDATE SET enabled = 1",
                params![path, category],
            )?;
            Ok(())
        })
    })
    .await?;
    // A first look right away.
    std::thread::spawn(move || {
        let _ = look(&app);
    });
    Ok(())
}

/// A watched folder paused or watched again (D-285): paused, it's kept but not looked at; watched
/// again, it's looked at right away.
#[tauri::command]
pub async fn watched_set_enabled(app: AppHandle, state: State<'_, AppState>, id: i64, enabled: bool) -> AppResult<()> {
    with_library(&state, move |library| {
        library.db.with(|conn| {
            conn.execute("UPDATE watched_folders SET enabled = ?2 WHERE id = ?1", params![id, enabled])?;
            Ok(())
        })
    })
    .await?;
    if enabled {
        std::thread::spawn(move || {
            let _ = look(&app);
        });
    }
    Ok(())
}

/// Files the importer skipped are tried again at the next look (D-183): when asked to look now
/// (Look now, Library's Refresh).
fn forget_tried() {
    if let Ok(mut tried) = TRIED.lock() {
        *tried = None;
    }
}

/// Stops watching a folder; what was imported from it stays.
#[tauri::command]
pub async fn watched_remove(state: State<'_, AppState>, id: i64) -> AppResult<()> {
    with_library(&state, move |library| {
        library.db.with(|conn| {
            conn.execute("DELETE FROM watched_folders WHERE id = ?1", [id])?;
            Ok(())
        })
    })
    .await
}

/// Files under `dir` (folders inside it too), skipping hidden ones.
fn files_under(dir: &Path, out: &mut Vec<PathBuf>, depth: usize) {
    if depth > 12 {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.filter_map(Result::ok) {
        let name = entry.file_name();
        if name.to_string_lossy().starts_with('.') {
            continue;
        }
        let path = entry.path();
        match entry.file_type() {
            Ok(t) if t.is_dir() => files_under(&path, out, depth + 1),
            Ok(t) if t.is_file() => out.push(path),
            _ => {}
        }
    }
}

/// One look at every watched folder: new files go to the importer, one job per folder.
pub fn look(app: &AppHandle) -> AppResult<usize> {
    look_in(app, None)
}

/// One look at the watched folders of a category (all of them without one), as Library's Refresh
/// asks (D-216), files skipped before tried again.
pub fn look_again(app: &AppHandle, category: Option<&str>) -> AppResult<usize> {
    forget_tried();
    look_in(app, category)
}

fn look_in(app: &AppHandle, only: Option<&str>) -> AppResult<usize> {
    let state = app.state::<AppState>();
    let library = state.library()?;
    let folders: Vec<(String, String)> = library.db.with(|conn| {
        let rows = conn
            .prepare("SELECT w.path, c.key FROM watched_folders w JOIN categories c ON c.id = w.category_id WHERE w.enabled = 1 AND (?1 IS NULL OR c.key = ?1)")?
            .query_map([only], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect::<Result<_, _>>()?;
        Ok(rows)
    })?;
    let mut handed = 0;
    for (folder, category) in folders {
        let root = Path::new(&folder);
        if !root.is_dir() {
            continue;
        }
        let mut files = Vec::new();
        files_under(root, &mut files, 0);
        library.db.with(|conn| {
            conn.execute(
                concat!("UPDATE watched_folders SET looked_at = ", crate::db::now!(), " WHERE path = ?1 AND category_id = (SELECT id FROM categories WHERE key = ?2)"),
                [&folder, &category],
            )?;
            Ok(())
        })?;
        let known: HashSet<String> = library.db.with(|conn| {
            let prefix = format!("{}%", folder.replace('%', "\\%").replace('_', "\\_"));
            let rows = conn
                .prepare("SELECT path FROM files WHERE path LIKE ?1 ESCAPE '\\'")?
                .query_map([prefix], |row| row.get(0))?
                .collect::<Result<_, _>>()?;
            Ok(rows)
        })?;
        let now = SystemTime::now();
        let mut fresh = Vec::new();
        let mut tried = TRIED.lock().map_err(|_| AppError::msg("watched folders are busy"))?;
        let tried = tried.get_or_insert_with(HashSet::new);
        for file in files {
            let text = file.display().to_string();
            if known.contains(&text) {
                continue;
            }
            let Ok(meta) = file.metadata() else { continue };
            let modified = meta.modified().unwrap_or(now);
            // Still being written (a download, a copy): next time.
            if now.duration_since(modified).unwrap_or_default() < Duration::from_secs(60) {
                continue;
            }
            let stamp = modified.duration_since(SystemTime::UNIX_EPOCH).map_or(0, |d| d.as_secs());
            if !tried.insert((text.clone(), category.clone(), meta.len(), stamp)) {
                continue;
            }
            fresh.push(text);
        }
        if fresh.is_empty() {
            continue;
        }
        handed += fresh.len();
        log::info!("watched folder {folder}: {} new files for {category}", fresh.len());
        crate::import::start(app.clone(), library.clone(), ImportRequest { paths: fresh, mode: ImportMode::Reference, category: Some(category), watched: true, films: None, collection: None })?;
    }
    Ok(handed)
}

/// Looks now (Settings' "Look now").
#[tauri::command]
pub async fn watched_look_now(app: AppHandle) -> AppResult<usize> {
    forget_tried();
    crate::library::blocking(move || look(&app)).await
}

pub fn watch(app: AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(30));
        loop {
            if let Err(e) = look(&app) {
                log::warn!("watched folders: {e}");
            }
            std::thread::sleep(Duration::from_secs(120));
        }
    });
}
