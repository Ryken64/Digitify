//! Organizing beyond categories (decision D-004): collections inside a category, an item in as
//! many as it likes (D-185); shelves, hand-picked lists that cut across categories; and
//! tags. Also the edits applied to many selected items at once.

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::library::{category_id, photo_aspect, reindex, sort_key, with_library, TileCover};
use crate::AppState;
use crate::db::now;


#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NamedRef {
    pub id: i64,
    pub name: String,
}

fn named(row: &Row<'_>) -> rusqlite::Result<NamedRef> {
    Ok(NamedRef { id: row.get(0)?, name: row.get(1)? })
}

/// A cover for a collection's card, framed as it was set for its item (D-185).
fn cover(row: &Row<'_>) -> rusqlite::Result<TileCover> {
    Ok(TileCover {
        key: row.get(0)?,
        color: row.get(1)?,
        handler: row.get(2)?,
        // Its shape in its category, for where it's shown whole (D-398).
        category: Some(row.get(4)?),
        cover_shape: row.get(5)?,
        aspect: row.get(6)?,
        gif: None,
        view: crate::library::CoverView::from_json(row.get(3)?),
    })
}

/// A name as typed: trimmed, inner whitespace collapsed, at most `max` characters.
pub(crate) fn clean_name(name: &str, max: usize) -> Option<String> {
    let name: String = name.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(max).collect();
    (!name.is_empty()).then_some(name)
}

fn reindex_all(conn: &Connection, ids: &[i64]) -> AppResult<()> {
    for id in ids {
        reindex(conn, *id)?;
    }
    Ok(())
}

fn item_ids(conn: &Connection, sql: &str, id: i64) -> AppResult<Vec<i64>> {
    let rows = conn.prepare(sql)?.query_map([id], |row| row.get(0))?.collect::<Result<_, _>>()?;
    Ok(rows)
}

// ---------------------------------------------------------------------------------------------
// Collections

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Collection {
    pub id: i64,
    pub parent_id: Option<i64>,
    pub name: String,
    /// Items in this collection and in every collection inside it.
    pub item_count: i64,
    pub child_count: i64,
    pub covers: Vec<TileCover>,
    /// A game's own collection of clips or screenshots (D-274): Digitify keeps it, so it can't be
    /// renamed, moved, deleted or filled by hand.
    pub game: Option<i64>,
}

/// Refuses to change a game's collection (D-274), which Digitify keeps as its clips and
/// screenshots come and go.
fn unlocked(conn: &Connection, id: i64) -> AppResult<()> {
    let game: bool = conn.query_row("SELECT kind = 'game' FROM collections WHERE id = ?1", [id], |row| row.get(0)).optional()?.unwrap_or(false);
    if game {
        return Err(AppError::msg("This is a game's collection: Digitify keeps it as the game's clips and screenshots come and go. Change them from the game's details in Arcade."));
    }
    Ok(())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionLevel {
    /// The collections from the category root down to the one being shown (empty at the root).
    pub path: Vec<NamedRef>,
    pub children: Vec<Collection>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionNode {
    pub id: i64,
    pub parent_id: Option<i64>,
    pub name: String,
    pub depth: i64,
}

/// `subtree(id)`: a collection and every collection inside it; bind the collection as `?1`.
const SUBTREE: &str = "WITH RECURSIVE subtree(id) AS (SELECT ?1 UNION ALL \
                       SELECT c.id FROM collections c JOIN subtree s ON c.parent_id = s.id)";

/// The collections from the category root down to `id`.
pub fn collection_path(conn: &Connection, id: i64) -> AppResult<Vec<NamedRef>> {
    let rows = conn
        .prepare(
            "WITH RECURSIVE up(id, parent_id, name, depth) AS ( \
               SELECT id, parent_id, name, 0 FROM collections WHERE id = ?1 \
               UNION ALL SELECT c.id, c.parent_id, c.name, up.depth + 1 FROM collections c JOIN up ON c.id = up.parent_id) \
             SELECT id, name FROM up ORDER BY depth DESC",
        )?
        .query_map([id], named)?
        .collect::<Result<_, _>>()?;
    Ok(rows)
}

fn collection_category(conn: &Connection, id: i64) -> AppResult<i64> {
    conn.query_row("SELECT category_id FROM collections WHERE id = ?1", [id], |row| row.get(0))
        .optional()?
        .ok_or_else(|| AppError::msg("That collection no longer exists."))
}

fn subtree_items(conn: &Connection, id: i64) -> AppResult<Vec<i64>> {
    item_ids(conn, &format!("{SUBTREE} SELECT DISTINCT ic.item_id FROM item_collections ic WHERE ic.collection_id IN subtree"), id)
}

/// The collections an item is in, by name: it can be in several of its category's (D-185).
pub fn item_collections(conn: &Connection, item: i64) -> AppResult<Vec<NamedRef>> {
    let rows = conn
        .prepare("SELECT c.id, c.name FROM item_collections ic JOIN collections c ON c.id = ic.collection_id WHERE ic.item_id = ?1 ORDER BY c.sort_name, c.id")?
        .query_map([item], named)?
        .collect::<Result<_, _>>()?;
    Ok(rows)
}

/// Puts an item in one more collection of its category (D-185), keeping the others. Online music
/// goes in none (D-185); online videos, streaming cards and network copies do (D-244). False when
/// it's left out.
pub(crate) fn collect(conn: &Connection, item: i64, collection: i64) -> AppResult<bool> {
    if crate::library::online_music(conn, item)? {
        return Ok(false);
    }
    conn.execute("INSERT OR IGNORE INTO item_collections (item_id, collection_id) VALUES (?1, ?2)", params![item, collection])?;
    conn.execute(concat!("UPDATE items SET updated_at = ", now!(), " WHERE id = ?1"), [item])?;
    Ok(true)
}

/// The collections directly inside `parent` (or at the root of `category`), with the path to it.
#[tauri::command]
pub async fn collections_list(state: State<'_, AppState>, category: String, parent: Option<i64>) -> AppResult<CollectionLevel> {
    with_library(&state, move |library| library.db.with(|conn| collections(conn, &category, parent))).await
}

pub fn collections(conn: &Connection, category: &str, parent: Option<i64>) -> AppResult<CollectionLevel> {
    let category = category_id(conn, category)?;
    let mut children: Vec<Collection> = conn
        .prepare(
            "SELECT c.id, c.parent_id, c.name, (SELECT count(*) FROM collections k WHERE k.parent_id = c.id), \
             CASE WHEN c.kind = 'game' THEN json_extract(c.settings, '$.game') END, CASE WHEN c.kind = 'game' THEN c.cover_key END \
             FROM collections c WHERE c.category_id = ?1 AND c.parent_id IS ?2 ORDER BY c.kind = 'game', c.sort_order, c.sort_name",
        )?
        .query_map(params![category, parent], |row| {
            let game: Option<i64> = row.get(4)?;
            let game_cover: Option<String> = row.get(5)?;
            Ok(Collection {
                id: row.get(0)?,
                parent_id: row.get(1)?,
                name: row.get(2)?,
                child_count: row.get(3)?,
                item_count: 0,
                // A game's collection shows its game's cover (D-274).
                covers: game_cover
                    .map(|key| TileCover { key, color: None, handler: "generic".into(), category: Some("arcade".into()), cover_shape: None, aspect: None, gif: None, view: None })
                    .into_iter()
                    .collect(),
                game,
            })
        })?
        .collect::<Result<_, _>>()?;
    let mut count = conn.prepare(&format!("{SUBTREE} SELECT count(DISTINCT item_id) FROM item_collections WHERE collection_id IN subtree"))?;
    let mut covers = conn.prepare(&format!(
        "{SUBTREE} SELECT i.cover_key, i.cover_color, CASE WHEN json_extract(i.metadata, '$.kind') IN ('comic', 'manga') THEN 'comic' ELSE c.handler END, json_extract(i.metadata, '$.coverView'), c.key, {}, {} FROM items i JOIN categories c ON c.id = i.category_id \
         WHERE i.id IN (SELECT item_id FROM item_collections WHERE collection_id IN subtree) AND i.cover_key IS NOT NULL ORDER BY i.sort_title LIMIT 4",
        crate::library::own_shape!(),
        photo_aspect!()
    ))?;
    // Always its items' covers (D-194): a photo once picked as an album's cover (D-033) no longer is.
    for child in &mut children {
        child.item_count = count.query_row([child.id], |row| row.get(0))?;
        if child.covers.is_empty() {
            child.covers = covers.query_map([child.id], cover)?.collect::<Result<_, _>>()?;
        }
    }
    // A game's with nothing left in it is gone (D-274), even before Digitify tidies it away.
    children.retain(|c| c.game.is_none() || c.item_count > 0);
    let path = match parent {
        Some(parent) => collection_path(conn, parent)?,
        None => Vec::new(),
    };
    Ok(CollectionLevel { path, children })
}

/// Every collection of a category in tree order, for pickers.
#[tauri::command]
pub async fn collection_tree(state: State<'_, AppState>, category: String) -> AppResult<Vec<CollectionNode>> {
    with_library(&state, move |library| {
        library.db.with(|conn| {
            let category = category_id(conn, &category)?;
            let rows = conn
                .prepare(
                    "WITH RECURSIVE tree(id, parent_id, name, depth, path) AS ( \
                       SELECT id, parent_id, name, 0, sort_name FROM collections WHERE category_id = ?1 AND parent_id IS NULL AND kind <> 'game' \
                       UNION ALL SELECT c.id, c.parent_id, c.name, t.depth + 1, t.path || char(31) || c.sort_name \
                       FROM collections c JOIN tree t ON c.parent_id = t.id) \
                     SELECT id, parent_id, name, depth FROM tree ORDER BY path",
                )?
                .query_map([category], |row| {
                    Ok(CollectionNode { id: row.get(0)?, parent_id: row.get(1)?, name: row.get(2)?, depth: row.get(3)? })
                })?
                .collect::<Result<_, _>>()?;
            Ok(rows)
        })
    })
    .await
}

#[tauri::command]
pub async fn collection_create(state: State<'_, AppState>, category: String, parent: Option<i64>, name: String) -> AppResult<i64> {
    let name = clean_name(&name, 120).ok_or_else(|| AppError::msg("A collection needs a name."))?;
    with_library(&state, move |library| library.db.with(|conn| create_collection(conn, &category, parent, &name))).await
}

pub fn create_collection(conn: &Connection, category: &str, parent: Option<i64>, name: &str) -> AppResult<i64> {
    // Collections are one level (D-090): folders inside a category, never inside each other.
    if parent.is_some() {
        return Err(AppError::msg("Collections can't go inside another collection."));
    }
    // Music groups its songs in playlists, not collections (D-095).
    let handler: Option<String> = conn.query_row("SELECT handler FROM categories WHERE key = ?1", [category], |row| row.get(0)).optional()?;
    if handler.as_deref() == Some("audio") {
        return Err(AppError::msg("Music uses playlists instead of collections."));
    }
    let category = category_id(conn, category)?;
    if let Some(parent) = parent {
        if collection_category(conn, parent)? != category {
            return Err(AppError::msg("That collection belongs to another category."));
        }
    }
    conn.execute(
        "INSERT INTO collections (category_id, parent_id, name, sort_name) VALUES (?1, ?2, ?3, ?4)",
        params![category, parent, name, sort_key(name)],
    )?;
    Ok(conn.last_insert_rowid())
}

#[tauri::command]
pub async fn collection_rename(state: State<'_, AppState>, id: i64, name: String) -> AppResult<()> {
    let name = clean_name(&name, 120).ok_or_else(|| AppError::msg("A collection needs a name."))?;
    with_library(&state, move |library| {
        library.db.with(|conn| {
            unlocked(conn, id)?;
            let tx = conn.transaction()?;
            tx.execute(
                concat!("UPDATE collections SET name = ?2, sort_name = ?3, updated_at = ", now!(), " WHERE id = ?1"),
                params![id, name, sort_key(&name)],
            )?;
            let ids = subtree_items(&tx, id)?;
            reindex_all(&tx, &ids)?;
            tx.commit()?;
            Ok(())
        })
    })
    .await
}

/// Moves a collection (with everything inside it) under another collection of the same category,
/// or to the category's top level.
#[tauri::command]
pub async fn collection_move(state: State<'_, AppState>, id: i64, parent: Option<i64>) -> AppResult<()> {
    with_library(&state, move |library| library.db.with(|conn| move_collection(conn, id, parent))).await
}

pub fn move_collection(conn: &mut Connection, id: i64, parent: Option<i64>) -> AppResult<()> {
    if parent.is_some() {
        return Err(AppError::msg("Collections can't go inside another collection."));
    }
    unlocked(conn, id)?;
    let tx = conn.transaction()?;
    let category = collection_category(&tx, id)?;
    if let Some(parent) = parent {
        if collection_category(&tx, parent)? != category {
            return Err(AppError::msg("A collection can only move within its own category."));
        }
        let inside: bool = tx.query_row(&format!("{SUBTREE} SELECT EXISTS (SELECT 1 FROM subtree WHERE id = ?2)"), params![id, parent], |row| row.get(0))?;
        if inside {
            return Err(AppError::msg("A collection can't go inside itself."));
        }
    }
    tx.execute(concat!("UPDATE collections SET parent_id = ?2, updated_at = ", now!(), " WHERE id = ?1"), params![id, parent])?;
    let ids = subtree_items(&tx, id)?;
    reindex_all(&tx, &ids)?;
    tx.commit()?;
    Ok(())
}

/// Deletes a collection but nothing in it: its items and collections move up one level.
#[tauri::command]
pub async fn collection_delete(state: State<'_, AppState>, id: i64) -> AppResult<()> {
    with_library(&state, move |library| library.db.with(|conn| delete_collection(conn, id))).await
}

pub fn delete_collection(conn: &mut Connection, id: i64) -> AppResult<()> {
    unlocked(conn, id)?;
    let tx = conn.transaction()?;
    let ids = subtree_items(&tx, id)?;
    let parent: Option<i64> = tx
        .query_row("SELECT parent_id FROM collections WHERE id = ?1", [id], |row| row.get(0))
        .optional()?
        .ok_or_else(|| AppError::msg("That collection no longer exists."))?;
    if let Some(parent) = parent {
        tx.execute("INSERT OR IGNORE INTO item_collections (item_id, collection_id) SELECT item_id, ?2 FROM item_collections WHERE collection_id = ?1", params![id, parent])?;
    }
    tx.execute("UPDATE collections SET parent_id = ?2 WHERE parent_id = ?1", params![id, parent])?;
    tx.execute("DELETE FROM collections WHERE id = ?1", [id])?;
    reindex_all(&tx, &ids)?;
    tx.commit()?;
    Ok(())
}

// ---------------------------------------------------------------------------------------------
// Bulk edits

#[derive(Debug, Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
pub enum BulkOp {
    Favorite { favorite: bool },
    /// Into one more of the category's collections, keeping the others (an item can be in several,
    /// D-185); none takes the items out of every collection.
    Move { category: String, collection: Option<i64> },
    /// Into this collection too (D-185).
    AddToCollection { collection: i64 },
    /// Out of this collection; the others stay (D-185).
    RemoveFromCollection { collection: i64 },
    SetYear { year: Option<i64> },
    SetSeries { series: Option<String> },
    /// `ltr` or `rtl`: how comics and manga turn their pages.
    SetDirection { direction: String },
    /// `square` or `disc` (music), `poster` or `landscape` (video); none goes back to the default.
    SetCoverShape { shape: Option<String> },
    /// The color of a cover without artwork (`#rrggbb`); none goes back to the neutral one.
    SetCoverColor { color: Option<String> },
    /// Every selected track to the end of a playlist (music only).
    AddToPlaylist { playlist: i64 },
}

/// What a selection allows beyond the actions every item takes (favorites, tags, shelves, moving,
/// the year, a cover image or color, removing). Each holds only when every selected item supports
/// it (D-027); the bulk bar shows these, and `apply_bulk` refuses anything else.
#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BulkActions {
    /// Music tracks, all of them: "Add to playlist".
    pub playlist: bool,
    /// The cover shapes all of them can take: music square or CD, Videos horizontal or vertical;
    /// none when Movies & Series (always vertical) or different kinds are selected.
    pub cover_shapes: Vec<&'static str>,
    /// Books and comics: a series name.
    pub series: bool,
    /// Comics and manga: the reading direction.
    pub direction: bool,
    /// How many are online items that can be downloaded (D-133): not Spotify's (DRM), not a whole
    /// playlist saved as one link.
    pub download: i64,
    /// How many are games' clips or screenshots, linked to their games (D-295): with any among
    /// them, only Favorite, Not favorite and Add to collection.
    pub game_media: i64,
}

pub fn bulk_actions(conn: &Connection, ids: &[i64]) -> AppResult<BulkActions> {
    let list = serde_json::to_string(ids).map_err(|e| AppError::msg(e.to_string()))?;
    let (total, tracks, videos, music, books, comics, download, game_media): (i64, i64, i64, i64, i64, i64, i64, i64) = conn.query_row(
        concat!(
        "SELECT count(*), \
           coalesce(sum(c.handler = 'audio' AND EXISTS (SELECT 1 FROM parts p WHERE p.item_id = i.id AND p.kind = 'track') \
                        AND NOT ", crate::library::online_only!(), "), 0), \
           coalesce(sum(c.handler = 'video'), 0), coalesce(sum(c.handler = 'audio'), 0), \
           coalesce(sum(c.handler IN ('book', 'comic')), 0), coalesce(sum(c.handler = 'comic' OR json_extract(i.metadata, '$.kind') IN ('comic', 'manga')), 0), \
           coalesce(sum(EXISTS (SELECT 1 FROM online_sources o WHERE o.item_id = i.id AND o.downloaded = 0 AND o.provider <> 'spotify' AND o.kind NOT IN ('playlist', 'album'))), 0), \
           coalesce(sum(EXISTS (SELECT 1 FROM game_media gm WHERE gm.item_id = i.id AND gm.game_id IS NOT NULL)), 0) \
         FROM items i JOIN categories c ON c.id = i.category_id WHERE i.id IN (SELECT value FROM json_each(?1))"
        ),
        [list],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?, row.get(6)?, row.get(7)?)),
    )?;
    if total == 0 {
        return Ok(BulkActions::default());
    }
    Ok(BulkActions {
        playlist: tracks == total,
        cover_shapes: if music == total {
            vec!["square", "disc"]
        } else if videos == total {
            vec!["landscape", "poster"]
        } else {
            Vec::new()
        },
        series: books == total,
        direction: comics == total,
        download,
        game_media,
    })
}

#[tauri::command]
pub async fn items_bulk_actions(state: State<'_, AppState>, ids: Vec<i64>) -> AppResult<BulkActions> {
    with_library(&state, move |library| library.db.with(|conn| bulk_actions(conn, &ids))).await
}

/// Applies `ops` to every item in `ids`, all or nothing.
#[tauri::command]
pub async fn items_bulk(state: State<'_, AppState>, ids: Vec<i64>, ops: Vec<BulkOp>) -> AppResult<usize> {
    if ids.is_empty() {
        return Ok(0);
    }
    with_library(&state, move |library| library.db.with(|conn| apply_bulk(conn, &ids, &ops))).await
}

pub fn apply_bulk(conn: &mut Connection, ids: &[i64], ops: &[BulkOp]) -> AppResult<usize> {
    let tx = conn.transaction()?;
    let allowed = bulk_actions(&tx, ids)?;
    let unfit = || AppError::msg("That doesn't apply to every selected item.");
    for op in ops {
        // A game's clips and screenshots (D-295): favorites and collections only (one's own quick menu
        // takes it out of a collection too).
        if allowed.game_media > 0 && !matches!(op, BulkOp::Favorite { .. } | BulkOp::AddToCollection { .. } | BulkOp::RemoveFromCollection { .. } | BulkOp::Move { collection: Some(_), .. }) {
            return Err(AppError::msg("Games' clips and screenshots take only Favorite, Not favorite and Add to collection here. To unlink them, move them to another game or return them to your Library, use Arcade › Configuration › Game Media."));
        }
        let fits = match op {
            BulkOp::SetCoverShape { shape: Some(shape) } => allowed.cover_shapes.contains(&shape.as_str()) || !["square", "disc", "poster", "landscape"].contains(&shape.as_str()),
            BulkOp::SetSeries { .. } => allowed.series,
            BulkOp::SetDirection { .. } => allowed.direction,
            BulkOp::AddToPlaylist { .. } => allowed.playlist,
            _ => true,
        };
        if !fits {
            return Err(unfit());
        }
    }
    let touch = concat!("UPDATE items SET updated_at = ", now!(), " WHERE id = ?1");
    let mut searchable = false;
    for op in ops {
        match op {
            BulkOp::Favorite { favorite } => {
                for id in ids {
                    // Online music is never a favorite (D-185, D-247): left as it is.
                    if *favorite && crate::library::online_music(&tx, *id)? {
                        continue;
                    }
                    tx.execute(concat!("UPDATE items SET is_favorite = ?2, updated_at = ", now!(), " WHERE id = ?1"), params![id, favorite])?;
                    tx.execute("UPDATE parts SET is_favorite = ?2 WHERE item_id = ?1 AND kind = 'track'", params![id, favorite])?;
                }
            }
            BulkOp::Move { category, collection } => {
                let category = category_id(&tx, category)?;
                if let Some(collection) = collection {
                    if collection_category(&tx, *collection)? != category {
                        return Err(AppError::msg("That collection belongs to another category."));
                    }
                }
                // Items stay in their category (D-126): a move is into one of its collections.
                for id in ids {
                    let own: i64 = tx.query_row("SELECT category_id FROM items WHERE id = ?1", [id], |row| row.get(0))?;
                    if own != category {
                        return Err(AppError::msg("Items stay in their category; they can move into one of its collections."));
                    }
                }
                match collection {
                    Some(collection) => {
                        unlocked(&tx, *collection)?;
                        collect_all(&tx, ids, *collection)?
                    }
                    None => {
                        for id in ids {
                            // Out of every collection but its game's (D-274).
                            tx.execute("DELETE FROM item_collections WHERE item_id = ?1 AND collection_id NOT IN (SELECT id FROM collections WHERE kind = 'game')", [id])?;
                            tx.execute(touch, [id])?;
                        }
                    }
                }
                searchable = true;
            }
            BulkOp::AddToCollection { collection } => {
                unlocked(&tx, *collection)?;
                let category = collection_category(&tx, *collection)?;
                for id in ids {
                    let own: i64 = tx.query_row("SELECT category_id FROM items WHERE id = ?1", [id], |row| row.get(0))?;
                    if own != category {
                        return Err(AppError::msg("That collection belongs to another category."));
                    }
                }
                collect_all(&tx, ids, *collection)?;
                searchable = true;
            }
            BulkOp::RemoveFromCollection { collection } => {
                unlocked(&tx, *collection)?;
                for id in ids {
                    tx.execute("DELETE FROM item_collections WHERE item_id = ?1 AND collection_id = ?2", params![id, collection])?;
                    tx.execute(touch, [id])?;
                }
                searchable = true;
            }
            BulkOp::SetYear { year } => {
                if year.is_some_and(|y| !(0..=3000).contains(&y)) {
                    return Err(AppError::msg("Year should be a whole number, like 1927."));
                }
                for id in ids {
                    tx.execute(concat!("UPDATE items SET year = ?2, updated_at = ", now!(), " WHERE id = ?1"), params![id, year])?;
                }
            }
            BulkOp::SetSeries { series } => {
                let series = series.as_deref().and_then(|s| clean_name(s, 200));
                for id in ids {
                    match &series {
                        Some(series) => tx.execute("UPDATE items SET metadata = json_set(metadata, '$.series', ?2) WHERE id = ?1", params![id, series])?,
                        None => tx.execute("UPDATE items SET metadata = json_remove(metadata, '$.series') WHERE id = ?1", [id])?,
                    };
                    tx.execute(touch, [id])?;
                }
                searchable = true;
            }
            BulkOp::SetDirection { direction } => {
                if direction != "ltr" && direction != "rtl" {
                    return Err(AppError::msg("Reading direction is either left to right or right to left."));
                }
                for id in ids {
                    tx.execute("UPDATE items SET metadata = json_set(metadata, '$.readingDirection', ?2) WHERE id = ?1", params![id, direction])?;
                }
            }
            BulkOp::SetCoverShape { shape } => match shape.as_deref() {
                None => {
                    for id in ids {
                        tx.execute("UPDATE items SET metadata = json_remove(metadata, '$.coverShape') WHERE id = ?1", [id])?;
                    }
                }
                Some(shape @ ("square" | "disc" | "poster" | "landscape")) => {
                    // Each kind takes only its own shapes: music square or a CD, videos and Movies & Series
                    // horizontal or vertical (D-174; Movies & Series were only vertical before).
                    let fits = match shape {
                        "square" | "disc" => "c.handler = 'audio'",
                        _ => "c.handler = 'video'",
                    };
                    for id in ids {
                        tx.execute(
                            &format!(
                                "UPDATE items SET metadata = json_set(metadata, '$.coverShape', ?2) WHERE id = ?1                                  AND EXISTS (SELECT 1 FROM categories c WHERE c.id = items.category_id AND {fits})"
                            ),
                            params![id, shape],
                        )?;
                    }
                }
                Some(_) => return Err(AppError::msg("That isn't a cover shape.")),
            },
            BulkOp::AddToPlaylist { playlist } => {
                let mut parts = Vec::with_capacity(ids.len());
                for id in ids {
                    let part: Option<i64> = tx
                        .query_row("SELECT id FROM parts WHERE item_id = ?1 AND kind = 'track' ORDER BY position LIMIT 1", [id], |row| row.get(0))
                        .optional()?;
                    parts.extend(part);
                }
                crate::music::append_to_playlist(&tx, *playlist, &parts)?;
            }
            BulkOp::SetCoverColor { color } => {
                if let Some(color) = color {
                    if color.len() != 7 || !color.starts_with('#') || !color[1..].chars().all(|c| c.is_ascii_hexdigit()) {
                        return Err(AppError::msg("That isn't a color."));
                    }
                }
                // Only covers without artwork use it; artwork brings its own color.
                for id in ids {
                    tx.execute("UPDATE items SET cover_color = ?2 WHERE id = ?1 AND cover_key IS NULL", params![id, color])?;
                }
            }
        }
    }
    if searchable {
        reindex_all(&tx, ids)?;
    }
    tx.commit()?;
    Ok(ids.len())
}


/// Puts every item in `collection` too. Online music stays out of collections (D-185, D-244), as out
/// of favorites and playlists: with items of one's own it's left out, alone it's refused.
fn collect_all(tx: &Connection, ids: &[i64], collection: i64) -> AppResult<()> {
    let mut added = 0;
    for id in ids {
        if collect(tx, *id, collection)? {
            added += 1;
        }
    }
    if added == 0 && !ids.is_empty() {
        return Err(AppError::msg("Online music can't go in a collection: it plays in its service's player, not from a copy of your own."));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    fn item(conn: &Connection, category: &str, title: &str) -> i64 {
        conn.execute(
            "INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = ?1), ?2, ?3)",
            params![category, title, sort_key(title)],
        )
        .unwrap();
        let id = conn.last_insert_rowid();
        reindex(conn, id).unwrap();
        id
    }

    fn search(conn: &Connection, text: &str) -> Vec<i64> {
        let expr = crate::library::fts_query(text).unwrap();
        conn.prepare("SELECT rowid FROM items_fts WHERE items_fts MATCH ?1 ORDER BY rowid")
            .unwrap()
            .query_map([expr], |row| row.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap()
    }

    #[test]
    fn collections_are_one_level_and_delete_without_losing_items() {
        let mut conn = db::memory();
        let piece = create_collection(&conn, "books", None, "One Piece").unwrap();
        // One level only (D-090): nothing goes inside a collection but items.
        assert!(create_collection(&conn, "books", Some(piece), "East Blue").is_err());
        let other = create_collection(&conn, "books", None, "Naruto").unwrap();
        assert!(move_collection(&mut conn, other, Some(piece)).is_err());
        let volume = item(&conn, "books", "Volume 1");
        apply_bulk(&mut conn, &[volume], &[BulkOp::Move { category: "books".into(), collection: Some(piece) }]).unwrap();

        // Search finds the item through its collection, and the collection counts it.
        assert_eq!(search(&conn, "one piece"), vec![volume]);
        let level = collections(&conn, "books", None).unwrap();
        let found = level.children.iter().find(|c| c.id == piece).unwrap();
        assert_eq!((found.item_count, found.child_count), (1, 0));

        // No moving into another category's collection, nor into another category (D-126).
        let films = create_collection(&conn, "video", None, "Classics").unwrap();
        assert!(apply_bulk(&mut conn, &[volume], &[BulkOp::Move { category: "books".into(), collection: Some(films) }]).is_err());
        assert!(apply_bulk(&mut conn, &[volume], &[BulkOp::Move { category: "video".into(), collection: None }]).is_err());

        // Deleting a collection leaves its items in the category.
        delete_collection(&mut conn, piece).unwrap();
        assert!(item_collections(&conn, volume).unwrap().is_empty());
        assert_eq!(search(&conn, "one piece"), Vec::<i64>::new());
    }

    #[test]
    fn games_clips_and_screenshots_take_only_favorite_and_collections_in_bulk() {
        let mut conn = db::memory();
        let shot = item(&conn, "pictures", "Victory");
        let photo = item(&conn, "pictures", "Beach");
        conn.execute("INSERT INTO arcade_games (path, platform, title, sort_title) VALUES ('/f.exe', 'pc', 'Fortnite', 'fortnite')", []).unwrap();
        let game = conn.last_insert_rowid();
        conn.execute("INSERT INTO game_media (path, game_id, item_id, source, kind, added_at) VALUES ('/v.png', ?1, ?2, 'medal', 'picture', '2026-01-01')", params![game, shot]).unwrap();
        // Linked to its game (D-295): counted, and only Favorite and collections are taken.
        assert_eq!(bulk_actions(&conn, &[shot, photo]).unwrap().game_media, 1);
        let album = create_collection(&conn, "pictures", None, "Wins").unwrap();
        apply_bulk(&mut conn, &[shot, photo], &[BulkOp::Favorite { favorite: true }]).unwrap();
        apply_bulk(&mut conn, &[shot, photo], &[BulkOp::AddToCollection { collection: album }]).unwrap();
        apply_bulk(&mut conn, &[shot, photo], &[BulkOp::RemoveFromCollection { collection: album }]).unwrap();
        apply_bulk(&mut conn, &[shot], &[BulkOp::Move { category: "pictures".into(), collection: Some(album) }]).unwrap();
        for refused in [
            BulkOp::SetYear { year: Some(2020) },
            BulkOp::SetCoverColor { color: Some("#112233".into()) },
            BulkOp::Move { category: "pictures".into(), collection: None },
        ] {
            assert!(apply_bulk(&mut conn, &[shot, photo], &[refused]).is_err());
        }
        // Nothing of a refused change is applied, to either of them.
        let years: i64 = conn.query_row("SELECT count(*) FROM items WHERE year IS NOT NULL", [], |r| r.get(0)).unwrap();
        assert_eq!(years, 0);
        // Unlinked (back in the Library), it takes every action again.
        conn.execute("UPDATE game_media SET game_id = NULL, pinned = 1", []).unwrap();
        assert_eq!(bulk_actions(&conn, &[shot]).unwrap().game_media, 0);
        apply_bulk(&mut conn, &[shot], &[BulkOp::SetYear { year: Some(2020) }]).unwrap();
    }

    #[test]
    fn an_item_can_be_in_several_collections() {
        let mut conn = db::memory();
        let favourites = create_collection(&conn, "videos", None, "Favourites").unwrap();
        let summer = create_collection(&conn, "videos", None, "Summer").unwrap();
        let clip = item(&conn, "videos", "Beach day");
        // In two collections (D-185): each counts it and lists it, and search finds it by either.
        apply_bulk(&mut conn, &[clip], &[BulkOp::AddToCollection { collection: favourites }]).unwrap();
        apply_bulk(&mut conn, &[clip], &[BulkOp::Move { category: "videos".into(), collection: Some(summer) }]).unwrap();
        let names: Vec<String> = item_collections(&conn, clip).unwrap().into_iter().map(|c| c.name).collect();
        assert_eq!(names, ["Favourites", "Summer"]);
        let level = collections(&conn, "videos", None).unwrap();
        assert!(level.children.iter().all(|c| c.item_count == 1));
        assert_eq!(search(&conn, "summer"), vec![clip]);
        // Adding it again changes nothing; out of one, it stays in the other.
        apply_bulk(&mut conn, &[clip], &[BulkOp::AddToCollection { collection: summer }]).unwrap();
        apply_bulk(&mut conn, &[clip], &[BulkOp::RemoveFromCollection { collection: favourites }]).unwrap();
        assert_eq!(item_collections(&conn, clip).unwrap().into_iter().map(|c| c.id).collect::<Vec<_>>(), [summer]);
        // Deleting a collection takes it out of that one only.
        apply_bulk(&mut conn, &[clip], &[BulkOp::AddToCollection { collection: favourites }]).unwrap();
        delete_collection(&mut conn, summer).unwrap();
        assert_eq!(item_collections(&conn, clip).unwrap().into_iter().map(|c| c.id).collect::<Vec<_>>(), [favourites]);
        // None takes it out of every collection; another category's collection is refused.
        apply_bulk(&mut conn, &[clip], &[BulkOp::Move { category: "videos".into(), collection: None }]).unwrap();
        assert!(item_collections(&conn, clip).unwrap().is_empty());
        let books = create_collection(&conn, "books", None, "Shelf").unwrap();
        assert!(apply_bulk(&mut conn, &[clip], &[BulkOp::AddToCollection { collection: books }]).is_err());
        // An online video goes in one (D-244); online music in none.
        let link = item(&conn, "videos", "A link");
        conn.execute("INSERT INTO online_sources (item_id, provider, service, kind, external_id, url) VALUES (?1, 'youtube', 'YouTube', 'video', 'v1', 'https://example.com/v')", [link]).unwrap();
        apply_bulk(&mut conn, &[link], &[BulkOp::AddToCollection { collection: favourites }]).unwrap();
        assert_eq!(item_collections(&conn, link).unwrap().into_iter().map(|c| c.id).collect::<Vec<_>>(), [favourites]);
        // A network copy in Movies & Series too.
        let shelf = create_collection(&conn, "video", None, "Shelf").unwrap();
        let copy = item(&conn, "video", "A network copy");
        conn.execute("INSERT INTO online_sources (item_id, provider, service, kind, external_id, url) VALUES (?1, 'network', 'dx-server', 'film', 'u', 'http://dx-server/watch/1')", [copy]).unwrap();
        apply_bulk(&mut conn, &[copy], &[BulkOp::AddToCollection { collection: shelf }]).unwrap();
        assert_eq!(item_collections(&conn, copy).unwrap().len(), 1);
        // Both can be favorites (D-247); an online song can't.
        let song = item(&conn, "music", "An online song");
        conn.execute("INSERT INTO online_sources (item_id, provider, service, kind, external_id, url) VALUES (?1, 'youtube', 'YouTube', 'video', 'v2', 'https://example.com/s')", [song]).unwrap();
        apply_bulk(&mut conn, &[link, copy, song], &[BulkOp::Favorite { favorite: true }]).unwrap();
        let favorite = |id: i64| -> bool { conn.query_row("SELECT is_favorite FROM items WHERE id = ?1", [id], |row| row.get(0)).unwrap() };
        assert!(favorite(link) && favorite(copy) && !favorite(song));
    }

    #[test]
    fn selections_offer_only_what_every_item_takes() {
        let mut conn = db::memory();
        let songs: Vec<i64> = (0..5)
            .map(|n| {
                let id = item(&conn, "music", &format!("Song {n}"));
                conn.execute("INSERT INTO parts (item_id, kind, number) VALUES (?1, 'track', 1)", [id]).unwrap();
                id
            })
            .collect();
        let clip = item(&conn, "videos", "Clip");
        let film = item(&conn, "video", "Film");
        let actions = bulk_actions(&conn, &songs).unwrap();
        assert!(actions.playlist);
        assert_eq!(actions.cover_shapes, ["square", "disc"]);
        // One video among the songs and "Add to playlist" is gone; without it, it's back.
        let mixed = [songs.clone(), vec![clip]].concat();
        let actions = bulk_actions(&conn, &mixed).unwrap();
        assert!(!actions.playlist && actions.cover_shapes.is_empty());
        assert_eq!(bulk_actions(&conn, &[clip]).unwrap().cover_shapes, ["landscape", "poster"]);
        // Movies & Series take the same two shapes as Videos (D-174).
        assert_eq!(bulk_actions(&conn, &[clip, film]).unwrap().cover_shapes, ["landscape", "poster"]);
        // The core refuses what doesn't fit, and adds what does.
        conn.execute("INSERT INTO playlists (id, name) VALUES (1, 'Mix')", []).unwrap();
        assert!(apply_bulk(&mut conn, &mixed, &[BulkOp::AddToPlaylist { playlist: 1 }]).is_err());
        apply_bulk(&mut conn, &songs, &[BulkOp::AddToPlaylist { playlist: 1 }]).unwrap();
        let count: i64 = conn.query_row("SELECT count(*) FROM playlist_tracks WHERE playlist_id = 1", [], |row| row.get(0)).unwrap();
        assert_eq!(count, 5);
        // General actions take any mix.
        apply_bulk(&mut conn, &mixed, &[BulkOp::Favorite { favorite: true }]).unwrap();
    }
}
