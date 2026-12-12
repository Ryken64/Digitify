//! The imports history (D-137): each entry imported from a link and each import of files and
//! folders, with how and when it ended, kept in the library until cleared. What's still running
//! comes from the queues themselves (`online-queue` and `import-progress` events). Since D-246 it
//! holds everything that comes into the Library and Arcade, and what leaves them: film links,
//! games Arcade finds or is given, items and games removed, and what was there before it began.

use std::collections::{HashMap, HashSet};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::error::{AppError, AppResult};
use crate::import::{ImportProgress, ImportRequest as FilesRequest};
use crate::library::with_library;
use crate::online::{ImportRequest as LinkRequest, OnlineState};
use crate::{AppState, Library};
use crate::db::now;

/// The most kept; older ones go first.
const KEEP: i64 = 2000;

/// One of a group's items or games, as it's kept.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Member {
    pub id: i64,
    pub title: String,
}

/// One of a group's items or games, as the page shows it: its cover, and whether it's still there.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemberView {
    pub id: i64,
    pub title: String,
    pub cover: Option<String>,
    pub present: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: i64,
    /// "link", "files", "film" (a movie's or a series' link, D-241), "games" (games that came to
    /// Arcade), "items" (what was in the Library before History began), "removed", or "tool" (a
    /// download for Digitify itself: LaunchBox's database, a newer yt-dlp, D-277).
    pub kind: String,
    /// "library" or "arcade".
    pub area: String,
    pub title: String,
    pub detail: Option<String>,
    pub action: Option<String>,
    pub state: String,
    pub error: Option<String>,
    pub item_id: Option<i64>,
    /// A game's entry: the game, while it's still in Arcade.
    pub game_id: Option<i64>,
    pub counts: Value,
    /// A group's items or games.
    pub members: Vec<MemberView>,
    /// Its picture: its item's or game's, or its group's first that has one.
    pub cover: Option<String>,
    /// It can be tried again (a link entry that failed or was cancelled).
    pub retry: bool,
    pub finished_at: String,
}

/// The newest are kept, by when they happened (what was there before History began has the
/// highest ids but old dates).
fn trim(conn: &rusqlite::Connection) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM import_history WHERE id NOT IN (SELECT id FROM import_history ORDER BY finished_at DESC, id DESC LIMIT ?1)", [KEEP])?;
    Ok(())
}

/// A download for Digitify itself (D-277): LaunchBox's Games Database, or yt-dlp updated. Failed
/// when `error` is given. Nothing is kept when no library is open.
pub fn record_tool(app: &AppHandle, area: &str, title: &str, detail: Option<&str>, error: Option<&str>) {
    let Ok(library) = app.state::<AppState>().library() else { return };
    let state = if error.is_some() { "failed" } else { "done" };
    let saved = library.db.with(|conn| {
        conn.execute(
            "INSERT INTO import_history (kind, area, title, detail, state, error) VALUES ('tool', ?1, ?2, ?3, ?4, ?5)",
            params![area, title, detail, state, error],
        )?;
        trim(conn)?;
        Ok(())
    });
    if saved.is_ok() {
        let _ = app.emit("import-history", ());
    }
}

/// A new entry of the kinds D-246 added. `at` is when it happened (now when None).
pub struct Entry<'a> {
    pub kind: &'a str,
    pub area: &'a str,
    pub title: &'a str,
    pub detail: Option<&'a str>,
    pub action: Option<&'a str>,
    pub item: Option<i64>,
    pub game: Option<i64>,
    pub counts: Value,
    pub members: &'a [Member],
    pub at: Option<&'a str>,
}

pub fn record(conn: &Connection, entry: &Entry) -> rusqlite::Result<i64> {
    let members = serde_json::to_string(entry.members).unwrap_or_else(|_| "[]".into());
    conn.execute(
        concat!("INSERT INTO import_history (kind, area, title, detail, action, state, item_id, game_id, counts, members, finished_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, 'done', ?6, ?7, ?8, ?9, coalesce(?10, ", now!(), "))"),
        params![entry.kind, entry.area, entry.title, entry.detail, entry.action, entry.item, entry.game, entry.counts.to_string(), members, entry.at],
    )?;
    let id = conn.last_insert_rowid();
    trim(conn)?;
    Ok(id)
}

/// A group's title: its one member's, or how many there are.
fn group_title(members: &[Member], one: &str, many: &str) -> String {
    match members {
        [only] => only.title.clone(),
        _ => format!("{} {}", members.len(), if members.len() == 1 { one } else { many }),
    }
}

/// Games that came to Arcade or left it, one entry for each view they show in (D-246): a scan's
/// ("Steam · 3 new games"), one added by hand, or those taken off Arcade. `action`: "found",
/// "program", "gone" (no longer installed or found) or "forgot" (taken off by hand).
pub fn record_games(conn: &Connection, games: &[(i64, String, String)], removed: bool, action: &str) {
    let mut views: Vec<(String, Vec<Member>)> = Vec::new();
    for (id, title, view) in games {
        match views.iter_mut().find(|(name, _)| name == view) {
            Some((_, members)) => members.push(Member { id: *id, title: title.clone() }),
            None => views.push((view.clone(), vec![Member { id: *id, title: title.clone() }])),
        }
    }
    for (view, members) in views {
        let title = group_title(&members, "game", "games");
        let game = if members.len() == 1 { Some(members[0].id) } else { None };
        let entry = Entry {
            kind: if removed { "removed" } else { "games" },
            area: "arcade",
            title: &title,
            detail: Some(&view),
            action: Some(action),
            item: None,
            game,
            counts: json!({ "count": members.len() }),
            members: &members,
            at: None,
        };
        if let Err(e) = record(conn, &entry) {
            log::warn!("couldn't keep Arcade's games in the history: {e}");
        }
    }
}

/// Items removed from the Library (D-246), one entry for each category; `items`: id, title and
/// its category's name, read before they're gone.
pub fn record_removed_items(conn: &Connection, items: &[(i64, String, String)]) {
    let mut groups: Vec<(String, Vec<Member>)> = Vec::new();
    for (id, title, category) in items {
        match groups.iter_mut().find(|(name, _)| name == category) {
            Some((_, members)) => members.push(Member { id: *id, title: title.clone() }),
            None => groups.push((category.clone(), vec![Member { id: *id, title: title.clone() }])),
        }
    }
    for (category, members) in groups {
        let title = group_title(&members, "item", "items");
        let entry = Entry {
            kind: "removed",
            area: "library",
            title: &title,
            detail: Some(&category),
            action: Some("removed"),
            item: None,
            game: None,
            counts: json!({ "count": members.len() }),
            members: &members,
            at: None,
        };
        if let Err(e) = record(conn, &entry) {
            log::warn!("couldn't keep a removal in the history: {e}");
        }
    }
}

/// Items' ids, titles and categories' names, to keep them as they were before they're removed.
pub fn items_named(conn: &Connection, ids: &[i64]) -> rusqlite::Result<Vec<(i64, String, String)>> {
    let list = serde_json::to_string(ids).unwrap_or_else(|_| "[]".into());
    conn.prepare("SELECT i.id, i.title, c.name FROM items i JOIN categories c ON c.id = i.category_id WHERE i.id IN (SELECT value FROM json_each(?1))")?
        .query_map([list], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
        .collect()
}

/// What was in the Library and Arcade before History began (D-246), once: a day's items in a
/// category, and a day's games in a view, each one entry, at the time the day's last came.
pub fn backfill(conn: &Connection) -> rusqlite::Result<()> {
    let items: Vec<(i64, String, String, String, String)> = conn
        // Those a link's entry already holds aren't said twice.
        .prepare(
            "SELECT i.id, i.title, c.name, date(i.added_at, 'localtime'), i.added_at FROM items i JOIN categories c ON c.id = i.category_id              WHERE NOT EXISTS (SELECT 1 FROM import_history h WHERE h.item_id = i.id) ORDER BY i.added_at, i.id",
        )?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)))?
        .collect::<Result<_, _>>()?;
    let games: Vec<(i64, String, String, String, String)> = conn
        .prepare("SELECT id, title, store, platform, date(added_at, 'localtime'), added_at FROM arcade_games WHERE missing = 0 AND hidden = 0 ORDER BY added_at, id")?
        .query_map([], |row| {
            let store: Option<String> = row.get(2)?;
            let platform: String = row.get(3)?;
            Ok((row.get(0)?, row.get(1)?, crate::arcade::view_name(store.as_deref(), &platform), row.get(4)?, row.get(5)?))
        })?
        .collect::<Result<_, _>>()?;
    for (area, rows, one, many) in [("library", items, "item", "items"), ("arcade", games, "game", "games")] {
        // Grouped by day and by category or view, in the order they came.
        let mut groups: Vec<((String, String), Vec<Member>, String)> = Vec::new();
        for (id, title, group, day, at) in rows {
            let key = (day, group);
            match groups.iter_mut().find(|(k, _, _)| *k == key) {
                Some((_, members, last)) => {
                    members.push(Member { id, title });
                    *last = at;
                }
                None => groups.push((key, vec![Member { id, title }], at)),
            }
        }
        for ((_, group), members, at) in groups {
            let title = group_title(&members, one, many);
            let single = (members.len() == 1).then(|| members[0].id);
            record(
                conn,
                &Entry {
                    kind: if area == "library" { "items" } else { "games" },
                    area,
                    title: &title,
                    detail: Some(&group),
                    action: Some("earlier"),
                    item: if area == "library" { single } else { None },
                    game: if area == "arcade" { single } else { None },
                    counts: json!({ "count": members.len() }),
                    members: &members,
                    at: Some(&at),
                },
            )?;
        }
    }
    Ok(())
}

/// One link entry's outcome: a new row, or `existing` updated (a retry from the queue). Returns
/// the row. `request` is what it takes to try it again.
#[allow(clippy::too_many_arguments)]
pub fn record_link(library: &Library, existing: Option<i64>, title: &str, service: &str, action: &str, state: &str, error: Option<&str>, item: Option<i64>, request: &Value) -> Option<i64> {
    let result = library.db.with(|conn| {
        if let Some(id) = existing {
            let updated = conn.execute(
                concat!("UPDATE import_history SET action = ?2, state = ?3, error = ?4, item_id = ?5, finished_at = ", now!(), " WHERE id = ?1"),
                params![id, action, state, error, item],
            )?;
            if updated > 0 {
                return Ok(id);
            }
        }
        conn.execute(
            "INSERT INTO import_history (kind, title, detail, action, state, error, item_id, request) VALUES ('link', ?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![title, service, action, state, error, item, request.to_string()],
        )?;
        let id = conn.last_insert_rowid();
        trim(conn)?;
        Ok(id)
    });
    match result {
        Ok(id) => Some(id),
        Err(e) => {
            log::warn!("couldn't keep an import in the history: {e}");
            None
        }
    }
}

/// One import of files and folders, once it's over. A watched folder's that brought nothing new
/// (its files were already in the library) isn't kept.
pub fn record_files(library: &Library, request: &FilesRequest, progress: &ImportProgress) {
    if request.watched && progress.imported == 0 && progress.failed == 0 {
        return;
    }
    let name = |path: &str| std::path::Path::new(path).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| path.to_string());
    let title = match request.paths.as_slice() {
        [] => "Files".to_string(),
        [one] => name(one),
        [first, rest @ ..] => format!("{} and {} more", name(first), rest.len()),
    };
    let state = match progress.phase {
        "cancelled" => "cancelled",
        "failed" => "failed",
        _ if progress.imported == 0 && progress.failed > 0 => "failed",
        _ => "done",
    };
    let counts = json!({ "total": progress.total, "imported": progress.imported, "duplicates": progress.duplicates, "skipped": progress.skipped, "failed": progress.failed });
    let result = library.db.with(|conn| {
        let detail: Option<String> = match &request.category {
            Some(key) => conn.query_row("SELECT name FROM categories WHERE key = ?1", [key], |row| row.get(0)).optional()?,
            None => None,
        };
        conn.execute(
            "INSERT INTO import_history (kind, title, detail, state, error, counts) VALUES ('files', ?1, ?2, ?3, ?4, ?5)",
            params![title, detail, state, progress.errors.first(), counts.to_string()],
        )?;
        trim(conn)?;
        Ok(())
    });
    if let Err(e) = result {
        log::warn!("couldn't keep an import in the history: {e}");
    }
}

#[tauri::command]
pub async fn history_list(state: State<'_, AppState>) -> AppResult<Vec<HistoryEntry>> {
    with_library(&state, |library| {
        library.db.with(|conn| {
            let rows = conn
                .prepare(
                    "SELECT id, kind, area, title, detail, action, state, error, item_id, game_id, counts, members, \
                       request IS NOT NULL AND state IN ('failed', 'cancelled'), finished_at \
                     FROM import_history ORDER BY finished_at DESC, id DESC LIMIT ?1",
                )?
                .query_map([SHOWN], |row| {
                    let members: Vec<Member> = serde_json::from_str(&row.get::<_, String>(11)?).unwrap_or_default();
                    Ok((
                        HistoryEntry {
                            id: row.get(0)?,
                            kind: row.get(1)?,
                            area: row.get(2)?,
                            title: row.get(3)?,
                            detail: row.get(4)?,
                            action: row.get(5)?,
                            state: row.get(6)?,
                            error: row.get(7)?,
                            item_id: row.get(8)?,
                            game_id: row.get(9)?,
                            counts: serde_json::from_str(&row.get::<_, String>(10)?).unwrap_or(Value::Null),
                            members: Vec::new(),
                            cover: None,
                            retry: row.get(12)?,
                            finished_at: row.get(13)?,
                        },
                        members,
                    ))
                })?
                .collect::<Result<Vec<_>, _>>()?;
            dress(conn, rows)
        })
    })
    .await
}

/// The most the page lists.
const SHOWN: i64 = 1000;

/// Each entry's picture, and its group's items or games with theirs and whether they're still there.
fn dress(conn: &Connection, rows: Vec<(HistoryEntry, Vec<Member>)>) -> AppResult<Vec<HistoryEntry>> {
    let mut items: HashSet<i64> = HashSet::new();
    let mut games: HashSet<i64> = HashSet::new();
    for (entry, members) in &rows {
        let ids = if entry.area == "arcade" { &mut games } else { &mut items };
        ids.extend(members.iter().map(|m| m.id));
        ids.extend(entry.item_id.or(entry.game_id));
    }
    let covers = |sql: &str, ids: &HashSet<i64>| -> rusqlite::Result<HashMap<i64, Option<String>>> {
        let list = serde_json::to_string(&ids.iter().collect::<Vec<_>>()).unwrap_or_else(|_| "[]".into());
        conn.prepare(sql)?.query_map([list], |row| Ok((row.get(0)?, row.get(1)?)))?.collect()
    };
    let item_covers = covers("SELECT id, cover_key FROM items WHERE id IN (SELECT value FROM json_each(?1))", &items)?;
    let game_covers = covers("SELECT id, cover_key FROM arcade_games WHERE missing = 0 AND hidden = 0 AND id IN (SELECT value FROM json_each(?1))", &games)?;
    Ok(rows
        .into_iter()
        .map(|(mut entry, members)| {
            let known = if entry.area == "arcade" { &game_covers } else { &item_covers };
            entry.members = members
                .into_iter()
                .map(|m| MemberView { cover: known.get(&m.id).cloned().flatten(), present: known.contains_key(&m.id), id: m.id, title: m.title })
                .collect();
            // A game no longer in Arcade isn't opened from here.
            if entry.game_id.is_some_and(|id| !game_covers.contains_key(&id)) {
                entry.game_id = None;
            }
            entry.cover = entry
                .item_id
                .and_then(|id| item_covers.get(&id).cloned().flatten())
                .or_else(|| entry.game_id.and_then(|id| game_covers.get(&id).cloned().flatten()))
                .or_else(|| entry.members.iter().find_map(|m| m.cover.clone()));
            entry
        })
        .collect())
}

/// Empties the history, and takes finished entries off the import queue's list too.
#[tauri::command]
pub async fn history_clear(app: AppHandle, state: State<'_, AppState>, online: State<'_, OnlineState>) -> AppResult<()> {
    with_library(&state, |library| library.db.with(|conn| Ok(conn.execute("DELETE FROM import_history", []).map(|_| ())?))).await?;
    online.clear(&app);
    let _ = app.emit("import-history", ());
    Ok(())
}

/// Takes one entry off the history (D-313); the library isn't touched.
fn remove(conn: &Connection, id: i64) -> rusqlite::Result<usize> {
    conn.execute("DELETE FROM import_history WHERE id = ?1", [id])
}

#[tauri::command]
pub async fn history_remove(app: AppHandle, state: State<'_, AppState>, id: i64) -> AppResult<()> {
    with_library(&state, move |library| library.db.with(|conn| Ok(remove(conn, id).map(|_| ())?))).await?;
    let _ = app.emit("import-history", ());
    Ok(())
}

/// Tries a link entry again: it goes back in the queue, and its row is replaced by the new outcome.
#[tauri::command]
pub async fn history_retry(app: AppHandle, state: State<'_, AppState>, online: State<'_, OnlineState>, id: i64) -> AppResult<()> {
    let library = state.library()?;
    let lookup = library.clone();
    let request: LinkRequest = with_library(&state, move |_| {
        let saved: Option<String> = lookup.db.with(|conn| Ok(conn.query_row("SELECT request FROM import_history WHERE id = ?1 AND kind = 'link'", [id], |row| row.get(0)).optional()?.flatten()))?;
        let saved = saved.ok_or_else(|| AppError::msg("That import can't be tried again."))?;
        let request: LinkRequest = serde_json::from_str(&saved).map_err(|_| AppError::msg("That import can't be tried again."))?;
        lookup.db.with(|conn| Ok(conn.execute("DELETE FROM import_history WHERE id = ?1", [id]).map(|_| ())?))?;
        Ok(request)
    })
    .await?;
    online.enqueue(&app, library, request, None, None);
    let _ = app.emit("import-history", ());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    fn listed(conn: &Connection) -> Vec<HistoryEntry> {
        let rows = conn
            .prepare("SELECT id, kind, area, title, detail, action, state, error, item_id, game_id, counts, members, 0, finished_at FROM import_history ORDER BY finished_at DESC, id DESC")
            .unwrap()
            .query_map([], |row| {
                let members: Vec<Member> = serde_json::from_str(&row.get::<_, String>(11)?).unwrap_or_default();
                Ok((
                    HistoryEntry {
                        id: row.get(0)?,
                        kind: row.get(1)?,
                        area: row.get(2)?,
                        title: row.get(3)?,
                        detail: row.get(4)?,
                        action: row.get(5)?,
                        state: row.get(6)?,
                        error: row.get(7)?,
                        item_id: row.get(8)?,
                        game_id: row.get(9)?,
                        counts: Value::Null,
                        members: Vec::new(),
                        cover: None,
                        retry: row.get(12)?,
                        finished_at: row.get(13)?,
                    },
                    members,
                ))
            })
            .unwrap()
            .collect::<Result<Vec<_>, _>>()
            .unwrap();
        dress(conn, rows).unwrap()
    }

    #[test]
    fn what_was_there_before_comes_in_by_day_category_and_view() {
        let conn = db::memory();
        let add = |category: &str, title: &str, at: &str| {
            conn.execute(
                "INSERT INTO items (category_id, title, sort_title, added_at) VALUES ((SELECT id FROM categories WHERE key = ?1), ?2, ?2, ?3)",
                params![category, title, at],
            )
            .unwrap();
        };
        add("videos", "Clip A", "2026-11-01T10:00:00.000Z");
        add("videos", "Clip B", "2026-11-01T11:00:00.000Z");
        add("books", "A Book", "2026-11-01T12:00:00.000Z");
        add("videos", "Clip C", "2026-11-03T09:00:00.000Z");
        conn.execute(
            "INSERT INTO arcade_games (path, platform, title, sort_title, store, store_key, added_at) VALUES \
             ('store://steam/1', 'pc', 'Balatro', 'balatro', 'steam', '1', '2026-11-02T10:00:00.000Z'), \
             ('store://steam/2', 'pc', 'Brawlhalla', 'brawlhalla', 'steam', '2', '2026-11-02T10:00:01.000Z'), \
             ('mc', 'pc', 'Minecraft', 'minecraft', 'minecraft', 'mc', '2026-11-02T10:00:02.000Z'), \
             ('a.z64', 'n64', 'Animal Forest', 'animal forest', NULL, NULL, '2026-11-02T10:00:03.000Z')",
            [],
        )
        .unwrap();
        conn.execute("DELETE FROM import_history", []).unwrap();
        backfill(&conn).unwrap();
        let rows = listed(&conn);
        let seen: Vec<String> = rows.iter().map(|r| format!("{}/{}/{}/{}", r.area, r.title, r.detail.clone().unwrap_or_default(), r.members.len())).collect();
        assert_eq!(
            seen,
            [
                "library/Clip C/Videos/1",
                "arcade/Animal Forest/Nintendo 64/1",
                "arcade/Minecraft/Xbox/1",
                "arcade/2 games/Steam/2",
                "library/A Book/Books/1",
                "library/2 items/Videos/2",
            ]
        );
        // One item's entry opens it; a group's members are still there.
        assert!(rows[0].item_id.is_some() && rows[0].action.as_deref() == Some("earlier"));
        assert!(rows[1].game_id.is_some());
        assert!(rows[3].members.iter().all(|m| m.present));
    }

    #[test]
    fn one_entry_comes_off_the_history_and_nothing_else() {
        let conn = db::memory();
        conn.execute("INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = 'videos'), 'Clip', 'clip')", []).unwrap();
        let item = conn.last_insert_rowid();
        conn.execute("DELETE FROM import_history", []).unwrap();
        for title in ["One", "Two"] {
            conn.execute("INSERT INTO import_history (kind, title, state, item_id) VALUES ('files', ?1, 'done', ?2)", params![title, item]).unwrap();
        }
        let first = listed(&conn).into_iter().find(|r| r.title == "One").unwrap().id;
        assert_eq!(remove(&conn, first).unwrap(), 1);
        assert_eq!(listed(&conn).iter().map(|r| r.title.as_str()).collect::<Vec<_>>(), ["Two"]);
        let items: i64 = conn.query_row("SELECT count(*) FROM items", [], |r| r.get(0)).unwrap();
        assert_eq!(items, 1, "the library isn't touched");
        assert_eq!(remove(&conn, first).unwrap(), 0, "gone already: nothing");
    }

    #[test]
    fn removed_items_are_kept_by_category_with_their_names() {
        let conn = db::memory();
        for title in ["One", "Two"] {
            conn.execute("INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = 'videos'), ?1, ?1)", [title]).unwrap();
        }
        let ids: Vec<i64> = conn.prepare("SELECT id FROM items").unwrap().query_map([], |r| r.get(0)).unwrap().collect::<Result<_, _>>().unwrap();
        let named = items_named(&conn, &ids).unwrap();
        conn.execute("DELETE FROM items", []).unwrap();
        conn.execute("DELETE FROM import_history", []).unwrap();
        record_removed_items(&conn, &named);
        let rows = listed(&conn);
        assert_eq!(rows.len(), 1);
        assert_eq!((rows[0].kind.as_str(), rows[0].title.as_str(), rows[0].detail.as_deref()), ("removed", "2 items", Some("Videos")));
        assert!(rows[0].members.iter().all(|m| !m.present));
        assert_eq!(rows[0].members.iter().map(|m| m.title.as_str()).collect::<Vec<_>>(), ["One", "Two"]);
    }
}
