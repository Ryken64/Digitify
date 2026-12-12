//! The personal profile (D-149): a name, a line about yourself, a picture and a banner, kept on this
//! computer beside Digitify's settings (`<config>/profile`), never online and with no account. The
//! profile page shows them with the library's statistics and achievements; its share card is drawn
//! by the app and saved here as a PNG where the user chooses.

use std::path::{Path, PathBuf};

use image::{imageops::FilterType, DynamicImage};
use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use tauri::{ipc::Request, AppHandle, State};

use crate::error::{AppError, AppResult};
use crate::tools::percent_decode;
use crate::AppState;

/// The pictures are kept whole (D-150), no bigger than this, and framed by their view. A GIF is
/// kept as it is (D-320), so it moves, up to `MOST_GIF`.
const AVATAR: u32 = 1200;
const BANNER: u32 = 2400;

/// How a picture sits in its frame (D-150): how much it's zoomed in (1 to 4) and which point of it
/// is in the middle (0 to 100 % across and down).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
pub struct View {
    pub zoom: f32,
    pub x: f32,
    pub y: f32,
}

impl Default for View {
    fn default() -> Self {
        View { zoom: 1.0, x: 50.0, y: 50.0 }
    }
}

impl View {
    fn clean(self) -> View {
        let finite = |v: f32, fallback: f32| if v.is_finite() { v } else { fallback };
        View { zoom: finite(self.zoom, 1.0).clamp(1.0, 4.0), x: finite(self.x, 50.0).clamp(0.0, 100.0), y: finite(self.y, 50.0).clamp(0.0, 100.0) }
    }
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Texts {
    name: String,
    motto: String,
    avatar_view: View,
    banner_view: View,
    /// The picture's frame (D-150): its shape and the ring around it.
    shape: String,
    ring: String,
}

const SHAPES: &[&str] = &["circle", "rounded", "hexagon"];
const RINGS: &[&str] = &["rainbow", "accent", "gold", "none"];

/// The profile as the app shows it: the pictures as data URLs, ready to draw.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub name: String,
    pub motto: String,
    pub avatar: Option<String>,
    pub banner: Option<String>,
    pub avatar_view: View,
    pub banner_view: View,
    pub shape: String,
    pub ring: String,
}

fn dir(app: &AppHandle) -> AppResult<PathBuf> {
    Ok(crate::config::config_dir(app)?.join("profile"))
}

fn read_texts(dir: &Path) -> Texts {
    std::fs::read_to_string(dir.join("profile.json")).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default()
}

fn picture(dir: &Path, kind: &str) -> Option<String> {
    if let Ok(bytes) = std::fs::read(dir.join(format!("{kind}.gif"))) {
        return Some(format!("data:image/gif;base64,{}", crate::tools::base64(&bytes)));
    }
    let bytes = std::fs::read(dir.join(format!("{kind}.jpg"))).ok()?;
    Some(format!("data:image/jpeg;base64,{}", crate::tools::base64(&bytes)))
}

/// The most a GIF kept as it is may weigh (D-320).
const MOST_GIF: usize = 20 * 1024 * 1024;

/// A picture kept as the profile's `name` (D-150, D-320): a GIF as it is, so it moves; anything
/// else whole as a JPEG, no bigger than `size`. Whichever it was before goes.
fn keep(dir: &Path, name: &str, size: u32, bytes: &[u8]) -> AppResult<()> {
    std::fs::create_dir_all(dir)?;
    let other = if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        if bytes.len() > MOST_GIF {
            return Err(AppError::msg("That GIF is too big for the profile (over 20 MB)."));
        }
        image::load_from_memory(bytes).map_err(|_| AppError::msg("That picture couldn't be read."))?;
        std::fs::write(dir.join(format!("{name}.gif")), bytes)?;
        format!("{name}.jpg")
    } else {
        let picture = image::load_from_memory(bytes).map_err(|_| AppError::msg("That picture couldn't be read."))?;
        std::fs::write(dir.join(format!("{name}.jpg")), bounded(&picture, size)?)?;
        format!("{name}.gif")
    };
    let old = dir.join(other);
    if old.exists() {
        std::fs::remove_file(old)?;
    }
    Ok(())
}

/// A picture of the library's (D-320): its file, when it's a picture on this computer.
fn library_picture(conn: &rusqlite::Connection, folder: &crate::library_folder::LibraryFolder, item: i64) -> AppResult<PathBuf> {
    let file: Option<(String, String)> = conn
        .query_row(
            "SELECT f.path, f.storage FROM files f JOIN versions v ON v.id = f.version_id JOIN items i ON i.id = v.item_id \
             JOIN categories c ON c.id = i.category_id WHERE v.item_id = ?1 AND v.kind = 'digital' AND c.handler = 'image' \
             ORDER BY v.is_primary DESC, f.id LIMIT 1",
            [item],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    let (path, storage) = file.ok_or_else(|| AppError::msg("That isn't a picture in your library."))?;
    let path = folder.resolve(&path, &storage);
    if !path.is_file() {
        return Err(AppError::msg("That picture isn't where it was. Find it again in your library."));
    }
    Ok(path)
}

fn write_texts(dir: &Path, texts: &Texts) -> AppResult<()> {
    std::fs::create_dir_all(dir)?;
    let json = serde_json::to_vec_pretty(texts).map_err(|e| AppError::msg(e.to_string()))?;
    std::fs::write(dir.join("profile.json"), json)?;
    Ok(())
}

fn kind_of(kind: &str) -> AppResult<(&'static str, u32)> {
    match kind {
        "avatar" => Ok(("avatar", AVATAR)),
        "banner" => Ok(("banner", BANNER)),
        _ => Err(AppError::msg("That isn't a part of the profile.")),
    }
}

/// The whole picture, no bigger than `most` on its longer side, as a JPEG.
fn bounded(picture: &DynamicImage, most: u32) -> AppResult<Vec<u8>> {
    let fitted = if picture.width().max(picture.height()) > most { picture.resize(most, most, FilterType::CatmullRom) } else { picture.clone() }.to_rgb8();
    let mut jpeg = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg, 88)
        .encode_image(&fitted)
        .map_err(|e| AppError::msg(format!("The picture couldn't be saved: {e}")))?;
    Ok(jpeg)
}

#[tauri::command]
pub fn profile_get(app: AppHandle) -> AppResult<Profile> {
    let dir = dir(&app)?;
    let texts = read_texts(&dir);
    Ok(Profile {
        name: texts.name,
        motto: texts.motto,
        avatar: picture(&dir, "avatar"),
        banner: picture(&dir, "banner"),
        avatar_view: texts.avatar_view.clean(),
        banner_view: texts.banner_view.clean(),
        shape: if SHAPES.contains(&texts.shape.as_str()) { texts.shape } else { "circle".into() },
        ring: if RINGS.contains(&texts.ring.as_str()) { texts.ring } else { "rainbow".into() },
    })
}

/// The profile's name and its line.
#[tauri::command]
pub fn profile_set_text(app: AppHandle, name: String, motto: String) -> AppResult<()> {
    let dir = dir(&app)?;
    let clean = |text: &str, most: usize| text.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(most).collect::<String>();
    let mut texts = read_texts(&dir);
    texts.name = clean(&name, 40);
    texts.motto = clean(&motto, 120);
    write_texts(&dir, &texts)
}

/// How the picture or the banner sits in its frame (D-150).
#[tauri::command]
pub fn profile_set_view(app: AppHandle, kind: String, view: View) -> AppResult<()> {
    let (name, _) = kind_of(&kind)?;
    let dir = dir(&app)?;
    let mut texts = read_texts(&dir);
    if name == "avatar" {
        texts.avatar_view = view.clean();
    } else {
        texts.banner_view = view.clean();
    }
    write_texts(&dir, &texts)
}

/// The picture's frame (D-150): a circle, a rounded square or a hexagon; a rainbow, accent, gold or no ring.
#[tauri::command]
pub fn profile_set_frame(app: AppHandle, shape: String, ring: String) -> AppResult<()> {
    if !SHAPES.contains(&shape.as_str()) || !RINGS.contains(&ring.as_str()) {
        return Err(AppError::msg("That frame isn't one Digitify has."));
    }
    let dir = dir(&app)?;
    let mut texts = read_texts(&dir);
    texts.shape = shape;
    texts.ring = ring;
    write_texts(&dir, &texts)
}

/// A picture of the user's (`path`) or a cover from the library (`artwork`, its key) as the
/// profile's picture or banner, cut to its shape.
/// A picture of the user's kept in the library's artwork store (D-183: a Home tile's background); its key.
#[tauri::command]
pub async fn artwork_import(state: State<'_, AppState>, path: String) -> AppResult<String> {
    crate::library::with_library(&state, move |library| {
        let bytes = std::fs::read(&path).map_err(|e| AppError::msg(format!("That picture couldn't be read: {e}")))?;
        Ok(crate::artwork::store(&library.folder, &bytes)?.key)
    })
    .await
}

#[tauri::command]
pub async fn profile_set_image(app: AppHandle, state: State<'_, AppState>, kind: String, path: Option<String>, artwork: Option<String>, item: Option<i64>) -> AppResult<()> {
    let (name, size) = kind_of(&kind)?;
    let source = match (path, artwork, item) {
        (Some(path), _, _) => PathBuf::from(path),
        // A picture from Pictures (D-320), a GIF too.
        (None, None, Some(item)) => crate::library::with_library(&state, move |library| library.db.with(|conn| library_picture(conn, &library.folder, item))).await?,
        (None, Some(key), _) => {
            if key.is_empty() || key.len() > 64 || !key.bytes().all(|b| b.is_ascii_alphanumeric()) {
                return Err(AppError::msg("That cover isn't one Digitify knows."));
            }
            state.library()?.folder.covers_dir().join(format!("{key}.jpg"))
        }
        (None, None, None) => return Err(AppError::msg("Choose a picture.")),
    };
    let dir = dir(&app)?;
    crate::library::blocking(move || {
        let bytes = std::fs::read(&source).map_err(|_| AppError::msg("That picture couldn't be read."))?;
        keep(&dir, name, size, &bytes)?;
        // A new picture starts centred, not zoomed.
        let mut texts = read_texts(&dir);
        if name == "avatar" {
            texts.avatar_view = View::default();
        } else {
            texts.banner_view = View::default();
        }
        write_texts(&dir, &texts)
    })
    .await
}

#[tauri::command]
pub fn profile_clear_image(app: AppHandle, kind: String) -> AppResult<()> {
    let (name, _) = kind_of(&kind)?;
    for ext in ["jpg", "gif"] {
        let file = dir(&app)?.join(format!("{name}.{ext}"));
        if file.exists() {
            std::fs::remove_file(file)?;
        }
    }
    Ok(())
}

/// Saves the profile's share card (a PNG the app drew, sent as the request's body) where the user
/// chose (the `path` header, from the save dialog).
#[tauri::command]
pub fn profile_save_png(request: Request<'_>) -> AppResult<()> {
    // Headers carry the path percent-encoded (it may hold any character).
    let path = request.headers().get("path").and_then(|v| v.to_str().ok()).map(percent_decode).ok_or_else(|| AppError::msg("Choose where to save the picture."))?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(AppError::msg("The picture didn't arrive."));
    };
    if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err(AppError::msg("That isn't a PNG picture."));
    }
    let path = PathBuf::from(path);
    if !path.extension().is_some_and(|e| e.eq_ignore_ascii_case("png")) {
        return Err(AppError::msg("The picture is saved as a .png file."));
    }
    std::fs::write(path, bytes)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pictures_stay_whole_views_stay_in_range_and_paths_decode() {
        let wide = DynamicImage::new_rgb8(3000, 900);
        let back = image::load_from_memory(&bounded(&wide, AVATAR).unwrap()).unwrap();
        assert_eq!((back.width(), back.height()), (1200, 360), "whole, no bigger than 1200");
        let small = DynamicImage::new_rgb8(400, 600);
        let back = image::load_from_memory(&bounded(&small, BANNER).unwrap()).unwrap();
        assert_eq!((back.width(), back.height()), (400, 600), "a small one isn't enlarged");
        assert_eq!(View { zoom: 9.0, x: -5.0, y: f32::NAN }.clean(), View { zoom: 4.0, x: 0.0, y: 50.0 });
        let old: Texts = serde_json::from_str(r#"{"name":"A","motto":"B"}"#).unwrap();
        assert_eq!((old.avatar_view, old.shape.as_str()), (View::default(), ""), "a profile saved before D-150 reads with the defaults");
        assert!(kind_of("wallpaper").is_err());
        assert_eq!(percent_decode("C%3A%5CUsers%5Cme%5CMi%20perfil%20%C3%B1.png"), "C:\\Users\\me\\Mi perfil ñ.png");
    }

    #[test]
    fn a_gif_is_kept_as_it_is_and_takes_the_place_of_a_photo() {
        let dir = std::env::temp_dir().join(format!("digitify-profile-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let mut png = Vec::new();
        DynamicImage::new_rgb8(40, 20).write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png).unwrap();
        keep(&dir, "avatar", AVATAR, &png).unwrap();
        assert!(picture(&dir, "avatar").unwrap().starts_with("data:image/jpeg;"));
        let mut gif = Vec::new();
        DynamicImage::new_rgba8(8, 8).write_to(&mut std::io::Cursor::new(&mut gif), image::ImageFormat::Gif).unwrap();
        keep(&dir, "avatar", AVATAR, &gif).unwrap();
        assert_eq!(std::fs::read(dir.join("avatar.gif")).unwrap(), gif, "the GIF as it is, so it moves");
        assert!(!dir.join("avatar.jpg").exists(), "the photo before it goes");
        assert!(picture(&dir, "avatar").unwrap().starts_with("data:image/gif;"));
        keep(&dir, "avatar", AVATAR, &png).unwrap();
        assert!(!dir.join("avatar.gif").exists() && dir.join("avatar.jpg").exists(), "and back");
        assert!(keep(&dir, "banner", BANNER, b"GIF89a not really").is_err(), "a broken GIF isn't kept");
        assert!(!dir.join("banner.gif").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_library_picture_is_its_file_and_only_a_picture() {
        let dir = std::env::temp_dir().join(format!("digitify-profile-lib-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("dance.gif");
        std::fs::write(&file, b"GIF89a").unwrap();
        let folder = crate::library_folder::LibraryFolder::prepare(&dir).unwrap();
        let conn = crate::db::memory();
        for (key, path) in [("pictures", file.display().to_string()), ("books", dir.join("b.epub").display().to_string())] {
            conn.execute("INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = ?1), 'x', 'x')", [key]).unwrap();
            let item = conn.last_insert_rowid();
            conn.execute("INSERT INTO versions (item_id, kind) VALUES (?1, 'digital')", [item]).unwrap();
            conn.execute("INSERT INTO files (version_id, path, storage) VALUES (?1, ?2, 'referenced')", rusqlite::params![conn.last_insert_rowid(), path]).unwrap();
        }
        assert_eq!(library_picture(&conn, &folder, 1).unwrap(), file);
        assert!(library_picture(&conn, &folder, 2).is_err(), "a book isn't a picture");
        assert!(library_picture(&conn, &folder, 9).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
