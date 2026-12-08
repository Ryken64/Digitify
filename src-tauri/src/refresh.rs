//! Library's Refresh (D-216): a look at the library as it is on disk now, for one category or all.
//! The watched folders are looked at again for new files; files gone or back are marked so; and a
//! file changed where it is (a photo edited, a song's tags or cover) is read again, its item taking
//! what changed while keeping what was changed by hand (see import::reread).

use std::path::PathBuf;

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use crate::error::AppResult;
use crate::import::{self, Reread};
use crate::AppState;
use crate::db::now;

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RefreshReport {
    /// New files found in the watched folders, handed to the importer.
    pub new_files: usize,
    /// Items that took what changed in their files.
    pub updated: usize,
    /// Files no longer where they were.
    pub missing: usize,
    /// Files missing before, there again.
    pub found: usize,
    /// Files that couldn't be read again.
    pub failed: usize,
}

struct Row {
    id: i64,
    item: i64,
    path: String,
    storage: String,
    status: String,
    size: Option<i64>,
    modified: Option<i64>,
    category: String,
    single: bool,
}

#[tauri::command]
pub async fn library_refresh(app: AppHandle, state: State<'_, AppState>, category: Option<String>) -> AppResult<RefreshReport> {
    let library = state.library()?;
    let handle = app.clone();
    let report = crate::library::blocking(move || {
        let mut report = RefreshReport::default();
        let rows: Vec<Row> = library.db.with(|conn| {
            let rows = conn
                .prepare(
                    "SELECT f.id, v.item_id, f.path, f.storage, f.status, f.size, f.modified_at, c.key, \
                       (SELECT count(*) FROM files g JOIN versions w ON w.id = g.version_id WHERE w.item_id = v.item_id) = 1 \
                     FROM files f JOIN versions v ON v.id = f.version_id JOIN items i ON i.id = v.item_id JOIN categories c ON c.id = i.category_id \
                     WHERE ?1 IS NULL OR c.key = ?1",
                )?
                .query_map([category.as_deref()], |row| {
                    Ok(Row {
                        id: row.get(0)?,
                        item: row.get(1)?,
                        path: row.get(2)?,
                        storage: row.get(3)?,
                        status: row.get(4)?,
                        size: row.get(5)?,
                        modified: row.get(6)?,
                        category: row.get(7)?,
                        single: row.get(8)?,
                    })
                })?
                .collect::<Result<_, _>>()?;
            Ok(rows)
        })?;
        let mut gone = Vec::new();
        for row in rows {
            let path: PathBuf = library.folder.resolve(&row.path, &row.storage);
            let Ok(meta) = std::fs::metadata(&path) else {
                if row.status != "missing" {
                    gone.push(row.id);
                }
                report.missing += 1;
                continue;
            };
            let back = row.status != "ok";
            let changed = row.size != Some(meta.len() as i64) || row.modified != crate::files::modified_unix(&meta);
            if !changed && !back {
                continue;
            }
            if back {
                report.found += 1;
            }
            if !changed {
                library.db.with(|conn| {
                    conn.execute(concat!("UPDATE files SET status = 'ok', last_seen_at = ", now!(), " WHERE id = ?1"), [row.id])?;
                    Ok(())
                })?;
                continue;
            }
            match import::reread(&library, row.id, row.item, &row.category, &path, row.single) {
                Ok(Reread::Updated) => report.updated += 1,
                Ok(_) => {}
                Err(e) => {
                    log::warn!("refresh couldn't read {} again: {e}", path.display());
                    report.failed += 1;
                }
            }
        }
        if !gone.is_empty() {
            library.db.with(|conn| {
                let tx = conn.transaction()?;
                for id in &gone {
                    tx.execute("UPDATE files SET status = 'missing' WHERE id = ?1", [id])?;
                }
                tx.commit()?;
                Ok(())
            })?;
        }
        report.new_files = crate::watched::look_again(&handle, category.as_deref()).unwrap_or(0);
        Ok(report)
    })
    .await?;
    let _ = app.emit("library-changed", ());
    Ok(report)
}
