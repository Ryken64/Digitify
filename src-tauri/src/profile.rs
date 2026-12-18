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
    /// D-354: the page's colour ("app", "banner" or a #rrggbb), its sections in order and which show,
    /// the favourites in the showcase, the achievements by the name, the status line and whether
    /// what's playing takes its place, this year's goals, and the banner's video (its extension).
    theme: String,
    sections: Vec<Section>,
    showcase: Vec<Showcased>,
    badges: Vec<String>,
    status: String,
    status_auto: Option<bool>,
    year_goals: YearGoals,
    banner_video: String,
}

/// A part of the profile page (D-354), by its key, and whether it shows.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Section {
    pub key: String,
    pub shown: bool,
}

/// A favourite in the showcase (D-354): an item or a game, with a few words of the user's.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Showcased {
    pub kind: String,
    pub id: i64,
    pub note: String,
}

/// A goal for the year (D-354): what it counts (things finished of a category, games completed,
/// hours of an activity) and how many.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct YearGoal {
    pub kind: String,
    pub target: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct YearGoals {
    pub year: i64,
    pub goals: Vec<YearGoal>,
}

const SHAPES: &[&str] = &["circle", "rounded", "hexagon", "triangle"];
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
    pub theme: String,
    pub sections: Vec<Section>,
    pub showcase: Vec<Showcased>,
    pub badges: Vec<String>,
    pub status: String,
    pub status_auto: bool,
    pub year_goals: YearGoals,
    /// The banner's video, when it has one: a token that changes with it (its address takes it, so
    /// a new one isn't the old one cached). `banner` is then its first frame.
    pub banner_video: Option<String>,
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
        theme: clean_theme(&texts.theme).unwrap_or_else(|| "app".into()),
        banner_video: video_token(&dir, &texts.banner_video),
        sections: texts.sections,
        showcase: texts.showcase,
        badges: texts.badges,
        status: texts.status,
        status_auto: texts.status_auto.unwrap_or(true),
        year_goals: texts.year_goals,
    })
}

/// The page's colour (D-354): the app's accent, the banner's own colour, or one of the user's.
fn clean_theme(theme: &str) -> Option<String> {
    let hex = theme.len() == 7 && theme.starts_with('#') && theme[1..].bytes().all(|b| b.is_ascii_hexdigit());
    (matches!(theme, "app" | "banner") || hex).then(|| theme.to_ascii_lowercase())
}

/// The banner's video file, by its extension.
fn video_file(dir: &Path, ext: &str) -> Option<PathBuf> {
    VIDEO_KINDS.contains(&ext).then(|| dir.join(format!("banner.{ext}"))).filter(|file| file.is_file())
}

fn video_token(dir: &Path, ext: &str) -> Option<String> {
    let file = video_file(dir, ext)?;
    let changed = std::fs::metadata(&file).and_then(|m| m.modified()).ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis();
    Some(format!("{ext}-{changed}"))
}

/// The banner's video for the `digitify` scheme: its file and its type.
pub fn banner_video<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> Option<(PathBuf, &'static str)> {
    let dir = crate::config::config_dir(app).ok()?.join("profile");
    let ext = read_texts(&dir).banner_video;
    let file = video_file(&dir, &ext)?;
    Some((file, if ext == "webm" { "video/webm" } else { "video/mp4" }))
}

/// Kinds of video a banner can be (D-354), which both systems' web views play.
const VIDEO_KINDS: &[&str] = &["mp4", "webm", "m4v"];
/// The most a banner's video may weigh.
const MOST_VIDEO: u64 = 150 * 1024 * 1024;
/// Sections, favourites, achievements by the name and goals, at most.
const MOST_SECTIONS: usize = 40;
const MOST_SHOWCASE: usize = 5;
const MOST_BADGES: usize = 3;
const MOST_GOALS: usize = 10;
/// What a goal can count: things finished (all, or of a category by its key), games completed,
/// hours of an activity.
fn goal_kind_ok(kind: &str) -> bool {
    matches!(kind, "finished" | "games" | "read" | "watch" | "listen" | "play")
        || kind.strip_prefix("finished:").is_some_and(|key| !key.is_empty() && key.len() <= 40 && key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'))
}

/// Words as kept: one space between them, at most `most` characters.
fn clean_words(text: &str, most: usize) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(most).collect()
}

fn clean_sections(sections: Vec<Section>) -> Vec<Section> {
    let mut seen = std::collections::HashSet::new();
    sections
        .into_iter()
        .filter(|s| !s.key.is_empty() && s.key.len() <= 24 && s.key.bytes().all(|b| b.is_ascii_alphabetic()) && seen.insert(s.key.clone()))
        .take(MOST_SECTIONS)
        .collect()
}

fn clean_showcase(showcase: Vec<Showcased>) -> Vec<Showcased> {
    let mut seen = std::collections::HashSet::new();
    showcase
        .into_iter()
        .filter(|s| matches!(s.kind.as_str(), "item" | "game") && s.id > 0 && seen.insert((s.kind.clone(), s.id)))
        .map(|s| Showcased { note: clean_words(&s.note, 80), ..s })
        .collect()
}

fn clean_badges(badges: Vec<String>) -> Vec<String> {
    let mut seen = std::collections::HashSet::new();
    badges.into_iter().filter(|k| !k.is_empty() && k.len() <= 40 && seen.insert(k.clone())).collect()
}

fn clean_goals(goals: Vec<YearGoal>) -> Vec<YearGoal> {
    let mut seen = std::collections::HashSet::new();
    goals.into_iter().filter(|g| goal_kind_ok(&g.kind) && g.target > 0 && seen.insert(g.kind.clone())).map(|g| YearGoal { target: g.target.min(100_000), ..g }).collect()
}

/// The page's colour and its sections (D-354).
#[tauri::command]
pub fn profile_set_layout(app: AppHandle, theme: String, sections: Vec<Section>) -> AppResult<()> {
    let theme = clean_theme(&theme).ok_or_else(|| AppError::msg("That colour isn't one Digitify can use."))?;
    let sections = clean_sections(sections);
    let dir = dir(&app)?;
    let mut texts = read_texts(&dir);
    texts.theme = theme;
    texts.sections = sections;
    write_texts(&dir, &texts)
}

/// The showcase's favourites (D-354): up to five items or games, each with a few words.
#[tauri::command]
pub fn profile_set_showcase(app: AppHandle, showcase: Vec<Showcased>) -> AppResult<()> {
    if showcase.len() > MOST_SHOWCASE {
        return Err(AppError::msg("The showcase holds up to five favourites."));
    }
    let showcase = clean_showcase(showcase);
    let dir = dir(&app)?;
    let mut texts = read_texts(&dir);
    texts.showcase = showcase;
    write_texts(&dir, &texts)
}

/// The achievements shown by the name (D-354), up to three, by their keys.
#[tauri::command]
pub fn profile_set_badges(app: AppHandle, badges: Vec<String>) -> AppResult<()> {
    let badges = clean_badges(badges);
    if badges.len() > MOST_BADGES {
        return Err(AppError::msg("Choose up to three achievements."));
    }
    let dir = dir(&app)?;
    let mut texts = read_texts(&dir);
    texts.badges = badges;
    write_texts(&dir, &texts)
}

/// The status line (D-354), and whether what's playing or running shows instead while it does.
#[tauri::command]
pub fn profile_set_status(app: AppHandle, status: String, auto: bool) -> AppResult<()> {
    let dir = dir(&app)?;
    let mut texts = read_texts(&dir);
    texts.status = clean_words(&status, 60);
    texts.status_auto = Some(auto);
    write_texts(&dir, &texts)
}

/// The goals for a year (D-354); none clears them.
#[tauri::command]
pub fn profile_set_goals(app: AppHandle, year: i64, goals: Vec<YearGoal>) -> AppResult<()> {
    if !(2000..=2200).contains(&year) {
        return Err(AppError::msg("That isn't a year Digitify can keep goals for."));
    }
    let goals = clean_goals(goals);
    if goals.len() > MOST_GOALS {
        return Err(AppError::msg("Up to ten goals."));
    }
    let dir = dir(&app)?;
    let mut texts = read_texts(&dir);
    texts.year_goals = YearGoals { year, goals };
    write_texts(&dir, &texts)
}

/// A video as the banner (D-354): copied beside the profile, its first frame kept as the banner's
/// picture (for the share card, and while it loads). Any banner before it goes.
#[tauri::command]
pub async fn profile_set_banner_video(app: AppHandle, path: String) -> AppResult<()> {
    let dir = dir(&app)?;
    crate::library::blocking(move || {
        let source = PathBuf::from(&path);
        let ext = source.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).unwrap_or_default();
        if !VIDEO_KINDS.contains(&ext.as_str()) {
            return Err(AppError::msg("A banner's video is an MP4 or a WebM."));
        }
        let size = std::fs::metadata(&source).map_err(|_| AppError::msg("That video couldn't be read."))?.len();
        if size > MOST_VIDEO {
            return Err(AppError::msg("That video is too big for the banner (over 150 MB)."));
        }
        std::fs::create_dir_all(&dir)?;
        clear_banner(&dir)?;
        std::fs::copy(&source, dir.join(format!("banner.{ext}")))?;
        // Its first frame (a second in, past a fade from black) as the banner's picture.
        if let Some(ffmpeg) = crate::tools::find("ffmpeg") {
            let still = dir.join("banner-still.jpg");
            let made = crate::tools::command(&ffmpeg)
                .args(["-v", "error", "-y", "-ss", "1", "-i"])
                .arg(dir.join(format!("banner.{ext}")))
                .args(["-frames:v", "1", "-vf", "scale='min(2400,iw)':-2", "-q:v", "3"])
                .arg(&still)
                .status()
                .is_ok_and(|s| s.success());
            if !made || !still.is_file() {
                // A video shorter than a second: its very first frame.
                let _ = crate::tools::command(&ffmpeg).args(["-v", "error", "-y", "-i"]).arg(dir.join(format!("banner.{ext}"))).args(["-frames:v", "1", "-q:v", "3"]).arg(&still).status();
            }
            if still.is_file() {
                std::fs::rename(&still, dir.join("banner.jpg"))?;
            }
        }
        let mut texts = read_texts(&dir);
        texts.banner_video = ext;
        texts.banner_view = View::default();
        write_texts(&dir, &texts)
    })
    .await
}

/// The banner's video, if any, goes (its picture is cleared by the caller).
fn clear_banner(dir: &Path) -> AppResult<()> {
    for ext in VIDEO_KINDS {
        let file = dir.join(format!("banner.{ext}"));
        if file.exists() {
            std::fs::remove_file(file)?;
        }
    }
    let mut texts = read_texts(dir);
    if !texts.banner_video.is_empty() {
        texts.banner_video.clear();
        write_texts(dir, &texts)?;
    }
    Ok(())
}

/// The profile's name and its line.
#[tauri::command]
pub fn profile_set_text(app: AppHandle, name: String, motto: String) -> AppResult<()> {
    let dir = dir(&app)?;
    let mut texts = read_texts(&dir);
    texts.name = clean_words(&name, 40);
    texts.motto = clean_words(&motto, 120);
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

/// The picture's frame (D-150): a circle, a rounded square, a hexagon or a triangle (D-363); a rainbow, accent, gold or no ring.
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
        if name == "banner" {
            clear_banner(&dir)?;
        }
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
    if name == "banner" {
        clear_banner(&dir(&app)?)?;
    }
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

// ---------------------------------------------------------------------------------------------
// Export and import (D-367)

/// The files of a profile, besides `profile.json`: its picture, its banner and the banner's video.
/// Rewind's pictures, also in its folder, are made again from the library and aren't part of it.
const PROFILE_FILES: &[&str] = &["avatar.jpg", "avatar.gif", "banner.jpg", "banner.gif", "banner.mp4", "banner.webm", "banner.m4v"];
/// The extension of a profile's file, and what marks one inside it.
const EXPORT_EXT: &str = "digitify-profile";
const EXPORT_NOTE: &str = "export.json";
/// The most a picture in a profile's file may weigh (a JPEG is made smaller again when kept).
const MOST_PICTURE: u64 = 40 * 1024 * 1024;

/// What goes with an exported profile: its format, and the showcase's favourites by their titles, so
/// another computer's library (where their ids differ) finds them again.
#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct ExportNote {
    digitify_profile: u32,
    showcase: Vec<ShowcasedTitle>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
struct ShowcasedTitle {
    kind: String,
    id: i64,
    title: String,
}

fn zip_error(e: impl std::fmt::Display) -> AppError {
    AppError::msg(format!("The profile's file couldn't be written: {e}"))
}

/// The showcase's favourites with their titles, as the library has them.
fn showcase_titles(conn: &rusqlite::Connection, showcase: &[Showcased]) -> Vec<ShowcasedTitle> {
    showcase
        .iter()
        .filter_map(|s| {
            let sql = if s.kind == "game" { "SELECT title FROM arcade_games WHERE id = ?1" } else { "SELECT title FROM items WHERE id = ?1" };
            let title: String = conn.query_row(sql, [s.id], |row| row.get(0)).optional().ok().flatten()?;
            Some(ShowcasedTitle { kind: s.kind.clone(), id: s.id, title })
        })
        .collect()
}

/// The showcase of an imported profile in this library: a favourite whose id here has its title
/// stays; else the first with its title; else it's left out.
fn showcase_here(conn: &rusqlite::Connection, showcase: Vec<Showcased>, titles: &[ShowcasedTitle]) -> Vec<Showcased> {
    showcase
        .into_iter()
        .filter_map(|s| {
            let title = &titles.iter().find(|t| t.kind == s.kind && t.id == s.id)?.title;
            let table = if s.kind == "game" { "arcade_games" } else { "items" };
            let same: Option<i64> = conn.query_row(&format!("SELECT id FROM {table} WHERE id = ?1 AND title = ?2 COLLATE NOCASE"), rusqlite::params![s.id, title], |row| row.get(0)).optional().ok().flatten();
            let id = same.or_else(|| conn.query_row(&format!("SELECT id FROM {table} WHERE title = ?1 COLLATE NOCASE ORDER BY id LIMIT 1"), [title], |row| row.get(0)).optional().ok().flatten())?;
            Some(Showcased { id, ..s })
        })
        .collect()
}

/// The profile in `dir` written to `to` as one file: a zip of `profile.json`, its pictures and its
/// banner's video (only the one in use), and the note.
fn write_export(dir: &Path, titles: Vec<ShowcasedTitle>, to: &Path) -> AppResult<()> {
    use std::io::Write;
    let texts = read_texts(dir);
    let mut zip = zip::ZipWriter::new(std::fs::File::create(to)?);
    let packed = zip::write::SimpleFileOptions::default();
    // Pictures and videos are already compressed.
    let stored = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
    let note = ExportNote { digitify_profile: 1, showcase: titles };
    zip.start_file(EXPORT_NOTE, packed).map_err(zip_error)?;
    zip.write_all(&serde_json::to_vec_pretty(&note).map_err(zip_error)?)?;
    zip.start_file("profile.json", packed).map_err(zip_error)?;
    zip.write_all(&serde_json::to_vec_pretty(&texts).map_err(zip_error)?)?;
    for name in PROFILE_FILES {
        let video = name.strip_prefix("banner.").filter(|ext| VIDEO_KINDS.contains(ext));
        if video.is_some_and(|ext| ext != texts.banner_video.as_str()) {
            continue;
        }
        let file = dir.join(name);
        if file.is_file() {
            zip.start_file(*name, stored).map_err(zip_error)?;
            std::io::copy(&mut std::fs::File::open(&file)?, &mut zip)?;
        }
    }
    zip.finish().map_err(zip_error)?;
    Ok(())
}

/// A profile read from its file, checked and within bounds; its showcase still by the other
/// library's ids (with their titles).
struct Imported {
    texts: Texts,
    files: Vec<(String, Vec<u8>)>,
    titles: Vec<ShowcasedTitle>,
}

fn read_export(path: &Path) -> AppResult<Imported> {
    use std::io::Read;
    let not_one = || AppError::msg("That isn't a profile exported from Digitify.");
    let mut archive = zip::ZipArchive::new(std::fs::File::open(path).map_err(|_| AppError::msg("That file couldn't be read."))?).map_err(|_| not_one())?;
    let mut read = |name: &str, most: u64| -> AppResult<Option<Vec<u8>>> {
        let Ok(entry) = archive.by_name(name) else { return Ok(None) };
        if entry.size() > most {
            return Err(AppError::msg(format!("The profile's {name} is too big.")));
        }
        let mut bytes = Vec::new();
        entry.take(most + 1).read_to_end(&mut bytes)?;
        if bytes.len() as u64 > most {
            return Err(AppError::msg(format!("The profile's {name} is too big.")));
        }
        Ok(Some(bytes))
    };
    let note: ExportNote = read(EXPORT_NOTE, 1024 * 1024)?.and_then(|b| serde_json::from_slice(&b).ok()).ok_or_else(not_one)?;
    if note.digitify_profile == 0 {
        return Err(not_one());
    }
    let mut texts: Texts = read("profile.json", 1024 * 1024)?.and_then(|b| serde_json::from_slice(&b).ok()).ok_or_else(not_one)?;
    let mut files = Vec::new();
    for name in PROFILE_FILES {
        let video = name.strip_prefix("banner.").is_some_and(|ext| VIDEO_KINDS.contains(&ext));
        if let Some(bytes) = read(name, if video { MOST_VIDEO } else { MOST_PICTURE })? {
            files.push((name.to_string(), bytes));
        }
    }
    // Everything within the bounds the profile's own choices keep.
    texts.name = clean_words(&texts.name, 40);
    texts.motto = clean_words(&texts.motto, 120);
    texts.status = clean_words(&texts.status, 60);
    texts.avatar_view = texts.avatar_view.clean();
    texts.banner_view = texts.banner_view.clean();
    if !SHAPES.contains(&texts.shape.as_str()) {
        texts.shape = "circle".into();
    }
    if !RINGS.contains(&texts.ring.as_str()) {
        texts.ring = "rainbow".into();
    }
    texts.theme = clean_theme(&texts.theme).unwrap_or_else(|| "app".into());
    texts.sections = clean_sections(std::mem::take(&mut texts.sections));
    texts.showcase = clean_showcase(std::mem::take(&mut texts.showcase)).into_iter().take(MOST_SHOWCASE).collect();
    texts.badges = clean_badges(std::mem::take(&mut texts.badges)).into_iter().take(MOST_BADGES).collect();
    let goals = clean_goals(std::mem::take(&mut texts.year_goals.goals)).into_iter().take(MOST_GOALS).collect();
    texts.year_goals = if (2000..=2200).contains(&texts.year_goals.year) { YearGoals { year: texts.year_goals.year, goals } } else { YearGoals::default() };
    // The banner's video is the one that came with it, if one did.
    texts.banner_video = files.iter().find_map(|(name, _)| name.strip_prefix("banner.").filter(|ext| VIDEO_KINDS.contains(ext)).map(str::to_string)).unwrap_or_default();
    Ok(Imported { texts, files, titles: note.showcase })
}

fn stage(staging: &Path, imported: Imported, showcase: Vec<Showcased>) -> AppResult<()> {
    for (name, bytes) in &imported.files {
        match name.split_once('.') {
            Some(("avatar", "jpg" | "gif")) => keep(staging, "avatar", AVATAR, bytes)?,
            Some(("banner", "jpg" | "gif")) => keep(staging, "banner", BANNER, bytes)?,
            _ => std::fs::write(staging.join(name), bytes)?,
        }
    }
    write_texts(staging, &Texts { showcase, ..imported.texts })
}

/// Puts an imported profile in `dir`, in place of the one there: its pictures made ready beside it
/// first (each read and kept as a chosen one is), so a picture that can't be read changes nothing.
fn put_imported(dir: &Path, imported: Imported, showcase: Vec<Showcased>) -> AppResult<()> {
    let staging = dir.join("import-staging");
    let _ = std::fs::remove_dir_all(&staging);
    std::fs::create_dir_all(&staging)?;
    if let Err(e) = stage(&staging, imported, showcase) {
        let _ = std::fs::remove_dir_all(&staging);
        return Err(e);
    }
    for name in PROFILE_FILES.iter().chain(&["profile.json"]) {
        let old = dir.join(name);
        if old.exists() {
            std::fs::remove_file(old)?;
        }
    }
    for name in PROFILE_FILES.iter().chain(&["profile.json"]) {
        let new = staging.join(name);
        if new.exists() {
            std::fs::rename(new, dir.join(name))?;
        }
    }
    let _ = std::fs::remove_dir_all(&staging);
    Ok(())
}

/// The profile saved as one file where the user chose (D-367), to keep or to take to another
/// computer: the name, the line, the status, the pictures and the banner's video, the frame, the
/// page's colour and parts, the showcase, the achievements by the name and the year's goals.
#[tauri::command]
pub async fn profile_export(app: AppHandle, state: State<'_, AppState>, path: String) -> AppResult<()> {
    let dir = dir(&app)?;
    let to = PathBuf::from(path);
    if !to.extension().is_some_and(|e| e.eq_ignore_ascii_case(EXPORT_EXT)) {
        return Err(AppError::msg("A profile is saved as a .digitify-profile file."));
    }
    let showcase = read_texts(&dir).showcase;
    let titles = crate::library::with_library(&state, move |library| library.db.with(|conn| Ok(showcase_titles(conn, &showcase)))).await.unwrap_or_default();
    crate::library::blocking(move || write_export(&dir, titles, &to)).await
}

/// A profile from its file (D-367) in place of this one. The one there was is kept first, as a file
/// beside it (`before-import.digitify-profile`), whose path this gives, to import again to go back.
#[tauri::command]
pub async fn profile_import(app: AppHandle, state: State<'_, AppState>, path: String) -> AppResult<String> {
    let dir = dir(&app)?;
    let source = PathBuf::from(path);
    let imported = crate::library::blocking(move || read_export(&source)).await?;
    let current = read_texts(&dir).showcase;
    let (wanted, titles) = (imported.texts.showcase.clone(), imported.titles.clone());
    let (showcase, current_titles) = crate::library::with_library(&state, move |library| library.db.with(|conn| Ok((showcase_here(conn, wanted, &titles), showcase_titles(conn, &current)))))
        .await
        .unwrap_or_default();
    crate::library::blocking(move || {
        std::fs::create_dir_all(&dir)?;
        let backup = dir.join(format!("before-import.{EXPORT_EXT}"));
        write_export(&dir, current_titles, &backup)?;
        put_imported(&dir, imported, showcase)?;
        Ok(backup.display().to_string())
    })
    .await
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
    fn the_page_s_choices_stay_within_bounds() {
        assert_eq!(clean_theme("#A0B1C2").as_deref(), Some("#a0b1c2"));
        assert_eq!(clean_theme("banner").as_deref(), Some("banner"));
        assert!(clean_theme("red").is_none() && clean_theme("#12345").is_none() && clean_theme("#12345g").is_none());
        assert!(goal_kind_ok("finished:books") && goal_kind_ok("games") && goal_kind_ok("read"));
        assert!(!goal_kind_ok("finished:") && !goal_kind_ok("finished:a b") && !goal_kind_ok("sleep"));
        let old: Texts = serde_json::from_str(r#"{"name":"A","shape":"circle"}"#).unwrap();
        assert_eq!((old.theme.as_str(), old.sections.len(), old.status_auto), ("", 0, None), "a profile saved before D-354 reads with the defaults");
        let dir = std::env::temp_dir().join(format!("digitify-profile-video-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        assert!(video_token(&dir, "mp4").is_none(), "no file, no video");
        std::fs::write(dir.join("banner.mp4"), b"x").unwrap();
        assert!(video_token(&dir, "mp4").unwrap().starts_with("mp4-"));
        assert!(video_token(&dir, "exe").is_none(), "only a video's kind");
        write_texts(&dir, &Texts { banner_video: "mp4".into(), ..Default::default() }).unwrap();
        clear_banner(&dir).unwrap();
        assert!(!dir.join("banner.mp4").exists() && read_texts(&dir).banner_video.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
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
    fn a_profile_goes_to_its_file_and_comes_back_in_place_of_another() {
        let root = std::env::temp_dir().join(format!("digitify-profile-move-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let (from, to) = (root.join("from"), root.join("to"));
        let mut png = Vec::new();
        DynamicImage::new_rgb8(40, 20).write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png).unwrap();
        keep(&from, "avatar", AVATAR, &png).unwrap();
        std::fs::write(from.join("banner.webm"), b"webm").unwrap();
        std::fs::write(from.join("banner.mp4"), b"an old one, not in use").unwrap();
        let texts = Texts { name: "Ana".into(), shape: "triangle".into(), ring: "gold".into(), banner_video: "webm".into(), showcase: vec![Showcased { kind: "game".into(), id: 7, note: "best".into() }], badges: vec!["a".into(), "b".into(), "c".into(), "d".into()], ..Default::default() };
        write_texts(&from, &texts).unwrap();
        let file = root.join("ana.digitify-profile");
        write_export(&from, vec![ShowcasedTitle { kind: "game".into(), id: 7, title: "Zelda".into() }], &file).unwrap();
        let imported = read_export(&file).unwrap();
        assert_eq!((imported.texts.name.as_str(), imported.texts.shape.as_str(), imported.texts.banner_video.as_str()), ("Ana", "triangle", "webm"));
        assert_eq!(imported.texts.badges.len(), 3, "within the profile's bounds");
        assert!(imported.files.iter().all(|(name, _)| name != "banner.mp4"), "only the video in use");
        // In this library the game has another id: it's found by its title.
        let conn = crate::db::memory();
        conn.execute("INSERT INTO arcade_games (id, path, platform, title, sort_title) VALUES (3, '/z.iso', 'wii', 'Zelda', 'zelda')", []).unwrap();
        let showcase = showcase_here(&conn, imported.texts.showcase.clone(), &imported.titles);
        assert_eq!(showcase.iter().map(|s| (s.id, s.note.as_str())).collect::<Vec<_>>(), vec![(3, "best")]);
        // In place of another profile: its banner goes, Rewind's pictures stay.
        std::fs::create_dir_all(to.join("rewind")).unwrap();
        keep(&to, "banner", BANNER, &png).unwrap();
        write_texts(&to, &Texts { name: "Old".into(), ..Default::default() }).unwrap();
        put_imported(&to, imported, showcase).unwrap();
        let now = read_texts(&to);
        assert_eq!((now.name.as_str(), now.showcase[0].id), ("Ana", 3));
        assert!(to.join("avatar.jpg").is_file() && to.join("banner.webm").is_file() && !to.join("banner.jpg").exists() && to.join("rewind").is_dir() && !to.join("import-staging").exists());
        // Anything else isn't a profile.
        std::fs::write(root.join("not.digitify-profile"), b"PK nothing").unwrap();
        assert!(read_export(&root.join("not.digitify-profile")).is_err());
        let _ = std::fs::remove_dir_all(&root);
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
