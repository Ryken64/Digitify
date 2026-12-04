//! Copies named after their titles (D-195). With the library's switch on, a copy in the library
//! folder takes its item's title as its name, so the folder reads as the app does:
//!
//! - one file (and its companions, such as `Film.en.srt` beside `Film.mkv`): the files are renamed,
//!   their extensions and endings kept;
//! - several files in a folder of their own (a series, a book made from pictures): the folder is;
//! - anything else (files shared with other items, or missing) is left as it is.
//!
//! Only the name changes, never what is inside, and only for copies in the library folder: a file
//! Digitify only points to is the user's own, wherever it is (D-009). A file that can't be renamed
//! now (in use while it plays) keeps its name until the next try, when Digitify opens.

use std::path::{Component, Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::files::safe_name;
use crate::library::with_library;
use crate::{AppState, Library};

const KEY: &str = "copiesFollowTitles";

/// What renaming every copy did.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    /// Items whose copies (or folder) took their title.
    pub renamed: usize,
    /// Items whose copies couldn't be renamed now, mostly as they were in use.
    pub in_use: usize,
}

/// Whether copies follow their titles (off unless turned on).
pub fn enabled(conn: &Connection) -> AppResult<bool> {
    let value: Option<String> = conn.query_row("SELECT value FROM settings WHERE key = ?1", [KEY], |row| row.get(0)).optional()?;
    Ok(value.as_deref() == Some("true"))
}

fn set_enabled(conn: &Connection, on: bool) -> AppResult<()> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![KEY, if on { "true" } else { "false" }],
    )?;
    Ok(())
}

/// The renames that bring an item's copies in step with its title, and the stored paths after.
#[derive(Debug, Default, PartialEq)]
struct Plan {
    moves: Vec<(PathBuf, PathBuf)>,
    paths: Vec<(i64, String)>,
}

/// Two paths naming the same file (Windows' names ignore case, so `song.mp3` is `Song.mp3`).
fn same(a: &Path, b: &Path) -> bool {
    if cfg!(windows) {
        a.to_string_lossy().to_lowercase() == b.to_string_lossy().to_lowercase()
    } else {
        a == b
    }
}

/// `name`, `name (2)`, `name (3)`… : the first that is free, or already the item's own.
fn numbered(name: &str, n: usize) -> String {
    if n == 1 {
        name.to_string()
    } else {
        format!("{name} ({n})")
    }
}

fn stored(root: &Path, path: &Path) -> String {
    path.strip_prefix(root).unwrap_or(path).display().to_string()
}

fn plan(conn: &Connection, root: &Path, item: i64) -> AppResult<Plan> {
    let Some(title) = conn.query_row("SELECT title FROM items WHERE id = ?1", [item], |row| row.get::<_, String>(0)).optional()? else {
        return Ok(Plan::default());
    };
    let files: Vec<(i64, String, String)> = conn
        .prepare(
            "SELECT f.id, f.path, f.status FROM files f JOIN versions v ON v.id = f.version_id \
             WHERE v.item_id = ?1 AND f.storage = 'managed' ORDER BY v.id, f.position, f.id",
        )?
        .query_map([item], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
        .collect::<Result<_, _>>()?;
    // Nothing of its own, or a copy missing: left as it is.
    if files.is_empty() || files.iter().any(|(_, _, status)| status != "ok") {
        return Ok(Plan::default());
    }
    let name = safe_name(&title);
    let full: Vec<(i64, PathBuf)> = files.iter().map(|(id, path, _)| (*id, root.join(path))).collect();
    let main = &full[0].1;
    let (Some(dir), Some(stem)) = (main.parent(), main.file_stem().map(|s| s.to_string_lossy().into_owned())) else {
        return Ok(Plan::default());
    };
    // One file and its companions, all beside it and named as it is: they're renamed.
    let endings: Option<Vec<(i64, &PathBuf, String)>> = full
        .iter()
        .map(|(id, path)| {
            let file = path.file_name()?.to_string_lossy().into_owned();
            let ending = file.strip_prefix(stem.as_str())?;
            (path.parent() == Some(dir) && (ending.is_empty() || ending.starts_with('.'))).then(|| (*id, path, ending.to_string()))
        })
        .collect();
    if let Some(endings) = endings {
        for n in 1..1000 {
            let candidate = numbered(&name, n);
            if candidate == stem {
                return Ok(Plan::default());
            }
            let targets: Vec<PathBuf> = endings.iter().map(|(_, _, ending)| dir.join(format!("{candidate}{ending}"))).collect();
            if endings.iter().zip(&targets).all(|((_, from, _), to)| !to.exists() || same(from, to)) {
                return Ok(Plan {
                    moves: endings.iter().zip(&targets).map(|((_, from, _), to)| ((*from).clone(), to.clone())).collect(),
                    paths: endings.iter().zip(&targets).map(|((id, _, _), to)| (*id, stored(root, to))).collect(),
                });
            }
        }
        return Ok(Plan::default());
    }
    // Several files: the folder they share under their category's (media/<category>/<folder>/…),
    // when it holds nothing of another item's.
    let relative: Vec<Vec<Component>> = full.iter().map(|(_, p)| p.strip_prefix(root).unwrap_or(p).components().collect()).collect();
    let folder: Vec<Component> = relative[0].iter().take(3).copied().collect();
    if folder.len() < 3 || relative.iter().any(|parts| parts.len() < 4 || parts[..3] != folder[..]) {
        return Ok(Plan::default());
    }
    let folder_path: PathBuf = folder.iter().collect();
    let prefix = format!("{}{}", folder_path.display(), std::path::MAIN_SEPARATOR);
    let shared: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM files f JOIN versions v ON v.id = f.version_id \
         WHERE f.storage = 'managed' AND v.item_id <> ?1 AND substr(f.path, 1, length(?2)) = ?2)",
        params![item, prefix],
        |row| row.get(0),
    )?;
    let from = root.join(&folder_path);
    let (Some(parent), Some(current)) = (from.parent(), from.file_name().map(|n| n.to_string_lossy().into_owned())) else {
        return Ok(Plan::default());
    };
    if shared {
        return Ok(Plan::default());
    }
    for n in 1..1000 {
        let candidate = numbered(&name, n);
        if candidate == current {
            return Ok(Plan::default());
        }
        let to = parent.join(&candidate);
        if !to.exists() || same(&from, &to) {
            let paths = full.iter().map(|(id, path)| (*id, stored(root, &to.join(path.strip_prefix(&from).unwrap_or(path))))).collect();
            return Ok(Plan { moves: vec![(from, to)], paths });
        }
    }
    Ok(Plan::default())
}

/// Brings one item's copies in step with its title: `Ok(true)` when something was renamed. A file
/// that can't be renamed (in use) leaves everything as it was, and is an error.
pub fn follow(library: &Library, item: i64) -> AppResult<bool> {
    let root = library.folder.root.clone();
    let plan = library.db.with(|conn| plan(conn, &root, item))?;
    if plan.moves.is_empty() {
        return Ok(false);
    }
    let undo = |done: &[(PathBuf, PathBuf)]| {
        for (from, to) in done.iter().rev() {
            let _ = std::fs::rename(to, from);
        }
    };
    for (index, (from, to)) in plan.moves.iter().enumerate() {
        if let Err(e) = std::fs::rename(from, to) {
            undo(&plan.moves[..index]);
            return Err(AppError::msg(format!("could not rename {}: {e}", from.display())));
        }
    }
    let saved = library.db.with(|conn| {
        let tx = conn.transaction()?;
        for (id, path) in &plan.paths {
            tx.execute("UPDATE files SET path = ?2 WHERE id = ?1", params![id, path])?;
        }
        tx.commit()?;
        Ok(())
    });
    if let Err(e) = saved {
        undo(&plan.moves);
        return Err(e);
    }
    Ok(true)
}

/// Brings every copy in step, when the switch is on (as Digitify opens, after an import).
pub fn follow_all(library: &Library) -> AppResult<Report> {
    let items: Vec<i64> = library.db.with(|conn| {
        if !enabled(conn)? {
            return Ok(Vec::new());
        }
        Ok(conn
            .prepare("SELECT DISTINCT v.item_id FROM files f JOIN versions v ON v.id = f.version_id WHERE f.storage = 'managed'")?
            .query_map([], |row| row.get(0))?
            .collect::<Result<_, _>>()?)
    })?;
    let mut report = Report::default();
    for item in items {
        match follow(library, item) {
            Ok(true) => report.renamed += 1,
            Ok(false) => {}
            Err(e) => {
                log::warn!("copy of item {item} not renamed: {e}");
                report.in_use += 1;
            }
        }
    }
    Ok(report)
}

/// After a title changed: its copies follow when the switch is on. Never fails the edit itself.
pub fn after_title_change(library: &Library, item: i64) {
    match library.db.with(|conn| enabled(conn)) {
        Ok(true) => {
            if let Err(e) = follow(library, item) {
                log::warn!("copy of item {item} not renamed: {e}");
            }
        }
        Ok(false) => {}
        Err(e) => log::warn!("copies' naming setting unreadable: {e}"),
    }
}

#[tauri::command]
pub async fn copies_follow_titles(state: State<'_, AppState>) -> AppResult<bool> {
    with_library(&state, |library| library.db.with(|conn| enabled(conn))).await
}

/// Turns the switch on (bringing every copy in step at once) or off (names stay as they are).
#[tauri::command]
pub async fn copies_follow_titles_set(state: State<'_, AppState>, on: bool) -> AppResult<Report> {
    with_library(&state, move |library| {
        library.db.with(|conn| set_enabled(conn, on))?;
        if on {
            follow_all(library)
        } else {
            Ok(Report::default())
        }
    })
    .await
}

/// Tries again now, for copies that were in use.
#[tauri::command]
pub async fn copies_rename_now(state: State<'_, AppState>) -> AppResult<Report> {
    with_library(&state, follow_all).await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn library(name: &str) -> (PathBuf, Library) {
        let root = std::env::temp_dir().join(format!("digitify-d195-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let folder = crate::library_folder::LibraryFolder::prepare(&root).unwrap();
        let db = crate::db::Database::open(&folder.db_path(), &folder.backups_dir()).unwrap();
        (root, Library { db, folder })
    }

    /// An item with managed copies at `paths` (relative to the library), written to disk.
    fn item(library: &Library, title: &str, paths: &[&str]) -> i64 {
        for path in paths {
            let file = library.folder.root.join(path);
            std::fs::create_dir_all(file.parent().unwrap()).unwrap();
            std::fs::write(&file, path.as_bytes()).unwrap();
        }
        library
            .db
            .with(|conn| {
                conn.execute(
                    "INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = 'videos'), ?1, ?1)",
                    [title],
                )?;
                let item = conn.last_insert_rowid();
                conn.execute("INSERT INTO versions (item_id, kind) VALUES (?1, 'digital')", [item])?;
                let version = conn.last_insert_rowid();
                for (position, path) in paths.iter().enumerate() {
                    conn.execute(
                        "INSERT INTO files (version_id, position, path, storage) VALUES (?1, ?2, ?3, 'managed')",
                        params![version, position as i64, native(path)],
                    )?;
                }
                Ok(item)
            })
            .unwrap()
    }

    fn native(path: &str) -> String {
        path.replace('/', std::path::MAIN_SEPARATOR_STR)
    }

    fn paths(library: &Library, item: i64) -> Vec<String> {
        library
            .db
            .with(|conn| {
                Ok(conn
                    .prepare("SELECT f.path FROM files f JOIN versions v ON v.id = f.version_id WHERE v.item_id = ?1 ORDER BY f.position")?
                    .query_map([item], |row| row.get::<_, String>(0))?
                    .collect::<Result<Vec<_>, _>>()?)
            })
            .unwrap()
    }

    fn retitle(library: &Library, item: i64, title: &str) {
        library.db.with(|conn| Ok(conn.execute("UPDATE items SET title = ?2 WHERE id = ?1", params![item, title])?)).unwrap();
    }

    #[test]
    fn a_copy_and_its_subtitles_take_the_title() {
        let (root, library) = library("single");
        let film = item(&library, "clip", &["media/Videos/clip.mkv", "media/Videos/clip.en.srt"]);
        retitle(&library, film, "The Big: Trip?");
        assert!(follow(&library, film).unwrap());
        assert_eq!(paths(&library, film), vec![native("media/Videos/The Big_ Trip_.mkv"), native("media/Videos/The Big_ Trip_.en.srt")]);
        assert!(root.join("media/Videos/The Big_ Trip_.en.srt").exists());
        assert!(!root.join("media/Videos/clip.mkv").exists());
        // In step already: nothing more to do.
        assert!(!follow(&library, film).unwrap());
        drop(library);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_name_in_use_gets_a_number_and_keeps_it() {
        let (root, library) = library("numbered");
        let first = item(&library, "Trip", &["media/Videos/Trip.mp4"]);
        let second = item(&library, "other", &["media/Videos/other.mp4"]);
        retitle(&library, second, "Trip");
        assert!(follow(&library, second).unwrap());
        assert_eq!(paths(&library, second), vec![native("media/Videos/Trip (2).mp4")]);
        assert!(!follow(&library, second).unwrap());
        assert!(!follow(&library, first).unwrap());
        assert_eq!(std::fs::read_to_string(root.join("media/Videos/Trip.mp4")).unwrap(), "media/Videos/Trip.mp4");
        drop(library);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_folder_of_its_own_is_renamed_and_a_shared_one_is_not() {
        let (root, library) = library("folder");
        let series = item(&library, "Show", &["media/Videos/show/e1.mkv", "media/Videos/show/e2.mkv"]);
        retitle(&library, series, "My Show");
        assert!(follow(&library, series).unwrap());
        assert_eq!(paths(&library, series), vec![native("media/Videos/My Show/e1.mkv"), native("media/Videos/My Show/e2.mkv")]);
        assert!(root.join("media/Videos/My Show/e2.mkv").exists());
        // Two items' files in one folder: the folder stays.
        let a = item(&library, "A", &["media/Videos/album/a1.mp4", "media/Videos/album/a2.mp4"]);
        item(&library, "B", &["media/Videos/album/b.mp4"]);
        retitle(&library, a, "Album A");
        assert!(!follow(&library, a).unwrap());
        assert_eq!(paths(&library, a), vec![native("media/Videos/album/a1.mp4"), native("media/Videos/album/a2.mp4")]);
        drop(library);
        let _ = std::fs::remove_dir_all(&root);
    }

    /// A file in use (held without sharing, as a player may on Windows): nothing is renamed, the
    /// file renamed before it is put back, and the catalog keeps the old names.
    #[cfg(windows)]
    #[test]
    fn a_file_in_use_leaves_everything_as_it_was() {
        use std::os::windows::fs::OpenOptionsExt;
        let (root, library) = library("in-use");
        let film = item(&library, "clip", &["media/Videos/clip.mkv", "media/Videos/clip.en.srt"]);
        retitle(&library, film, "Holiday");
        let held = std::fs::OpenOptions::new().read(true).share_mode(0).open(root.join("media/Videos/clip.en.srt")).unwrap();
        assert!(follow(&library, film).is_err());
        assert!(root.join("media/Videos/clip.mkv").exists());
        assert!(!root.join("media/Videos/Holiday.mkv").exists());
        assert_eq!(paths(&library, film), vec![native("media/Videos/clip.mkv"), native("media/Videos/clip.en.srt")]);
        library.db.with(|conn| set_enabled(conn, true)).unwrap();
        assert_eq!(follow_all(&library).unwrap(), Report { renamed: 0, in_use: 1 });
        drop(held);
        assert_eq!(follow_all(&library).unwrap(), Report { renamed: 1, in_use: 0 });
        assert_eq!(paths(&library, film), vec![native("media/Videos/Holiday.mkv"), native("media/Videos/Holiday.en.srt")]);
        drop(library);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn only_with_the_switch_on() {
        let (root, library) = library("switch");
        let film = item(&library, "clip", &["media/Videos/clip.mkv"]);
        retitle(&library, film, "Holiday");
        assert_eq!(follow_all(&library).unwrap(), Report::default());
        assert_eq!(paths(&library, film), vec![native("media/Videos/clip.mkv")]);
        library.db.with(|conn| set_enabled(conn, true)).unwrap();
        assert_eq!(follow_all(&library).unwrap(), Report { renamed: 1, in_use: 0 });
        assert_eq!(paths(&library, film), vec![native("media/Videos/Holiday.mkv")]);
        drop(library);
        let _ = std::fs::remove_dir_all(&root);
    }
}
