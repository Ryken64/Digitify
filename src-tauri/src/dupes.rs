//! Duplicates (D-268): the same thing in the library more than once, to keep one and let the others
//! go. Three kinds: the same file content (any category), the same picture at another size or in
//! another format (by how it looks, from its thumbnail), and the same song in two files (same title
//! and artist, lengths within two seconds). Only items of one file are compared, so letting one go
//! never takes away other files with it; letting one go is Remove (out of Digitify, the file kept
//! where it is; a copy Digitify made in its own folder goes to the Recycle Bin).

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use rayon::prelude::*;
use serde::Serialize;
use tauri::State;

use crate::error::AppResult;
use crate::library::with_library;
use crate::tools::norm;
use crate::AppState;

/// How far apart two pictures' hashes may be (of 64 bits) and still look the same.
const SIMILAR_BITS: u32 = 6;
/// How far apart two songs' lengths may be, in milliseconds.
const SONG_SLACK_MS: i64 = 2000;
/// Past this many pictures, only identical ones are looked for (the comparison grows as its square).
const MAX_PICTURES: usize = 40_000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Duplicate {
    pub item_id: i64,
    pub title: String,
    pub category: String,
    /// The category's type, for the cover's fallback icon.
    pub handler: String,
    pub path: String,
    pub size: Option<i64>,
    /// A copy in the library's own folder, which goes to the Recycle Bin with the item.
    pub managed: bool,
    pub missing: bool,
    pub cover_key: Option<String>,
    pub added_at: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub duration_ms: Option<i64>,
    pub artist: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateGroup {
    /// `identical` (same content), `picture` (looks the same) or `song` (same song, other file).
    pub kind: &'static str,
    pub items: Vec<Duplicate>,
    /// The one suggested to keep: the biggest picture, the largest file, else the first added.
    pub keep: usize,
}

/// One item of one file, as compared.
#[derive(Debug, Clone, Default)]
struct Entry {
    item_id: i64,
    title: String,
    category: String,
    handler: String,
    stored: String,
    storage: String,
    size: Option<i64>,
    hash: Option<String>,
    ok: bool,
    cover_key: Option<String>,
    added_at: String,
    artist: Option<String>,
    duration_ms: Option<i64>,
}

/// A picture's look as 64 bits (a difference hash): each bit says whether a spot of a 9×8
/// greyscale copy is brighter than the one to its right. Resizing or re-encoding barely changes it.
pub fn dhash(image: &image::DynamicImage) -> u64 {
    let small = image.resize_exact(9, 8, image::imageops::FilterType::Triangle).to_luma8();
    let mut bits = 0u64;
    for y in 0..8 {
        for x in 0..8 {
            bits = (bits << 1) | u64::from(small.get_pixel(x, y)[0] > small.get_pixel(x + 1, y)[0]);
        }
    }
    bits
}

/// A picture's look: its difference hash, its width ÷ height and its average color (pictures with
/// no detail, all of one color, have the same hash whatever the color).
#[derive(Debug, Clone, Copy, PartialEq)]
struct Look {
    hash: u64,
    ratio: f64,
    color: [u8; 3],
}

impl Look {
    fn like(&self, other: &Look) -> bool {
        (self.hash ^ other.hash).count_ones() <= SIMILAR_BITS
            && (self.ratio / other.ratio - 1.0).abs() < 0.06
            && self.color.iter().zip(other.color).all(|(a, b)| a.abs_diff(b) <= 20)
    }
}

/// A picture's look, from its thumbnail when there is one; remembered
/// for the session by what was read.
fn look(path: &Path) -> Option<Look> {
    static SEEN: OnceLock<Mutex<HashMap<PathBuf, Look>>> = OnceLock::new();
    let seen = SEEN.get_or_init(Default::default);
    if let Some(found) = seen.lock().ok().and_then(|map| map.get(path).copied()) {
        return Some(found);
    }
    let image = image::ImageReader::open(path).ok()?.with_guessed_format().ok()?.decode().ok()?;
    let mean = image.resize_exact(1, 1, image::imageops::FilterType::Triangle).to_rgb8().get_pixel(0, 0).0;
    let found = Look { hash: dhash(&image), ratio: image.width() as f64 / image.height().max(1) as f64, color: mean };
    if let Ok(mut map) = seen.lock() {
        map.insert(path.to_path_buf(), found);
    }
    Some(found)
}

struct Sets(Vec<usize>);

impl Sets {
    fn find(&mut self, i: usize) -> usize {
        let mut root = i;
        while self.0[root] != root {
            root = self.0[root];
        }
        let mut at = i;
        while self.0[at] != root {
            let next = self.0[at];
            self.0[at] = root;
            at = next;
        }
        root
    }
    fn join(&mut self, a: usize, b: usize) {
        let (a, b) = (self.find(a), self.find(b));
        if a != b {
            self.0[a.max(b)] = a.min(b);
        }
    }
}

/// Groups of entries that are the same thing; `looks` holds pictures' looks by entry.
fn group(entries: &[Entry], looks: &HashMap<usize, Look>) -> Vec<Vec<usize>> {
    let mut sets = Sets((0..entries.len()).collect());
    // The same content.
    let mut by_hash: HashMap<(&str, i64), usize> = HashMap::new();
    for (i, entry) in entries.iter().enumerate() {
        if let (Some(hash), Some(size)) = (&entry.hash, entry.size) {
            if size > 0 {
                match by_hash.get(&(hash.as_str(), size)) {
                    Some(&first) => sets.join(first, i),
                    None => {
                        by_hash.insert((hash.as_str(), size), i);
                    }
                }
            }
        }
    }
    // Pictures that look the same, in the same shape.
    let mut pictures: Vec<(usize, Look)> = looks.iter().map(|(&i, &look)| (i, look)).collect();
    pictures.sort_by_key(|p| p.0);
    if pictures.len() <= MAX_PICTURES {
        for (n, (a, look_a)) in pictures.iter().enumerate() {
            for (b, look_b) in &pictures[n + 1..] {
                if look_a.like(look_b) {
                    sets.join(*a, *b);
                }
            }
        }
    }
    // The same song: by title and artist, then by length.
    let mut songs: HashMap<(String, String), Vec<usize>> = HashMap::new();
    for (i, entry) in entries.iter().enumerate() {
        if entry.handler == "audio" && entry.duration_ms.is_some() {
            let title = norm(&entry.title);
            if !title.is_empty() {
                songs.entry((title, norm(entry.artist.as_deref().unwrap_or("")))).or_default().push(i);
            }
        }
    }
    for members in songs.values() {
        for (n, &a) in members.iter().enumerate() {
            for &b in &members[n + 1..] {
                if (entries[a].duration_ms.unwrap_or(0) - entries[b].duration_ms.unwrap_or(0)).abs() <= SONG_SLACK_MS {
                    sets.join(a, b);
                }
            }
        }
    }
    let mut groups: HashMap<usize, Vec<usize>> = HashMap::new();
    for i in 0..entries.len() {
        let root = sets.find(i);
        groups.entry(root).or_default().push(i);
    }
    let mut groups: Vec<Vec<usize>> = groups.into_values().filter(|g| g.len() > 1).collect();
    groups.sort_by_key(|g| g[0]);
    groups
}

fn entries(conn: &rusqlite::Connection) -> AppResult<Vec<Entry>> {
    let mut list: Vec<Entry> = conn
        .prepare(
            "SELECT i.id, i.title, c.name, c.handler, f.path, f.storage, f.size, f.quick_hash, f.status = 'ok', i.cover_key, i.added_at \
             FROM items i JOIN categories c ON c.id = i.category_id JOIN versions v ON v.item_id = i.id JOIN files f ON f.version_id = v.id \
             WHERE (SELECT count(*) FROM files f2 JOIN versions v2 ON v2.id = f2.version_id WHERE v2.item_id = i.id) = 1 \
             ORDER BY i.added_at, i.id",
        )?
        .query_map([], |row| {
            Ok(Entry {
                item_id: row.get(0)?,
                title: row.get(1)?,
                category: row.get(2)?,
                handler: row.get(3)?,
                stored: row.get(4)?,
                storage: row.get(5)?,
                size: row.get(6)?,
                hash: row.get(7)?,
                ok: row.get(8)?,
                cover_key: row.get(9)?,
                added_at: row.get(10)?,
                ..Entry::default()
            })
        })?
        .collect::<Result<_, _>>()?;
    let songs: HashMap<i64, (Option<String>, Option<i64>)> = crate::music::tracks(conn, &Default::default())?
        .into_iter()
        .filter(|t| !t.online)
        .map(|t| (t.item_id, (t.artist, t.duration_ms)))
        .collect();
    for entry in list.iter_mut().filter(|e| e.handler == "audio") {
        if let Some((artist, duration)) = songs.get(&entry.item_id) {
            entry.artist = artist.clone();
            entry.duration_ms = *duration;
        }
    }
    Ok(list)
}

pub fn find(conn: &rusqlite::Connection, folder: &crate::library_folder::LibraryFolder) -> AppResult<Vec<DuplicateGroup>> {
    let list = entries(conn)?;
    let thumbs = folder.thumbs_dir();
    let looks: HashMap<usize, Look> = list
        .par_iter()
        .enumerate()
        .filter(|(_, e)| e.handler == "image" && e.ok)
        .filter_map(|(i, e)| {
            let thumb = e.cover_key.as_ref().map(|key| thumbs.join(format!("{key}.jpg"))).filter(|p| p.is_file());
            let source = thumb.unwrap_or_else(|| folder.resolve(&e.stored, &e.storage));
            look(&source).map(|found| (i, found))
        })
        .collect();
    let mut groups = Vec::new();
    for members in group(&list, &looks) {
        let same = members.iter().all(|&i| list[i].hash.is_some() && list[i].hash == list[members[0]].hash && list[i].size == list[members[0]].size);
        let kind = if same {
            "identical"
        } else if members.iter().all(|&i| list[i].handler == "audio") {
            "song"
        } else {
            "picture"
        };
        let items: Vec<Duplicate> = members
            .iter()
            .map(|&i| {
                let e = &list[i];
                let path = folder.resolve(&e.stored, &e.storage);
                let (width, height) = if e.handler == "image" {
                    imagesize::size(&path).map(|s| (Some(s.width as u32), Some(s.height as u32))).unwrap_or((None, None))
                } else {
                    (None, None)
                };
                Duplicate {
                    item_id: e.item_id,
                    title: e.title.clone(),
                    category: e.category.clone(),
                    handler: e.handler.clone(),
                    path: path.to_string_lossy().into_owned(),
                    size: e.size,
                    managed: e.storage == "managed",
                    missing: !e.ok,
                    cover_key: e.cover_key.clone(),
                    added_at: e.added_at.clone(),
                    width,
                    height,
                    duration_ms: e.duration_ms,
                    artist: e.artist.clone(),
                }
            })
            .collect();
        let keep = suggest(&items);
        groups.push(DuplicateGroup { kind, items, keep });
    }
    Ok(groups)
}

/// The one to keep: a file that's there, the most pixels, then the largest, then the first added.
fn suggest(items: &[Duplicate]) -> usize {
    let mut best = 0;
    for (i, item) in items.iter().enumerate().skip(1) {
        let score = |d: &Duplicate| (!d.missing, u64::from(d.width.unwrap_or(0)) * u64::from(d.height.unwrap_or(0)), d.size.unwrap_or(0));
        if score(item) > score(&items[best]) {
            best = i;
        }
    }
    best
}

/// Everything in the library more than once (D-268).
#[tauri::command]
pub async fn library_duplicates(state: State<'_, AppState>) -> AppResult<Vec<DuplicateGroup>> {
    with_library(&state, |library| library.db.with(|conn| find(conn, &library.folder))).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_compare_by_letters_and_digits() {
        assert_eq!(norm("Grand Theft Auto V"), "grandtheftautov");
        assert_eq!(norm("Pokémon: X & Y!"), "pokémonxy");
    }

    fn entry(title: &str, handler: &str) -> Entry {
        Entry { title: title.into(), handler: handler.into(), ok: true, ..Entry::default() }
    }

    #[test]
    fn a_picture_resized_and_reencoded_looks_the_same() {
        let mut picture = image::RgbImage::new(320, 200);
        for (x, y, pixel) in picture.enumerate_pixels_mut() {
            *pixel = image::Rgb([(x * 255 / 320) as u8, (y * 255 / 200) as u8, ((x + y) % 97) as u8]);
        }
        let big = image::DynamicImage::ImageRgb8(picture);
        let small = big.resize(96, 60, image::imageops::FilterType::Lanczos3);
        let mut jpeg = Vec::new();
        small.write_to(&mut std::io::Cursor::new(&mut jpeg), image::ImageFormat::Jpeg).unwrap();
        let reread = image::load_from_memory(&jpeg).unwrap();
        assert!((dhash(&big) ^ dhash(&reread)).count_ones() <= SIMILAR_BITS);
        let other = image::DynamicImage::ImageRgb8(image::RgbImage::from_fn(320, 200, |x, y| image::Rgb([((319 - x) * 255 / 320) as u8, (y % 50 * 5) as u8, 0])));
        assert!((dhash(&big) ^ dhash(&other)).count_ones() > SIMILAR_BITS);
    }

    #[test]
    fn groups_the_same_content_pictures_and_songs() {
        let mut list = vec![
            Entry { hash: Some("h".into()), size: Some(10), ..entry("Dune", "book") },
            Entry { hash: Some("h".into()), size: Some(10), ..entry("Dune copy", "book") },
            entry("Beach", "image"),
            entry("Beach small", "image"),
            entry("Tall beach", "image"),
            Entry { artist: Some("The Band".into()), duration_ms: Some(200_000), ..entry("Breeze", "audio") },
            Entry { artist: Some("the band".into()), duration_ms: Some(201_500), ..entry("Breeze!", "audio") },
            Entry { artist: Some("The Band".into()), duration_ms: Some(260_000), ..entry("Breeze", "audio") },
            entry("Orange", "image"),
            entry("Coral", "image"),
        ];
        for (i, e) in list.iter_mut().enumerate() {
            e.item_id = i as i64;
        }
        let look = |hash, ratio, color| Look { hash, ratio, color };
        let looks = HashMap::from([
            (2, look(0xF0F0u64, 1.5, [200, 120, 40])),
            (3, look(0xF0F1, 1.52, [205, 118, 44])),
            (4, look(0xF0F0, 0.7, [200, 120, 40])),
            // All of one color: the same hash as any other, but another color.
            (8, look(0, 1.6, [240, 140, 60])),
            (9, look(0, 1.6, [250, 100, 70])),
        ]);
        let groups = group(&list, &looks);
        assert_eq!(groups, vec![vec![0, 1], vec![2, 3], vec![5, 6]]);
    }
}
