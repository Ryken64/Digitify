//! Game media (D-274): the clips and screenshots of the games in Arcade, kept where they are and
//! shown in Pictures and Videos in a collection per game, named after it and with its cover.
//!
//! They come from Medal (its clip folder: `Clips/<game>`, `Screenshots/<game>` and `Edits`) and
//! Steam's screenshots, each switched on or off in Arcade › Configuration › Game media, Medal's
//! and Steam's folders changeable there; from Other folders, each added for one game, whatever is
//! in them that game's; and from files linked one by one (D-293). They're looked for every few
//! seconds, so a clip saved mid-game shows in moments.
//!
//! A name that matches no game in Arcade is left out until it's linked to one there. Each file
//! brought in is remembered (`game_media`), with its game; one whose game was set by hand (moved,
//! given, unlinked: `pinned`, D-294) is left so by the looks. Unlinked, a file stays in the
//! library, back in Pictures or Videos as any other. The game collections are Digitify's own: they
//! can't be renamed, moved or deleted, nor items put in or taken out by hand; one with nothing left
//! in it goes.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, SystemTime};

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::error::{AppError, AppResult};
use crate::library::with_library;
use crate::tools::norm;
use crate::{AppState, Library};

const PICTURES: [&str; 5] = ["png", "jpg", "jpeg", "bmp", "webp"];
const VIDEOS: [&str; 5] = ["mp4", "mkv", "webm", "mov", "avi"];
/// How often the folders are looked at.
const EVERY: Duration = Duration::from_secs(8);
/// A file changed this lately may still be being written: next time.
const SETTLED: Duration = Duration::from_secs(6);

/// The sources, in Configuration's order: (key, name). The Xbox Game Bar's and the emulators' went
/// (D-293): an emulator's screenshots come from an Other folder.
pub const SOURCES: [(&str, &str); 2] = [("medal", "Medal"), ("steam", "Steam")];
/// Where a file goes with its source (D-298): an integration's (Medal's, Steam's) or a game's Other
/// folder's. These are never moved or unlinked by themselves, and they're in the library only while
/// they have their game; files added by hand ('added', 'library') are each their own.
const GROUPED: &str = "('medal', 'steam', 'folder')";

static RUNNING: AtomicBool = AtomicBool::new(false);
/// Whether a look has finished since Digitify started (until then, the unmatched names are unknown).
static LOOKED: AtomicBool = AtomicBool::new(false);
/// The names found that match no game, from the last look.
static UNLINKED: Mutex<Vec<Unlinked>> = Mutex::new(Vec::new());
/// How many clips and screenshots each source's folders hold, from the last look (D-281), whether
/// they're a game's or not: its Files detected.
static DETECTED: Mutex<Option<HashMap<String, usize>>> = Mutex::new(None);

// ---------------------------------------------------------------------------------------------
// Names

/// A name without its "and" and "the" too, for names that lost an "&" ("Bread  Fred" is "Bread
/// and Fred", "Bread & Fred").
fn loose(text: &str) -> String {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|word| !word.is_empty() && !word.eq_ignore_ascii_case("and") && !word.eq_ignore_ascii_case("the"))
        .flat_map(str::chars)
        .flat_map(char::to_lowercase)
        .collect()
}

fn extension_in(path: &Path, list: &[&str]) -> bool {
    path.extension().and_then(|e| e.to_str()).is_some_and(|e| list.iter().any(|p| e.eq_ignore_ascii_case(p)))
}

fn is_media(path: &Path) -> bool {
    extension_in(path, &PICTURES) || extension_in(path, &VIDEOS)
}

/// A screenshot's or clip's name without the date, time or number it was saved with: "Halo
/// 2024-01-05 14-22-10" is "Halo", the older Game Bar's "Fortnite 12_19_2025 11_00_37 PM (1)" is
/// "Fortnite", RetroArch's "Zelda-240105-142210" is "Zelda", PPSSPP's "ULUS10041_00000" is
/// "ULUS10041", Dolphin's "GMSE01-3" is "GMSE01".
pub fn without_stamp(stem: &str) -> String {
    let mut text = stem.trim().to_string();
    // A copy's " (1)".
    if let Some(open) = text.rfind(" (").filter(|_| text.ends_with(')')) {
        if text[open + 2..text.len() - 1].chars().all(|c| c.is_ascii_digit()) && open > 0 {
            text.truncate(open);
        }
    }
    for meridiem in [" AM", " PM", " am", " pm"] {
        if let Some(rest) = text.strip_suffix(meridiem) {
            text = rest.to_string();
        }
    }
    let separator = |c: char| matches!(c, ' ' | '-' | '_' | '.');
    // The trailing run of number tokens.
    let mut tokens: Vec<(usize, &str)> = Vec::new();
    let mut end = text.len();
    loop {
        let head = &text[..end];
        let start = head.rfind(separator).map(|i| i + 1).unwrap_or(0);
        let token = &head[start..];
        if token.is_empty() || !token.chars().all(|c| c.is_ascii_digit()) {
            break;
        }
        tokens.push((start, token));
        if start == 0 {
            break;
        }
        end = start - 1;
    }
    if tokens.is_empty() {
        return text;
    }
    // From its first long token (a year, a date, a time, a counter) on; else its last number alone.
    tokens.reverse();
    let mut cut = tokens.iter().position(|(_, t)| t.len() >= 4).unwrap_or(tokens.len() - 1);
    // A year after its month and day ("12_19_2025") takes them with it.
    if tokens[cut].1.len() == 4 && cut >= 2 && tokens[cut - 2..cut].iter().all(|(_, t)| t.len() <= 2) {
        cut -= 2;
    }
    let cut = tokens[cut].0;
    let kept = text[..cut].trim_end_matches(separator).trim();
    if kept.is_empty() {
        text
    } else {
        kept.to_string()
    }
}

/// The game in a Medal file's name: "MedalTVFortnite20260830002016447-trim-1788117228168" is
/// "Fortnite" (spaces and signs are dropped from it: "Bread&Fred" is "BreadFred").
pub fn medal_name(stem: &str) -> Option<String> {
    let rest = stem.strip_prefix("MedalTV")?;
    let digits = (0..rest.len()).find(|i| rest.is_char_boundary(*i) && rest[*i..].bytes().take(8).filter(u8::is_ascii_digit).count() == 8)?;
    let name = rest[..digits].trim_matches(|c: char| c == '-' || c == '_' || c == ' ');
    (!name.is_empty()).then(|| name.to_string())
}

/// A clip's or screenshot's title: its game, then when it was saved ("Fortnite · 2026-08-30
/// 00:20"), when its name has the date; else its own name.
pub fn title_for(game: &str, stem: &str) -> String {
    let edit = if stem.contains("-trim-") { " (edit)" } else { "" };
    match saved_at(stem) {
        Some(when) => format!("{game} · {when}{edit}"),
        None => stem.to_string(),
    }
}

/// When a file's name says it was saved, as "2026-08-30 00:20": a run of digits (Medal's
/// "20260830002016447", Steam's "20240105142210_1"), the Game Bar's "9_25_2026 10_26_41 AM" or
/// "2024-01-05 14-22-10".
fn saved_at(stem: &str) -> Option<String> {
    let run = (0..stem.len()).find(|i| stem.is_char_boundary(*i) && stem[*i..].bytes().take(12).filter(u8::is_ascii_digit).count() == 12);
    if let Some(i) = run {
        let s: String = stem[i..].chars().take(12).collect();
        if s.starts_with('1') || s.starts_with('2') {
            return Some(format!("{}-{}-{} {}:{}", &s[0..4], &s[4..6], &s[6..8], &s[8..10], &s[10..12]));
        }
    }
    let groups: Vec<u32> = stem.split(|c: char| !c.is_ascii_digit()).filter(|g| !g.is_empty() && g.len() <= 4).filter_map(|g| g.parse().ok()).collect();
    let pm = stem.contains(" PM") || stem.contains(" pm");
    let am = stem.contains(" AM") || stem.contains(" am");
    let n = groups.len();
    if n < 5 {
        return None;
    }
    // The last date and time in the name: year first, or month, day and year.
    for start in (0..=n - 5).rev() {
        let g = &groups[start..];
        let (year, month, day) = if g[0] >= 1990 {
            (g[0], g[1], g[2])
        } else if g[2] >= 1990 {
            (g[2], g[0], g[1])
        } else {
            continue;
        };
        let (mut hour, minute) = (g[3], g[4]);
        if pm && hour < 12 {
            hour += 12;
        } else if am && hour == 12 {
            hour = 0;
        }
        if (1..=12).contains(&month) && (1..=31).contains(&day) && hour < 24 && minute < 60 {
            return Some(format!("{year:04}-{month:02}-{day:02} {hour:02}:{minute:02}"));
        }
    }
    None
}

// ---------------------------------------------------------------------------------------------
// Games

/// A game as clips and screenshots are matched to it.
#[derive(Debug, Clone, Default)]
pub struct Game {
    pub id: i64,
    pub title: String,
    pub game_id: Option<String>,
    pub path: String,
    pub store: Option<String>,
    pub store_key: Option<String>,
}

fn games(conn: &Connection) -> AppResult<Vec<Game>> {
    Ok(conn
        .prepare("SELECT id, title, game_id, path, store, store_key FROM arcade_games")?
        .query_map([], |row| Ok(Game { id: row.get(0)?, title: row.get(1)?, game_id: row.get(2)?, path: row.get(3)?, store: row.get(4)?, store_key: row.get(5)? }))?
        .collect::<Result<_, _>>()?)
}

/// The game a file is of, by the names it was saved under (`names`, best first): a link made in
/// Configuration, a game's ID (Dolphin's, PPSSPP's), its name or its file's, or the start of the
/// file's name.
fn game_for<'a>(names: &[String], games: &'a [Game], links: &HashMap<String, i64>) -> Option<&'a Game> {
    for name in names {
        if let Some(game) = links.get(&norm(name)).and_then(|id| games.iter().find(|g| g.id == *id)) {
            return Some(game);
        }
    }
    let file = |g: &Game| if g.store.is_none() { Path::new(&g.path).file_stem().map(|s| norm(&s.to_string_lossy())).unwrap_or_default() } else { String::new() };
    for name in names {
        let wanted = norm(name);
        if wanted.is_empty() {
            continue;
        }
        if let Some(game) = games.iter().find(|g| g.game_id.as_deref().is_some_and(|id| id.eq_ignore_ascii_case(name)) || norm(&g.title) == wanted || (!file(g).is_empty() && file(g) == wanted)) {
            return Some(game);
        }
    }
    // Without "and" and "the": "Bread  Fred" (Bread&Fred) is "Bread and Fred".
    for name in names {
        let wanted = loose(name);
        if wanted.len() >= 4 {
            if let Some(game) = games.iter().find(|g| loose(&g.title) == wanted) {
                return Some(game);
            }
        }
    }
    let raw = norm(names.last()?);
    games
        .iter()
        .flat_map(|g| [norm(&g.title), file(g)].map(|n| (g, n)))
        .filter(|(_, n)| n.len() >= 4 && raw.starts_with(n.as_str()))
        .max_by_key(|(_, n)| n.len())
        .map(|(g, _)| g)
}

// ---------------------------------------------------------------------------------------------
// Finding them

/// One clip or screenshot found.
#[derive(Debug, Clone, PartialEq)]
pub struct Found {
    pub path: PathBuf,
    pub source: &'static str,
    /// The names it was saved under, best first.
    pub names: Vec<String>,
    /// Its game, when where it is says (Steam's, a game's own folder).
    pub game: Option<i64>,
}

/// The media in `folder`, and in its folders `depth` levels down.
fn media_in(folder: &Path, depth: usize) -> Vec<PathBuf> {
    let mut found = Vec::new();
    let Ok(entries) = std::fs::read_dir(folder) else { return found };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(kind) = entry.file_type() else { continue };
        if kind.is_dir() {
            if depth > 0 && !entry.file_name().to_string_lossy().starts_with('.') {
                found.extend(media_in(&path, depth - 1));
            }
        } else if is_media(&path) {
            found.push(path);
        }
    }
    found
}

fn stem(path: &Path) -> String {
    path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default()
}

/// Medal's clip folder: `Clips/<game>` and `Screenshots/<game>` by their folder, `Edits` by the
/// game in their names. Its reels, thumbnails and databases aren't clips.
pub fn medal_media(root: &Path) -> Vec<Found> {
    let mut found = Vec::new();
    for folder in ["Clips", "Screenshots"] {
        let Ok(games) = std::fs::read_dir(root.join(folder)) else { continue };
        for game in games.flatten().filter(|e| e.file_type().is_ok_and(|t| t.is_dir())) {
            let name = game.file_name().to_string_lossy().into_owned();
            for path in media_in(&game.path(), 1) {
                let mut names = vec![name.clone()];
                names.extend(medal_name(&stem(&path)));
                found.push(Found { path, source: "medal", names, game: None });
            }
        }
    }
    for path in media_in(&root.join("Edits"), 0) {
        let names = medal_name(&stem(&path)).into_iter().chain([without_stamp(&stem(&path))]).collect();
        found.push(Found { path, source: "medal", names, game: None });
    }
    found
}

/// Steam's screenshots, from its `userdata` folders, for the Steam games in Arcade; and how many
/// more there are of games that aren't (counted in Files detected only, D-281).
fn steam_media(userdata: &[PathBuf], games: &[Game]) -> (Vec<Found>, usize) {
    let mut found = Vec::new();
    let mut others = 0;
    for accounts in userdata.iter().filter_map(|folder| std::fs::read_dir(folder).ok()) {
        for account in accounts.flatten() {
            let Ok(apps) = std::fs::read_dir(account.path().join("760").join("remote")) else { continue };
            for app in apps.flatten() {
                let key = app.file_name().to_string_lossy().into_owned();
                let files = media_in(&app.path().join("screenshots"), 0);
                let Some(game) = games.iter().find(|g| g.store.as_deref() == Some("steam") && g.store_key.as_deref() == Some(key.as_str())) else {
                    others += files.len();
                    continue;
                };
                found.extend(files.into_iter().map(|path| Found { path, source: "steam", names: vec![game.title.clone()], game: Some(game.id) }));
            }
        }
    }
    (found, others)
}

/// Steam's `userdata` folder in a folder chosen for it (Steam's own, or `userdata` itself).
fn steam_userdata(folder: &Path) -> PathBuf {
    if folder.file_name().is_some_and(|n| n.eq_ignore_ascii_case("userdata")) {
        folder.to_path_buf()
    } else {
        folder.join("userdata")
    }
}

/// Medal's clip folder as Medal has it set (its own settings database, read only), else where it
/// usually is.
pub fn medal_folder_found() -> Option<PathBuf> {
    let data = std::env::var_os("APPDATA").map(PathBuf::from)?.join("Medal");
    let mut databases: Vec<(SystemTime, PathBuf)> = std::fs::read_dir(&data)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with("medal-") && n.ends_with(".db")))
        .map(|p| (p.metadata().and_then(|m| m.modified()).unwrap_or(SystemTime::UNIX_EPOCH), p))
        .collect();
    databases.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, db) in databases {
        if let Some(folder) = medal_setting(&db).filter(|f| f.is_dir()) {
            return Some(folder);
        }
    }
    let videos = std::env::var_os("USERPROFILE").map(PathBuf::from)?.join("Videos");
    [videos.join("Medal"), videos.join("Clips").join("Medal Clips"), PathBuf::from("C:\\Medal")].into_iter().find(|f| f.join("Clips").is_dir())
}

/// Medal's `ClipFolder` setting: a short header, then the path with its backslashes doubled.
fn medal_setting(db: &Path) -> Option<PathBuf> {
    let uri = format!("file:{}?mode=ro&immutable=1", db.display().to_string().replace('\\', "/").replace('?', "%3f").replace('#', "%23"));
    let conn = Connection::open_with_flags(uri, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_URI).ok()?;
    let value: Vec<u8> = conn.query_row("SELECT value FROM key_values WHERE key = 'ClipFolder'", [], |row| row.get(0)).optional().ok()??;
    medal_path(&value)
}

/// The path in Medal's stored value.
pub fn medal_path(value: &[u8]) -> Option<PathBuf> {
    let start = value.windows(2).position(|w| w[0].is_ascii_alphabetic() && w[1] == b':')?;
    let text = String::from_utf8_lossy(&value[start..]).replace("\\\\", "\\");
    let text = text.trim_end_matches(char::from(0)).trim();
    (!text.is_empty()).then(|| PathBuf::from(text))
}

/// Whether Medal is on this computer.
fn medal_installed() -> bool {
    std::env::var_os("LOCALAPPDATA").is_some_and(|d| PathBuf::from(d).join("Medal").join("Medal.exe").is_file()) || std::env::var_os("APPDATA").is_some_and(|d| PathBuf::from(d).join("Medal").is_dir())
}

// ---------------------------------------------------------------------------------------------
// Medal's titles (D-311)

/// The titles read last, with the state of the databases they came from (size and time of each
/// database and its journal): read again only when one of them changed.
type MedalTitles = HashMap<String, String>;
static MEDAL_TITLES: Mutex<Option<(PathBuf, Vec<(u64, SystemTime)>, MedalTitles)>> = Mutex::new(None);

/// A path as the titles are kept by: lower case, with backslashes.
fn path_key(path: &str) -> String {
    path.replace('/', "\\").to_lowercase()
}

/// A text in Medal's own format at `at`: a tag whose low four bits are 7, its length in the high
/// four (up to 11), or 0xC7 and a byte with the length.
fn medal_text(bytes: &[u8], at: usize) -> Option<String> {
    let tag = *bytes.get(at)?;
    let (start, len) = match tag {
        0xC7 => (at + 2, *bytes.get(at + 1)? as usize),
        t if t & 0x0F == 7 && t < 0xC0 => (at + 1, (t >> 4) as usize),
        _ => return None,
    };
    String::from_utf8(bytes.get(start..start + len)?.to_vec()).ok()
}

/// The title a clip was given in Medal, from its `metadata`: its `title`, the first thing in it,
/// else its `contentTitle`. None when it has none ("Untitled" is Medal's word for none).
pub fn medal_title(metadata: &[u8]) -> Option<String> {
    let title = (metadata.get(3..9) == Some(b"\x57title".as_slice())).then(|| medal_text(metadata, 9)).flatten().filter(|t| !t.trim().is_empty());
    let content = || {
        let key = b"\xC7\x0CcontentTitle";
        let at = metadata.windows(key.len()).position(|w| w == key)?;
        medal_text(metadata, at + key.len())
    };
    title.or_else(content).map(|t| t.trim().to_string()).filter(|t| !t.is_empty() && !t.eq_ignore_ascii_case("untitled"))
}

/// Medal's databases, one per account, in its folder.
fn medal_databases(data: &Path) -> Vec<PathBuf> {
    let mut list: Vec<PathBuf> = std::fs::read_dir(data)
        .map(|entries| entries.flatten().map(|e| e.path()).filter(|p| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with("medal-") && n.ends_with(".db"))).collect())
        .unwrap_or_default();
    list.sort();
    list
}

/// The titles of the clips in Medal's databases in `data`, by their file. Each database is read
/// from a copy, with its journal (titles given lately are in it): Medal's own files are only read.
pub fn medal_titles_in(data: &Path) -> MedalTitles {
    let databases = medal_databases(data);
    let journal = |db: &Path| PathBuf::from(format!("{}-wal", db.display()));
    let state: Vec<(u64, SystemTime)> = databases
        .iter()
        .flat_map(|db| [db.clone(), journal(db)])
        .map(|p| p.metadata().map(|m| (m.len(), m.modified().unwrap_or(SystemTime::UNIX_EPOCH))).unwrap_or((0, SystemTime::UNIX_EPOCH)))
        .collect();
    if let Ok(cache) = MEDAL_TITLES.lock() {
        if let Some((_, _, titles)) = cache.as_ref().filter(|(folder, seen, _)| folder == data && *seen == state) {
            return titles.clone();
        }
    }
    let mut titles = MedalTitles::new();
    read_medal_copies(data, "SELECT video_path, image_path, metadata FROM contents", |row| {
        let (video, image, metadata): (Option<String>, Option<String>, Vec<u8>) = (row.get(0)?, row.get(1)?, row.get(2)?);
        if let Some(title) = medal_title(&metadata) {
            for path in [video, image].into_iter().flatten().filter(|p| !p.is_empty()) {
                titles.insert(path_key(&path), title.clone());
            }
        }
        Ok(())
    });
    if let Ok(mut cache) = MEDAL_TITLES.lock() {
        *cache = Some((data.to_path_buf(), state, titles.clone()));
    }
    titles
}

/// Each row of `query` in each of Medal's databases in `data`, read from a copy with its journal
/// (titles given lately are in it): Medal's own files are only read, and the copies go afterwards.
fn read_medal_copies(data: &Path, query: &str, mut each: impl FnMut(&rusqlite::Row) -> rusqlite::Result<()>) {
    let journal = |db: &Path| PathBuf::from(format!("{}-wal", db.display()));
    // A folder of its own each time: the look every few seconds and Refresh Medal Name can read at once.
    static READS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let copy = std::env::temp_dir().join(format!("digitify-medal-{}-{}", std::process::id(), READS.fetch_add(1, Ordering::Relaxed)));
    for (i, db) in medal_databases(data).iter().enumerate() {
        let _ = std::fs::remove_dir_all(&copy);
        if std::fs::create_dir_all(&copy).is_err() {
            break;
        }
        let here = copy.join(format!("medal-{i}.db"));
        if std::fs::copy(db, &here).is_err() {
            continue;
        }
        if journal(db).is_file() {
            let _ = std::fs::copy(journal(db), journal(&here));
        }
        let mut read = || -> rusqlite::Result<()> {
            let conn = Connection::open(&here)?;
            let mut statement = conn.prepare(query)?;
            let mut rows = statement.query([])?;
            while let Some(row) = rows.next()? {
                each(row)?;
            }
            Ok(())
        };
        if let Err(e) = read() {
            log::warn!("Medal's database {} not read: {e}", db.display());
        }
    }
    let _ = std::fs::remove_dir_all(&copy);
}

/// The clips and screenshots Medal has in its deleted list (D-327), by their file: their titles
/// aren't kept on this computer any more (an uploaded one's is only on medal.tv).
pub fn medal_deleted_in(data: &Path) -> HashSet<String> {
    let mut deleted = HashSet::new();
    read_medal_copies(data, "SELECT blob FROM deleted_contents", |row| {
        let blob: Vec<u8> = row.get(0)?;
        // Its paths are written with their backslashes doubled.
        let text = String::from_utf8_lossy(&blob).replace("\\\\", "\\").to_lowercase();
        for at in text.match_indices(":\\").map(|(i, _)| i.saturating_sub(1)) {
            let rest = &text[at..];
            if let Some(end) = [".mp4", ".png", ".jpg", ".jpeg", ".webm", ".mkv", ".gif"].iter().filter_map(|ext| rest.find(ext).map(|i| i + ext.len())).min() {
                deleted.insert(rest[..end].to_string());
            }
        }
        Ok(())
    });
    deleted
}

fn medal_data() -> Option<PathBuf> {
    std::env::var_os("APPDATA").map(|d| PathBuf::from(d).join("Medal"))
}

/// The titles of the clips in this computer's Medal.
fn medal_titles() -> MedalTitles {
    medal_data().map(|d| medal_titles_in(&d)).unwrap_or_default()
}

/// Whether a title is still the one its file's name gave it, as the Library names what it adds
/// ("MedalTVFortnite20261105174444213"): not one given in Digitify (D-327).
fn file_named(title: &str, path: &str) -> bool {
    // Its file's name alone, whichever way its folders are written (Medal's are Windows paths).
    let path = Path::new(path.rsplit(['/', '\\']).next().unwrap_or(path));
    let title = title.trim();
    title.eq_ignore_ascii_case(&stem(path)) || title.eq_ignore_ascii_case(crate::import::title_from_name(path).0.trim())
}

/// Refresh Medal Name (D-327): the clip or screenshot takes the title it has in Medal now, over a
/// name given in Digitify; Medal's titles follow it again from then on. Only Medal's (linked to a
/// game); its other details aren't touched. Gives the title put on it.
pub fn refresh_medal_name(conn: &Connection, item: i64, titles: &MedalTitles, deleted: &HashSet<String>) -> AppResult<String> {
    let path: String = conn
        .query_row("SELECT path FROM game_media WHERE item_id = ?1 AND source = 'medal' AND game_id IS NOT NULL ORDER BY pinned DESC LIMIT 1", [item], |row| row.get(0))
        .optional()?
        .ok_or_else(|| AppError::msg("This isn't one of Medal's clips or screenshots."))?;
    let key = path_key(&path);
    let Some(title) = titles.get(&key) else {
        return Err(AppError::msg(if deleted.contains(&key) {
            "Medal has this one in its deleted list, so its title isn't on this computer any more (if it was uploaded, it's only on medal.tv). Its name stays as it is."
        } else {
            "Medal has no title for this one on this computer (none was given there, or it's Untitled). Its name stays as it is."
        }));
    };
    conn.execute("UPDATE items SET title = ?2, sort_title = ?3 WHERE id = ?1", params![item, title, crate::library::sort_key(title)])?;
    crate::library::reindex(conn, item)?;
    conn.execute("UPDATE game_media SET titled = ?2 WHERE item_id = ?1 AND source = 'medal'", params![item, title])?;
    Ok(title.clone())
}

#[tauri::command]
pub async fn game_media_medal_name(state: State<'_, AppState>, item: i64) -> AppResult<String> {
    with_library(&state, move |library| {
        let data = medal_data().ok_or_else(|| AppError::msg("Medal's folder wasn't found on this computer."))?;
        let titles = medal_titles_in(&data);
        let deleted = medal_deleted_in(&data);
        library.db.with(|conn| refresh_medal_name(conn, item, &titles, &deleted))
    })
    .await
}

/// Whether a clip's title is still the one Game media gave it at first ("Fortnite · 2026-08-30
/// 00:20"), whatever its game was called then.
fn first_title(title: &str, stem: &str) -> bool {
    let edit = if stem.contains("-trim-") { " (edit)" } else { "" };
    saved_at(stem).is_some_and(|when| title.ends_with(&format!(" · {when}{edit}")))
}

/// Medal's titles put on its clips (D-311): a clip still called as Digitify named it takes the title
/// it has in Medal, and a new one when it's changed there. One renamed in Digitify keeps its name,
/// and so does one with no title in Medal. One that was in the Library before (adopted) takes it
/// too while it still has the name Game media gave it (D-322); with a name of its own (its file's,
/// or one given), it keeps it. Gives how many changed.
fn put_medal_titles(conn: &mut Connection, titles: &MedalTitles) -> AppResult<usize> {
    if titles.is_empty() {
        return Ok(0);
    }
    let rows: Vec<(String, i64, String, Option<String>)> = conn
        .prepare("SELECT g.path, g.item_id, i.title, g.titled FROM game_media g JOIN items i ON i.id = g.item_id WHERE g.source = 'medal' AND g.game_id IS NOT NULL")?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)))?
        .collect::<Result<_, _>>()?;
    let tx = conn.transaction()?;
    let mut changed = 0;
    for (path, item, current, titled) in rows {
        let Some(title) = titles.get(&path_key(&path)) else { continue };
        // A clip that came back as Digitify names it at first (unlinked and linked again, D-314) is
        // ours too, whatever title it had before.
        // Or one still named as its file is (D-327): Medal's title is what shows, not the file's name.
        let ours = titled.as_deref() == Some(current.as_str()) || current == *title || first_title(&current, &stem(Path::new(&path))) || file_named(&current, &path);
        if !ours {
            continue;
        }
        if current != *title {
            tx.execute("UPDATE items SET title = ?2, sort_title = ?3 WHERE id = ?1", params![item, title, crate::library::sort_key(title)])?;
            crate::library::reindex(&tx, item)?;
            changed += 1;
        }
        if titled.as_deref() != Some(title.as_str()) {
            tx.execute("UPDATE game_media SET titled = ?2 WHERE path = ?1", params![path, title])?;
        }
    }
    tx.commit()?;
    Ok(changed)
}

// ---------------------------------------------------------------------------------------------
// Settings

/// A source as Configuration › Game media shows it.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Source {
    pub key: String,
    pub name: String,
    pub enabled: bool,
    /// The folder chosen for it, over the one found.
    pub folder: Option<String>,
    /// The folders it's read from now: the one chosen, or those found.
    pub folders: Vec<String>,
    /// Whether its app is on this computer (Medal's; Steam's is taken as there).
    pub installed: bool,
    /// Its clips and screenshots that are a game's, in the library (D-281).
    pub clips: i64,
    pub screenshots: i64,
    /// How many clips and screenshots its folders hold, a game's or not; none until a look has
    /// gone through it (or while it's off).
    pub detected: Option<usize>,
    /// On, but none of its folders is there now (a drive unplugged, moved or renamed): Not
    /// connected rather than Watching (D-304).
    pub missing: bool,
}

/// The folders a source is read from now (the one chosen, or those found), and whether its app
/// is on this computer.
fn source_folders(key: &str, folder: Option<&String>) -> (Vec<PathBuf>, bool) {
    let chosen = folder.map(PathBuf::from);
    match key {
        "medal" => (chosen.or_else(medal_folder_found).into_iter().collect(), medal_installed()),
        _ => match chosen {
            Some(folder) => (vec![steam_userdata(&folder)], true),
            None => (super::stores::steam_roots().into_iter().map(|r| r.join("userdata")).filter(|p| p.is_dir()).collect(), true),
        },
    }
}

/// Which of Medal and Steam are on with none of their folders there now (D-304), each looked up
/// once (finding Medal's folder reads its settings, D-310).
type Gone = HashMap<String, bool>;

fn sources_gone(conn: &Connection) -> AppResult<Gone> {
    let mut out = Gone::new();
    for (key, _) in SOURCES {
        let (enabled, folder) = setting(conn, key)?;
        out.insert(key.to_string(), enabled && !source_folders(key, folder.as_ref()).0.iter().any(|f| f.is_dir()));
    }
    Ok(out)
}

fn setting(conn: &Connection, key: &str) -> AppResult<(bool, Option<String>)> {
    Ok(conn
        .query_row("SELECT enabled, folder FROM game_media_sources WHERE key = ?1", [key], |row| Ok((row.get::<_, bool>(0)?, row.get(1)?)))
        .optional()?
        .unwrap_or((false, None)))
}

fn sources(conn: &Connection) -> AppResult<Vec<Source>> {
    let detected = DETECTED.lock().ok().and_then(|d| d.clone());
    let mut counts: HashMap<(String, String), i64> = HashMap::new();
    for row in conn
        .prepare("SELECT source, kind, count(*) FROM game_media WHERE item_id IS NOT NULL AND game_id IS NOT NULL GROUP BY source, kind")?
        .query_map([], |row| Ok(((row.get(0)?, row.get(1)?), row.get(2)?)))?
    {
        let (key, count) = row?;
        counts.insert(key, count);
    }
    SOURCES
        .iter()
        .map(|(key, name)| {
            let (enabled, folder) = setting(conn, key)?;
            let (folders, installed) = source_folders(key, folder.as_ref());
            let missing = enabled && !folders.iter().any(|f| f.is_dir());
            let count = |kind: &str| counts.get(&(key.to_string(), kind.to_string())).copied().unwrap_or(0);
            Ok(Source {
                key: key.to_string(),
                name: name.to_string(),
                enabled,
                folder,
                folders: folders.iter().map(|p| p.display().to_string()).collect(),
                installed,
                clips: count("video"),
                screenshots: count("picture"),
                detected: if enabled { detected.as_ref().map(|d| d.get(*key).copied().unwrap_or(0)) } else { None },
                missing,
            })
        })
        .collect()
}

// ---------------------------------------------------------------------------------------------
// Bringing them in

/// A name found that matches no game in Arcade, left out until it's linked to one.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Unlinked {
    pub name: String,
    pub source: String,
    pub count: usize,
}

/// Every clip and screenshot on this computer, from the sources switched on and the games' own
/// folders (those first: a file there is that game's).
fn find_all(conn: &Connection, games: &[Game]) -> AppResult<(Vec<Found>, HashMap<String, usize>)> {
    let mut found = Vec::new();
    let mut steam_others = 0;
    let own: Vec<(i64, String)> = conn.prepare("SELECT game_id, path FROM game_media_folders")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?.collect::<Result<_, _>>()?;
    for (game, folder) in own {
        let title = games.iter().find(|g| g.id == game).map(|g| g.title.clone()).unwrap_or_default();
        found.extend(media_in(Path::new(&folder), 3).into_iter().map(|path| Found { path, source: "folder", names: vec![title.clone()], game: Some(game) }));
    }
    for source in sources(conn)?.into_iter().filter(|s| s.enabled) {
        if source.key == "medal" {
            for folder in source.folders.iter().map(PathBuf::from) {
                found.extend(medal_media(&folder));
            }
        }
        if source.key == "steam" {
            let (media, others) = steam_media(&source.folders.iter().map(PathBuf::from).collect::<Vec<_>>(), games);
            found.extend(media);
            steam_others += others;
        }
    }
    let mut seen = HashSet::new();
    found.retain(|f| seen.insert(f.path.clone()));
    let mut detected: HashMap<String, usize> = HashMap::new();
    for file in &found {
        *detected.entry(file.source.to_string()).or_default() += 1;
    }
    *detected.entry("steam".into()).or_default() += steam_others;
    Ok((found, detected))
}

fn links(conn: &Connection) -> AppResult<HashMap<String, i64>> {
    Ok(conn.prepare("SELECT name, game_id FROM game_media_links")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?.collect::<Result<_, _>>()?)
}

/// What a look did (D-281), as Look now says it.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LookReport {
    /// Brought into the library, with their game.
    pub added: usize,
    /// Already in, given back to their game.
    pub matched: usize,
    /// Already in, found in a new place (their folder moved or renamed), their items following (D-290).
    pub moved: usize,
    /// Taken off because their file was deleted where it was.
    pub removed: usize,
    /// Files whose names match no game, waiting in Not matched, and how many of those names are new.
    pub waiting: usize,
    pub new_names: usize,
    /// Still being saved: next time.
    pub settling: usize,
    /// Every clip and screenshot in the folders read, a game's or not.
    pub detected: usize,
    /// Not matched or Files detected came out otherwise than before.
    #[serde(skip)]
    pub lists_changed: bool,
}

impl LookReport {
    /// Whether the lists and counts it shows changed.
    fn changed(&self) -> bool {
        self.added > 0 || self.matched > 0 || self.moved > 0 || self.removed > 0 || self.lists_changed
    }
}

/// One look: what's new comes in, the game collections kept as they should be.
pub fn pass(library: &Library) -> AppResult<LookReport> {
    let (games, links, blocked, known, waiting, unnamed, (found, detected)) = library.db.with(|conn| {
        let games = games(conn)?;
        // Already in with its game, taken off Digitify, or its game set by hand (moved, given or
        // unlinked, D-294): left as they are.
        // Put away (D-298) isn't among them: matched again, it comes back as it was.
        let known: HashSet<String> = conn
            .prepare("SELECT path FROM game_media WHERE (item_id IS NOT NULL AND game_id IS NOT NULL) OR (item_id IS NULL AND away = 0) OR pinned = 1")?
            .query_map([], |row| row.get(0))?
            .collect::<Result<_, _>>()?;
        // In the library but with no game (its name unlinked, its game gone): matched again (D-279).
        let waiting: HashSet<String> = conn.prepare("SELECT path FROM game_media WHERE game_id IS NULL AND item_id IS NOT NULL AND pinned = 0")?.query_map([], |row| row.get(0))?.collect::<Result<_, _>>()?;
        // Brought in before their names were kept (D-279): their names are kept now.
        let unnamed: HashSet<String> = conn.prepare("SELECT path FROM game_media WHERE name IS NULL")?.query_map([], |row| row.get(0))?.collect::<Result<_, _>>()?;
        let blocked: HashSet<String> = conn.prepare("SELECT name FROM game_media_blocked")?.query_map([], |row| row.get(0))?.collect::<Result<_, _>>()?;
        let found = find_all(conn, &games)?;
        Ok((games, links(conn)?, blocked, known, waiting, unnamed, found))
    })?;
    let now = SystemTime::now();
    let mut report = LookReport { detected: detected.values().sum(), ..Default::default() };
    let present: HashSet<String> = found.iter().map(|f| f.path.display().to_string()).collect();
    let from_medal = found.iter().any(|f| f.source == "medal");
    let mut unlinked: HashMap<String, Unlinked> = HashMap::new();
    let mut named: Vec<(String, String)> = Vec::new();
    let mut matched: Vec<(String, i64, String)> = Vec::new();
    for file in found {
        let key = file.path.display().to_string();
        let name = file.names.first().cloned().unwrap_or_default();
        if unnamed.contains(&key) {
            named.push((key.clone(), name.clone()));
        }
        if known.contains(&key) {
            continue;
        }
        // A name the owner unlinked matches nothing until it's linked again (D-279).
        let game = if blocked.contains(&norm(&name)) {
            None
        } else {
            match file.game {
                Some(id) => games.iter().find(|g| g.id == id),
                None => game_for(&file.names, &games, &links),
            }
        };
        let Some(game) = game else {
            let entry = unlinked.entry(norm(&name)).or_insert(Unlinked { name, source: file.source.to_string(), count: 0 });
            entry.count += 1;
            report.waiting += 1;
            continue;
        };
        if waiting.contains(&key) {
            matched.push((key, game.id, name));
            continue;
        }
        let Ok(meta) = file.path.metadata() else { continue };
        if now.duration_since(meta.modified().unwrap_or(now)).unwrap_or_default() < SETTLED {
            report.settling += 1;
            continue;
        }
        match bring(library, &file.path, game, file.source, &name, false) {
            Ok(true) => report.moved += 1,
            Ok(false) => report.added += 1,
            Err(_) => {}
        }
    }
    report.matched = matched.len();
    // Deleted where they were (D-281): what Game media brought in goes from the library too, so
    // nothing stays that isn't there. Only when its folder is still there: a folder moved, renamed
    // or on a drive unplugged keeps its files, which follow them when they're found again (D-290).
    // Not those given from the Library, nor those unlinked (back in the Library as any other, D-294),
    // which keep the Library's own ways for a missing file.
    let gone: Vec<(String, i64)> = library.db.with(|conn| {
        let rows: Vec<(String, i64)> = conn.prepare("SELECT path, item_id FROM game_media WHERE item_id IS NOT NULL AND game_id IS NOT NULL AND source != 'library'")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?.collect::<Result<_, _>>()?;
        Ok(rows.into_iter().filter(|(path, _)| !present.contains(path) && gone_from_its_drive(Path::new(path))).collect())
    })?;
    report.removed = gone.len();
    if !named.is_empty() || !matched.is_empty() || !gone.is_empty() {
        library.db.with(|conn| {
            let tx = conn.transaction()?;
            for (path, name) in &named {
                tx.execute("UPDATE game_media SET name = ?2 WHERE path = ?1 AND name IS NULL", params![path, name])?;
            }
            for (path, game, name) in &matched {
                tx.execute("UPDATE game_media SET game_id = ?2, name = ?3 WHERE path = ?1", params![path, game, name])?;
            }
            for (path, item) in &gone {
                tx.execute("DELETE FROM game_media WHERE path = ?1", [path])?;
                tx.execute("DELETE FROM items_fts WHERE rowid = ?1", [item])?;
                tx.execute("DELETE FROM items WHERE id = ?1", [item])?;
            }
            tx.commit()?;
            Ok(())
        })?;
    }
    if let Ok(mut list) = UNLINKED.lock() {
        let before: HashSet<String> = list.iter().map(|u| norm(&u.name)).collect();
        report.new_names = unlinked.keys().filter(|key| !before.contains(*key)).count();
        // The first look finds them all; none of them is news.
        if !LOOKED.load(Ordering::SeqCst) {
            report.new_names = 0;
        }
        let same = before.len() == unlinked.len() && list.iter().all(|u| unlinked.get(&norm(&u.name)).is_some_and(|n| n.count == u.count));
        let mut found: Vec<Unlinked> = unlinked.into_values().collect();
        found.sort_by(|a, b| b.count.cmp(&a.count).then(a.name.cmp(&b.name)));
        *list = found;
        report.lists_changed |= !same;
    }
    if let Ok(mut counts) = DETECTED.lock() {
        report.lists_changed |= counts.as_ref() != Some(&detected);
        *counts = Some(detected);
    }
    // What has no game there now leaves the library till it has one again (D-298); one put away
    // whose file was deleted meanwhile is forgotten.
    library.db.with(|conn| {
        report.removed += put_away(conn)?;
        start_afresh(conn)?;
        let away: Vec<String> = conn.prepare("SELECT path FROM game_media WHERE away = 1")?.query_map([], |row| row.get(0))?.collect::<Result<_, _>>()?;
        for path in away.into_iter().filter(|path| gone_from_its_drive(Path::new(path))) {
            conn.execute("DELETE FROM game_media WHERE path = ?1", [path])?;
        }
        Ok(())
    })?;
    // Medal's titles on its clips (D-311), new ones included.
    if from_medal {
        let titles = medal_titles();
        report.lists_changed |= library.db.with(|conn| put_medal_titles(conn, &titles))? > 0;
    }
    library.db.with(|conn| sync_collections(conn))?;
    LOOKED.store(true, Ordering::SeqCst);
    Ok(report)
}

/// Clips and screenshots that go with their source (D-298) and have no game there now leave the
/// library: their integration was switched off, their name or Other folder unlinked, their game
/// left Arcade. Each is remembered as it was (`kept`), to come back so when
/// it has its game again; its file is never touched. Gives how many went.
pub fn put_away(conn: &mut Connection) -> AppResult<usize> {
    let enabled: HashSet<String> = conn.prepare("SELECT key FROM game_media_sources WHERE enabled = 1")?.query_map([], |row| row.get(0))?.collect::<Result<_, _>>()?;
    let folders: Vec<(i64, String)> = conn.prepare("SELECT game_id, path FROM game_media_folders")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?.collect::<Result<_, _>>()?;
    let rows: Vec<(String, i64, Option<i64>, String, bool)> = conn
        .prepare(&format!("SELECT m.path, m.item_id, g.id, m.source, m.adopted FROM game_media m LEFT JOIN arcade_games g ON g.id = m.game_id WHERE m.item_id IS NOT NULL AND m.source IN {GROUPED}"))?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)))?
        .collect::<Result<_, _>>()?;
    let leaving: Vec<(String, i64, bool)> = rows
        .into_iter()
        .filter(|(path, _, game, source, _)| match game {
            None => true,
            Some(game) if source == "folder" => !folders.iter().any(|(id, folder)| id == game && under(path, folder)),
            Some(_) => !enabled.contains(source),
        })
        .map(|(path, item, _, _, adopted)| (path, item, adopted))
        .collect();
    if leaving.is_empty() {
        return Ok(0);
    }
    let tx = conn.transaction()?;
    let mut items: HashMap<i64, Vec<String>> = HashMap::new();
    for (path, item, adopted) in &leaving {
        if *adopted {
            // Yours before Game media found it: it stays in the Library as any other.
            tx.execute("UPDATE game_media SET away = 1, kept = NULL, game_id = NULL, item_id = NULL, titled = NULL WHERE path = ?1", [path])?;
            continue;
        }
        items.entry(*item).or_default().push(path.clone());
    }
    for (item, paths) in items {
        let kept: Option<String> = tx
            .query_row(
                "SELECT json_object('subtitle', i.subtitle, 'year', i.year, 'description', i.description, 'favorite', i.is_favorite, 'rating', i.rating,                    'note', i.note, 'cover_color', i.cover_color, 'metadata', json(i.metadata), 'added_at', i.added_at, 'last_opened_at', i.last_opened_at,                    'collections', (SELECT json_group_array(ic.collection_id) FROM item_collections ic JOIN collections c ON c.id = ic.collection_id                                    WHERE ic.item_id = i.id AND c.kind != 'game'),                    'hash', (SELECT f.quick_hash FROM versions v JOIN files f ON f.version_id = v.id WHERE v.item_id = i.id ORDER BY f.id LIMIT 1),                    'size', (SELECT f.size FROM versions v JOIN files f ON f.version_id = v.id WHERE v.item_id = i.id ORDER BY f.id LIMIT 1))                  FROM items i WHERE i.id = ?1",
                [item],
                |row| row.get(0),
            )
            .optional()?;
        for path in &paths {
            tx.execute("UPDATE game_media SET away = 1, kept = ?2, game_id = NULL, item_id = NULL, titled = NULL WHERE path = ?1", params![path, kept])?;
        }
        // The same file kept elsewhere for a game (added by hand there too): the item stays for that one.
        let still: bool = tx.query_row("SELECT EXISTS (SELECT 1 FROM game_media WHERE item_id = ?1 AND game_id IS NOT NULL)", [item], |row| row.get(0))?;
        if !still {
            tx.execute("DELETE FROM items_fts WHERE rowid = ?1", [item])?;
            tx.execute("DELETE FROM items WHERE id = ?1", [item])?;
        }
    }
    tx.commit()?;
    log::info!("game media: {} put away (no game there now)", leaving.len());
    Ok(leaving.len())
}

/// A source switched off starts afresh when it's on again (D-300), as the first time it was set
/// up: the names of its files unlinked by hand are linked again, and those linked by hand from Not
/// matched are matched by themselves again (Medal's names are the only ones linked by hand).
pub fn start_afresh(conn: &mut Connection) -> AppResult<usize> {
    let off: Vec<String> = conn.prepare("SELECT key FROM game_media_sources WHERE enabled = 0")?.query_map([], |row| row.get(0))?.collect::<Result<_, _>>()?;
    let mut forgotten = 0;
    for key in off {
        let names: HashSet<String> = conn
            .prepare("SELECT DISTINCT name FROM game_media WHERE source = ?1 AND name IS NOT NULL")?
            .query_map([&key], |row| row.get::<_, String>(0))?
            .collect::<Result<Vec<_>, _>>()?
            .iter()
            .map(|name| norm(name))
            .collect();
        for name in &names {
            forgotten += conn.execute("DELETE FROM game_media_blocked WHERE name = ?1", [name])?;
        }
        if key == "medal" {
            forgotten += conn.execute("DELETE FROM game_media_links", [])?;
        }
    }
    Ok(forgotten)
}

/// Whether `path` is inside `folder` (or is it).
fn under(path: &str, folder: &str) -> bool {
    // Windows' paths whichever way their slashes lean and in any case; Linux's as they are.
    let plain = |text: &str| if cfg!(windows) { text.replace('/', "\\").to_lowercase() } else { text.to_string() };
    let sep = if cfg!(windows) { '\\' } else { '/' };
    let (path, folder) = (plain(path), plain(folder).trim_end_matches(sep).to_string());
    path == folder || path.starts_with(&format!("{folder}{sep}"))
}

/// One put away coming back (D-298): its item is given what it had (its favorite, collections,
/// details), and it's no longer away. `kept` is what was remembered of it.
fn bring_back(conn: &Connection, item: i64, kept: &str) -> AppResult<()> {
    conn.execute(
        "UPDATE items SET subtitle = json_extract(?2, '$.subtitle'), year = json_extract(?2, '$.year'), description = json_extract(?2, '$.description'),            is_favorite = coalesce(json_extract(?2, '$.favorite'), 0), rating = json_extract(?2, '$.rating'), note = json_extract(?2, '$.note'),            cover_color = json_extract(?2, '$.cover_color'), metadata = coalesce(json_extract(?2, '$.metadata'), metadata),            added_at = coalesce(json_extract(?2, '$.added_at'), added_at), last_opened_at = json_extract(?2, '$.last_opened_at') WHERE id = ?1",
        params![item, kept],
    )?;
    // Into the collections it was in, those still there.
    conn.execute(
        "INSERT OR IGNORE INTO item_collections (item_id, collection_id) SELECT ?1, c.id FROM json_each(json_extract(?2, '$.collections')) j JOIN collections c ON c.id = j.value",
        params![item, kept],
    )?;
    crate::library::reindex(conn, item)?;
    Ok(())
}

/// A file deleted where it was: not there, though its folder is (D-290). A folder moved or
/// renamed, or a drive unplugged, isn't a file deleted.
fn gone_from_its_drive(path: &Path) -> bool {
    !path.exists() && path.parent().is_some_and(|folder| !folder.as_os_str().is_empty() && folder.is_dir())
}

/// The same file found somewhere else (D-290): its folder moved or renamed, or it was renamed. The
/// item it already was follows it, with its favorites, collections and the rest, rather than a
/// second one coming in. Gives whether it did.
fn follow_moved(conn: &mut Connection, item: i64, key: &str, source: &str) -> AppResult<bool> {
    let before: Vec<String> = conn
        .prepare("SELECT path FROM game_media WHERE item_id = ?1 AND path != ?2")?
        .query_map(params![item, key], |row| row.get(0))?
        .collect::<Result<_, _>>()?;
    let Some(old) = before.into_iter().find(|path| !Path::new(path).exists()) else {
        return Ok(false);
    };
    let tx = conn.transaction()?;
    tx.execute(
        concat!(
            "UPDATE files SET path = ?2, volume_id = ?3, status = 'ok', last_seen_at = ",
            crate::db::now!(),
            " WHERE path = ?1 AND version_id IN (SELECT id FROM versions WHERE item_id = ?4)"
        ),
        params![old, key, crate::files::volume_serial(Path::new(key)), item],
    )?;
    tx.execute("DELETE FROM game_media WHERE path = ?1", [key])?;
    tx.execute("UPDATE game_media SET path = ?2, source = ?3 WHERE path = ?1", params![old, key, source])?;
    tx.commit()?;
    log::info!("game media {old} found at {key}: its item follows it");
    Ok(true)
}

/// One file into the library for `game`, remembered.
/// Gives whether it was already in, found in a new place (D-290).
/// `by_hand`: picked for this game (Add › From files…), which it then is, every copy of it (one
/// item, one game, D-294). Otherwise the same file already in elsewhere keeps it with that one's
/// game, and one whose game was set by hand keeps it.
fn bring(library: &Library, path: &Path, game: &Game, source: &str, name: &str, by_hand: bool) -> AppResult<bool> {
    let key = path.display().to_string();
    // Put away before (D-298): it comes back as it was. Or, new here, the same file put away under
    // another name or folder (renamed or moved while away), by its fingerprint.
    // Only an item made now takes what was kept: never one already in the Library with the same file.
    let (known_here, kept, newest): (bool, Option<String>, i64) = library.db.with(|conn| {
        let newest = conn.query_row("SELECT coalesce(max(id), 0) FROM items", [], |row| row.get(0))?;
        let (known, kept) = match conn.query_row("SELECT kept FROM game_media WHERE path = ?1 AND away = 1", [&key], |row| row.get(0)).optional()? {
            Some(kept) => (true, kept),
            None => (conn.query_row("SELECT EXISTS (SELECT 1 FROM game_media WHERE path = ?1)", [&key], |row| row.get(0))?, None),
        };
        Ok((known, kept, newest))
    })?;
    let title = title_for(&game.title, &stem(path));
    let item = match crate::import::import_game_media(library, path, Some(&title)) {
        Ok(item) => item,
        Err(e) => {
            log::warn!("game media {key} skipped: {e}");
            // Remembered all the same, so it isn't tried every few seconds.
            library.db.with(|conn| {
                conn.execute("INSERT OR IGNORE INTO game_media (path, game_id, item_id, source, kind, name) VALUES (?1, ?2, NULL, ?3, ?4, ?5)", params![key, game.id, source, kind(path), name])?;
                Ok(())
            })?;
            return Err(e);
        }
    };
    let moved = library.db.with(|conn| {
        // Already yours in the Library, not one Game media made: it stays yours when its game goes.
        let adopted: bool = item <= newest && conn.query_row("SELECT NOT EXISTS (SELECT 1 FROM game_media WHERE item_id = ?1 AND path != ?2)", params![item, key], |row| row.get(0))?;
        let moved = follow_moved(conn, item, &key, source)?;
        let (game_id, pinned): (Option<i64>, bool) = if by_hand {
            conn.execute("UPDATE game_media SET game_id = ?2, pinned = 1 WHERE item_id = ?1", params![item, game.id])?;
            (Some(game.id), true)
        } else {
            conn.query_row("SELECT game_id, pinned FROM game_media WHERE item_id = ?1 AND path != ?2 ORDER BY pinned DESC LIMIT 1", params![item, key], |row| Ok((row.get(0)?, row.get(1)?)))
                .optional()?
                .unwrap_or((Some(game.id), false))
        };
        conn.execute(
            "INSERT INTO game_media (path, game_id, item_id, source, kind, name, pinned, adopted) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?9) \
             ON CONFLICT(path) DO UPDATE SET game_id = CASE WHEN game_media.pinned = 1 AND NOT ?8 THEN game_media.game_id ELSE excluded.game_id END, \
             pinned = max(game_media.pinned, excluded.pinned), item_id = excluded.item_id, name = coalesce(excluded.name, game_media.name), away = 0, kept = NULL, \
             adopted = CASE WHEN game_media.item_id = excluded.item_id THEN max(game_media.adopted, excluded.adopted) ELSE excluded.adopted END",
            params![key, game_id, item, source, kind(path), name, pinned, by_hand, adopted],
        )?;
        if item <= newest {
            // An item that was already there: it keeps its own.
        } else if let Some(kept) = &kept {
            bring_back(conn, item, kept)?;
        } else if !known_here {
            let print: Option<(String, i64)> = conn
                .query_row("SELECT f.quick_hash, f.size FROM versions v JOIN files f ON f.version_id = v.id WHERE v.item_id = ?1 AND f.quick_hash IS NOT NULL ORDER BY f.id LIMIT 1", [item], |row| Ok((row.get(0)?, row.get(1)?)))
                .optional()?;
            if let Some((hash, size)) = print {
                let before: Vec<(String, String)> = conn
                    .prepare("SELECT path, kept FROM game_media WHERE away = 1 AND kept IS NOT NULL AND json_extract(kept, '$.hash') = ?1 AND json_extract(kept, '$.size') = ?2")?
                    .query_map(params![hash, size], |row| Ok((row.get(0)?, row.get(1)?)))?
                    .collect::<Result<_, _>>()?;
                if let Some((old, kept)) = before.into_iter().find(|(old, _)| !Path::new(old).exists()) {
                    bring_back(conn, item, &kept)?;
                    conn.execute("DELETE FROM game_media WHERE path = ?1", [old])?;
                }
            }
        }
        Ok(moved)
    })?;
    Ok(moved)
}

/// A clip Game media brought in, by its item (D-275): its file, when it's there.
pub fn clip_of(library: &Library, item: i64) -> AppResult<Option<PathBuf>> {
    library.db.with(|conn| {
        let path: Option<String> = conn
            .query_row("SELECT path FROM game_media WHERE item_id = ?1 AND kind = 'video' LIMIT 1", [item], |row| row.get(0))
            .optional()?;
        Ok(path.map(PathBuf::from).filter(|path| path.is_file()))
    })
}

/// What a clip is, for the web view.
pub fn clip_mime(path: &Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).as_deref() {
        Some("webm") => "video/webm",
        Some("mov") => "video/quicktime",
        Some("mkv") => "video/x-matroska",
        Some("avi") => "video/x-msvideo",
        _ => "video/mp4",
    }
}

fn kind(path: &Path) -> &'static str {
    if extension_in(path, &VIDEOS) {
        "video"
    } else {
        "picture"
    }
}

/// The game collections as the remembered files say: one per game in each of Pictures and
/// Videos, named after it, with its cover, holding its files; any with nothing goes.
pub fn sync_collections(conn: &mut Connection) -> AppResult<()> {
    let tx = conn.transaction()?;
    let wanted: Vec<(i64, i64, i64)> = tx
        .prepare("SELECT DISTINCT i.category_id, m.game_id, m.item_id FROM game_media m JOIN items i ON i.id = m.item_id JOIN arcade_games g ON g.id = m.game_id")?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
        .collect::<Result<_, _>>()?;
    let mut collections: HashMap<(i64, i64), i64> = tx
        .prepare("SELECT category_id, json_extract(settings, '$.game'), id FROM collections WHERE kind = 'game'")?
        .query_map([], |row| Ok(((row.get(0)?, row.get::<_, Option<i64>>(1)?.unwrap_or(0)), row.get(2)?)))?
        .collect::<Result<_, _>>()?;
    let mut members: HashSet<(i64, i64)> = HashSet::new();
    let mut touched: HashSet<i64> = HashSet::new();
    for (category, game, item) in wanted {
        let collection = match collections.get(&(category, game)) {
            Some(id) => *id,
            None => {
                tx.execute(
                    "INSERT INTO collections (category_id, kind, name, sort_name, settings) SELECT ?1, 'game', title, sort_title, json_object('game', id) FROM arcade_games WHERE id = ?2",
                    params![category, game],
                )?;
                let id = tx.last_insert_rowid();
                collections.insert((category, game), id);
                id
            }
        };
        members.insert((item, collection));
        if tx.execute("INSERT OR IGNORE INTO item_collections (item_id, collection_id) VALUES (?1, ?2)", params![item, collection])? > 0 {
            touched.insert(item);
        }
    }
    // What's in a game collection that isn't that game's any more (moved, unlinked) comes out.
    let inside: Vec<(i64, i64)> = tx
        .prepare("SELECT ic.item_id, ic.collection_id FROM item_collections ic JOIN collections c ON c.id = ic.collection_id WHERE c.kind = 'game'")?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<Result<_, _>>()?;
    for (item, collection) in inside {
        if !members.contains(&(item, collection)) {
            tx.execute("DELETE FROM item_collections WHERE item_id = ?1 AND collection_id = ?2", params![item, collection])?;
            touched.insert(item);
        }
    }
    // Each named after its game and with its cover, as Arcade has them now.
    tx.execute(
        "UPDATE collections SET name = g.title, sort_name = g.sort_title, cover_key = g.cover_key \
         FROM arcade_games g WHERE collections.kind = 'game' AND g.id = json_extract(collections.settings, '$.game') \
         AND (collections.name IS NOT g.title OR collections.cover_key IS NOT g.cover_key)",
        [],
    )?;
    tx.execute("DELETE FROM collections WHERE kind = 'game' AND NOT EXISTS (SELECT 1 FROM item_collections ic WHERE ic.collection_id = collections.id)", [])?;
    for item in touched {
        crate::library::reindex(&tx, item)?;
    }
    tx.commit()?;
    Ok(())
}

/// Looks every few seconds while a library is open, telling the app what came in (`game-media`).
pub fn watch(app: AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(5));
        loop {
            let _ = look(&app, false);
            std::thread::sleep(EVERY);
        }
    });
}

/// One look now. With one under way, the watch's own skips it; Look now (`wait`) waits for it to
/// end and looks again, so what it says is what this look found (D-281). The app hears of each
/// that changed anything (`game-media`).
pub fn look(app: &AppHandle, wait: bool) -> AppResult<LookReport> {
    while RUNNING.swap(true, Ordering::SeqCst) {
        if !wait {
            return Ok(LookReport::default());
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    let report = app.state::<AppState>().library().and_then(|library| pass(&library));
    RUNNING.store(false, Ordering::SeqCst);
    match &report {
        Ok(report) if report.changed() => {
            if report.added > 0 {
                log::info!("game media: {} clips and screenshots added", report.added);
            }
            let _ = app.emit("game-media", report.added);
        }
        Ok(_) => {}
        Err(e) => log::warn!("game media: {e}"),
    }
    report
}

// ---------------------------------------------------------------------------------------------
// A game's media

/// One of a game's clips or screenshots, as its item in Pictures or Videos.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Media {
    pub id: i64,
    pub title: String,
    pub cover_key: Option<String>,
    pub path: String,
    pub source: String,
    pub video: bool,
    /// The game's collection it's in, in Videos or Pictures (D-277).
    pub collection: Option<i64>,
    /// Linked one by one (D-294): added by hand, given from the Library, or moved here. Otherwise
    /// it came from one of the folders in `locations`.
    pub single: bool,
}

/// A game's clips and screenshots, newest first.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameMedia {
    pub clips: Vec<Media>,
    pub screenshots: Vec<Media>,
    pub folders: Vec<Folder>,
    /// Every folder its clips and screenshots come from (D-282): its Other folders, and those Game
    /// media found them in (Medal's, Steam's), each once. Not the files linked one by one.
    pub locations: Vec<Location>,
}

/// A folder a game's clips and screenshots are in.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Location {
    /// Its first folder (an Other folder's only one).
    pub path: String,
    /// Every folder its files are in (D-300): a Medal name's clips, screenshots and edits together.
    pub paths: Vec<String>,
    /// "medal", "steam" or "folder" (one of its Other folders).
    pub source: String,
    /// The name its files were matched by (Unlink takes that name off), for the sources'.
    pub name: Option<String>,
    pub clips: i64,
    pub screenshots: i64,
    /// One of its Other folders: its id.
    pub folder_id: Option<i64>,
    /// A Game media watched folder that isn't there now (its drive unplugged, moved or renamed):
    /// Not connected rather than Watching (D-302).
    pub missing: bool,
}

/// A folder of one game's own.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    pub id: i64,
    pub game_id: i64,
    pub title: String,
    pub path: String,
}

fn folders(conn: &Connection, game: Option<i64>) -> AppResult<Vec<Folder>> {
    Ok(conn
        .prepare("SELECT f.id, f.game_id, g.title, f.path FROM game_media_folders f JOIN arcade_games g ON g.id = f.game_id WHERE ?1 IS NULL OR f.game_id = ?1 ORDER BY g.sort_title, f.path")?
        .query_map([game], |row| Ok(Folder { id: row.get(0)?, game_id: row.get(1)?, title: row.get(2)?, path: row.get(3)? }))?
        .collect::<Result<_, _>>()?)
}

/// Folders as shown (D-280): as this system writes them.
fn shown(mut folders: Vec<Folder>) -> Vec<Folder> {
    for folder in &mut folders {
        folder.path = crate::files::native(&folder.path);
    }
    folders
}

/// A game's folders (D-282): each of its Other folders, then each name Medal's and Steam's files
/// were matched by, with every folder they're in (D-300). Files linked one by one aren't a
/// folder's (D-294).
fn locations(conn: &Connection, game: i64) -> AppResult<Vec<Location>> {
    let own = folders(conn, Some(game))?;
    let mut list: Vec<Location> = own
        .iter()
        .map(|f| {
            let path = crate::files::native(&f.path);
            Location { paths: vec![path.clone()], path, source: "folder".into(), name: None, clips: 0, screenshots: 0, folder_id: Some(f.id), missing: !Path::new(&f.path).is_dir() }
        })
        .collect();
    let rows: Vec<(String, String, Option<String>, String)> = conn
        .prepare(&format!("SELECT path, source, name, kind FROM game_media WHERE game_id = ?1 AND item_id IS NOT NULL AND source IN {GROUPED} ORDER BY path"))?
        .query_map([game], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)))?
        .collect::<Result<_, _>>()?;
    for (path, source, name, kind) in rows {
        let video = kind == "video";
        // A file of one of its Other folders counts there.
        if source == "folder" {
            if let Some(at) = own.iter().position(|f| under(&path, &f.path)) {
                let location = &mut list[at];
                *(if video { &mut location.clips } else { &mut location.screenshots }) += 1;
                continue;
            }
        }
        let folder = Path::new(&path).parent().map(|p| crate::files::native(&p.to_string_lossy())).unwrap_or_default();
        let name = if matches!(source.as_str(), "medal" | "steam") { name } else { None };
        // One for each name (each folder, without one), with all the folders its files are in.
        let at = match list.iter().position(|l| l.folder_id.is_none() && l.source == source && l.name.as_deref().map(norm) == name.as_deref().map(norm) && (name.is_some() || l.path == folder)) {
            Some(at) => at,
            None => {
                list.push(Location { path: folder.clone(), paths: Vec::new(), source, name, clips: 0, screenshots: 0, folder_id: None, missing: false });
                list.len() - 1
            }
        };
        let location = &mut list[at];
        if !location.paths.contains(&folder) {
            location.paths.push(folder);
        }
        *(if video { &mut location.clips } else { &mut location.screenshots }) += 1;
    }
    // Medal's and Steam's: Not connected when the source's folders, or all of the name's, aren't there (D-304).
    let gone = if list.iter().any(|l| l.folder_id.is_none()) { sources_gone(conn)? } else { Gone::new() };
    for location in list.iter_mut().filter(|l| l.folder_id.is_none()) {
        location.missing = gone.get(&location.source).copied().unwrap_or(false) || !location.paths.iter().any(|p| Path::new(p).is_dir());
    }
    Ok(list)
}

pub fn of_game(conn: &Connection, game: i64) -> AppResult<GameMedia> {
    let media: Vec<Media> = conn
        .prepare(
            "SELECT i.id, i.title, i.cover_key, m.path, m.source, m.kind = 'video', \
               (SELECT c.id FROM item_collections ic JOIN collections c ON c.id = ic.collection_id \
                WHERE ic.item_id = i.id AND c.kind = 'game' AND json_extract(c.settings, '$.game') = m.game_id LIMIT 1), m.source IN ('added', 'library') \
             FROM game_media m JOIN items i ON i.id = m.item_id \
             WHERE m.game_id = ?1 GROUP BY i.id ORDER BY i.added_at DESC, m.path DESC",
        )?
        .query_map([game], |row| {
            Ok(Media { id: row.get(0)?, title: row.get(1)?, cover_key: row.get(2)?, path: row.get(3)?, source: row.get(4)?, video: row.get(5)?, collection: row.get(6)?, single: row.get(7)? })
        })?
        .collect::<Result<_, _>>()?;
    // Newest first, by when each file was made (D-306): its creation or, if earlier (a copy keeps
    // its modified date), its last change; a file not there now goes last, in the order it came in.
    let made = |path: &str| {
        std::fs::metadata(path).ok().and_then(|m| {
            let modified = m.modified().ok();
            match (m.created().ok(), modified) {
                (Some(c), Some(w)) => Some(c.min(w)),
                (c, w) => c.or(w),
            }
        })
    };
    let mut media: Vec<(Option<SystemTime>, Media)> = media.into_iter().map(|m| (made(&m.path), m)).collect();
    media.sort_by(|a, b| b.0.cmp(&a.0));
    let (clips, screenshots) = media.into_iter().map(|(_, m)| m).partition(|m| m.video);
    Ok(GameMedia { clips, screenshots, folders: shown(folders(conn, Some(game))?), locations: locations(conn, game)? })
}

// ---------------------------------------------------------------------------------------------
// Commands

fn library_of(app: &AppHandle) -> AppResult<std::sync::Arc<Library>> {
    app.state::<AppState>().library()
}

/// A game's clips, screenshots and folders (its details in Arcade).
#[tauri::command]
pub async fn game_media(state: State<'_, AppState>, game: i64) -> AppResult<GameMedia> {
    with_library(&state, move |library| library.db.with(|conn| of_game(conn, game))).await
}

/// The sources, the links and the names waiting for one, and every game's own folders
/// (Configuration › Game media).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    pub sources: Vec<Source>,
    pub unlinked: Vec<Unlinked>,
    pub links: Vec<Link>,
    pub folders: Vec<Folder>,
    pub clips: i64,
    pub screenshots: i64,
    /// Every clip and screenshot in the folders read, a game's or not (D-281), once looked.
    pub detected: Option<usize>,
    /// Whether a look has finished yet (the unmatched names are known).
    pub looked: bool,
}

/// A name or a folder and the game its clips and screenshots are of (D-279): every one, whether
/// linked by hand or matched by itself, from any source, and each game's own folders.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Link {
    pub name: String,
    pub game_id: i64,
    pub title: String,
    /// Where its files come from ("medal", "steam", "folder").
    pub sources: Vec<String>,
    /// How many of its files are in.
    pub count: i64,
    /// Linked by hand (otherwise matched by itself).
    pub manual: bool,
    /// A game's own folder: its id (unlinked by it).
    pub folder_id: Option<i64>,
    /// The game's files linked one by one (D-294), each managed in its Folders & files.
    pub single: bool,
    /// A Game media watched folder that isn't there now: Not connected rather than Watching (D-302).
    pub missing: bool,
}

/// Every name and folder linked to a game, and each game's files linked one by one, by game then name.
/// Linked, with which of Medal and Steam aren't there now (`gone`, from the sources just read).
fn linked(conn: &Connection, gone: &Gone) -> AppResult<Vec<Link>> {
    let titles: HashMap<i64, String> = conn.prepare("SELECT id, title FROM arcade_games")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?.collect::<Result<_, _>>()?;
    let mut by_name: HashMap<(String, i64), Link> = HashMap::new();
    let rows: Vec<(String, String, i64)> = conn
        .prepare("SELECT name, source, game_id FROM game_media WHERE game_id IS NOT NULL AND item_id IS NOT NULL AND name IS NOT NULL AND source IN ('medal', 'steam')")?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
        .collect::<Result<_, _>>()?;
    for (name, source, game) in rows {
        let Some(title) = titles.get(&game) else { continue };
        let entry = by_name.entry((norm(&name), game)).or_insert_with(|| Link { name: name.clone(), game_id: game, title: title.clone(), sources: Vec::new(), count: 0, manual: false, folder_id: None, single: false, missing: false });
        entry.count += 1;
        if !entry.sources.contains(&source) {
            entry.sources.push(source);
        }
    }
    let manual: Vec<(String, i64)> = conn.prepare("SELECT name, game_id FROM game_media_links")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?.collect::<Result<_, _>>()?;
    for (key, game) in manual {
        let Some(title) = titles.get(&game) else { continue };
        by_name.entry((key.clone(), game)).or_insert_with(|| Link { name: key.clone(), game_id: game, title: title.clone(), sources: Vec::new(), count: 0, manual: true, folder_id: None, single: false, missing: false }).manual = true;
    }
    // A name with none of its files in (its source off, or nothing saved under it now) isn't listed (D-300).
    let mut list: Vec<Link> = by_name.into_values().filter(|link| link.count > 0).collect();
    // A Medal or Steam name is Not connected when its source's folders aren't there (D-304).
    for link in &mut list {
        link.missing = !link.sources.is_empty() && link.sources.iter().all(|s| gone.get(s.as_str()).copied().unwrap_or(false));
    }
    for folder in folders(conn, None)? {
        let count = conn.query_row(
            "SELECT count(*) FROM game_media WHERE source = 'folder' AND game_id = ?1 AND item_id IS NOT NULL AND substr(path, 1, length(?2)) = ?2",
            params![folder.game_id, folder.path],
            |row| row.get(0),
        )?;
        let missing = !Path::new(&folder.path).is_dir();
        list.push(Link { name: crate::files::native(&folder.path), game_id: folder.game_id, title: folder.title, sources: vec!["folder".into()], count, manual: true, folder_id: Some(folder.id), single: false, missing });
    }
    let singles: Vec<(i64, i64)> = conn
        .prepare("SELECT game_id, count(DISTINCT item_id) FROM game_media WHERE game_id IS NOT NULL AND item_id IS NOT NULL AND source IN ('added', 'library') GROUP BY game_id")?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<Result<_, _>>()?;
    for (game, count) in singles {
        let Some(title) = titles.get(&game) else { continue };
        list.push(Link { name: "Files linked one by one".into(), game_id: game, title: title.clone(), sources: Vec::new(), count, manual: true, folder_id: None, single: true, missing: false });
    }
    list.sort_by(|a, b| {
        a.title.to_lowercase().cmp(&b.title.to_lowercase()).then(a.single.cmp(&b.single)).then(a.folder_id.is_some().cmp(&b.folder_id.is_some())).then(a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(list)
}

#[tauri::command]
pub async fn game_media_overview(state: State<'_, AppState>) -> AppResult<Overview> {
    with_library(&state, move |library| {
        library.db.with(|conn| {
            let count = |kind: &str| conn.query_row("SELECT count(*) FROM game_media WHERE kind = ?1 AND item_id IS NOT NULL AND game_id IS NOT NULL", [kind], |row| row.get(0));
            let mut sources = sources(conn)?;
            // Medal's and Steam's folders looked up once, for the sources and for Linked (D-310).
            let links = linked(conn, &sources.iter().map(|s| (s.key.clone(), s.missing)).collect())?;
            for source in &mut sources {
                source.folders = source.folders.iter().map(|f| crate::files::native(f)).collect();
                source.folder = source.folder.as_deref().map(crate::files::native);
            }
            let detected = DETECTED.lock().ok().and_then(|d| d.as_ref().map(|d| d.values().sum()));
            Ok(Overview {
                sources,
                unlinked: UNLINKED.lock().map(|u| u.clone()).unwrap_or_default(),
                links,
                folders: shown(folders(conn, None)?),
                clips: count("video")?,
                screenshots: count("picture")?,
                detected,
                looked: LOOKED.load(Ordering::SeqCst),
            })
        })
    })
    .await
}

/// A source on or off, and its folder (none: the one found).
#[tauri::command]
pub async fn game_media_set_source(app: AppHandle, state: State<'_, AppState>, key: String, enabled: bool, folder: Option<String>) -> AppResult<()> {
    if !SOURCES.iter().any(|(k, _)| *k == key) {
        return Err(AppError::msg("That isn't one of the sources."));
    }
    let folder = folder.map(|f| crate::files::native(&f)).filter(|f| !f.is_empty());
    if folder.as_ref().is_some_and(|f| !Path::new(f).is_dir()) {
        return Err(AppError::msg("That folder isn't there."));
    }
    with_library(&state, move |library| {
        library.db.with(|conn| {
            conn.execute(
                "INSERT INTO game_media_sources (key, enabled, folder) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET enabled = excluded.enabled, folder = excluded.folder",
                params![key, enabled, folder],
            )?;
            // Switched off (D-298): what it brought leaves the library and its games at once, each
            // remembered to come back as it was when it's switched on again; the files stay. Its
            // names linked or unlinked by hand are forgotten, to start afresh (D-300).
            put_away(conn)?;
            start_afresh(conn)?;
            sync_collections(conn)
        })
    })
    .await?;
    let _ = app.emit("game-media", 0);
    look_soon(app);
    Ok(())
}

/// A name found to a game (none: unlinked). Its files already in come out of that game.
#[tauri::command]
pub async fn game_media_link(app: AppHandle, state: State<'_, AppState>, name: String, game: Option<i64>) -> AppResult<()> {
    let key = norm(&name);
    if key.is_empty() {
        return Err(AppError::msg("That name has no letters or numbers to match."));
    }
    with_library(&state, move |library| {
        library.db.with(|conn| {
            match game {
                Some(game) => {
                    // To the game it matches by itself: only no longer unlinked, matched as before
                    // rather than "Linked by you" (D-300). Otherwise linked by hand.
                    let games = games(conn)?;
                    if game_for(std::slice::from_ref(&name), &games, &HashMap::new()).is_some_and(|g| g.id == game) {
                        conn.execute("DELETE FROM game_media_links WHERE name = ?1", [&key])?;
                    } else {
                        conn.execute("INSERT INTO game_media_links (name, game_id) VALUES (?1, ?2) ON CONFLICT(name) DO UPDATE SET game_id = excluded.game_id", params![key, game])?;
                    }
                    conn.execute("DELETE FROM game_media_blocked WHERE name = ?1", [&key])?;
                }
                None => {
                    unlink_name(conn, &key)?;
                    // Its files have no game now: they leave the library till it's linked again (D-298).
                    put_away(conn)?;
                }
            }
            if let Ok(mut list) = UNLINKED.lock() {
                list.retain(|u| norm(&u.name) != key);
            }
            sync_collections(conn)
        })
    })
    .await?;
    look_soon(app);
    Ok(())
}

/// A folder of one game's own: whatever is in it is that game's.
#[tauri::command]
pub async fn game_media_folder_add(app: AppHandle, state: State<'_, AppState>, game: i64, path: String) -> AppResult<()> {
    let path = crate::files::native(&path);
    if !Path::new(&path).is_dir() {
        return Err(AppError::msg("That folder isn't there."));
    }
    with_library(&state, move |library| {
        library.db.with(|conn| {
            conn.execute("INSERT OR IGNORE INTO game_media_folders (game_id, path) VALUES (?1, ?2)", params![game, path])?;
            Ok(())
        })
    })
    .await?;
    look_soon(app);
    Ok(())
}

/// A name unlinked (D-279): its link goes, and only the files matched by that name leave their
/// game (they stay in the library). It matches nothing until it's linked again, even a game's own
/// name; it waits in Not matched. A file whose game was set by hand stays as it is (D-294).
fn unlink_name(conn: &Connection, key: &str) -> AppResult<()> {
    conn.execute("DELETE FROM game_media_links WHERE name = ?1", [key])?;
    conn.execute("INSERT OR IGNORE INTO game_media_blocked (name) VALUES (?1)", [key])?;
    let rows: Vec<(String, String)> = conn
        .prepare("SELECT path, name FROM game_media WHERE game_id IS NOT NULL AND name IS NOT NULL AND source IN ('medal', 'steam')")?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<Result<_, _>>()?;
    for (path, name) in rows {
        if norm(&name) == key {
            conn.execute("UPDATE game_media SET game_id = NULL WHERE path = ?1", [path])?;
        }
    }
    Ok(())
}

/// A game's folder unlinked (D-279): no longer read, and what came from it leaves the game (it
/// stays in the library). A file in it whose game was set by hand stays as it is (D-294).
#[tauri::command]
pub async fn game_media_folder_remove(app: AppHandle, state: State<'_, AppState>, id: i64) -> AppResult<()> {
    with_library(&state, move |library| {
        library.db.with(|conn| {
            let folder: Option<(i64, String)> = conn.query_row("SELECT game_id, path FROM game_media_folders WHERE id = ?1", [id], |row| Ok((row.get(0)?, row.get(1)?))).optional()?;
            conn.execute("DELETE FROM game_media_folders WHERE id = ?1", [id])?;
            if let Some((game, path)) = folder {
                conn.execute(
                    "UPDATE game_media SET game_id = NULL WHERE source = 'folder' AND game_id = ?1 AND pinned = 0 AND substr(path, 1, length(?2)) = ?2",
                    params![game, path],
                )?;
            }
            // What came from it leaves the library with it (D-298), till the folder is added again.
            put_away(conn)?;
            sync_collections(conn)
        })
    })
    .await?;
    look_soon(app);
    Ok(())
}

/// Clips and screenshots picked by hand, into a game's, kept where they are.
#[tauri::command]
pub async fn game_media_add_files(app: AppHandle, game: i64, paths: Vec<String>) -> AppResult<usize> {
    let library = library_of(&app)?;
    let added = crate::library::blocking(move || {
        let found = library.db.with(|conn| Ok(games(conn)?.into_iter().find(|g| g.id == game)))?.ok_or_else(|| AppError::msg("That game is no longer in Arcade."))?;
        let mut added = 0;
        for path in paths.iter().map(PathBuf::from).filter(|p| is_media(p)) {
            // One Medal, Steam or an Other folder brings goes with it (D-298), not by hand.
            let theirs: bool = library.db.with(|conn| {
                Ok(conn.query_row(
                    &format!("SELECT EXISTS (SELECT 1 FROM game_media WHERE path = ?1 AND source IN {GROUPED} AND (item_id IS NOT NULL OR away = 1))"),
                    [path.display().to_string()],
                    |row| row.get(0),
                )?)
            })?;
            if theirs {
                continue;
            }
            if bring(&library, &path, &found, "added", &found.title, true).is_ok() {
                added += 1;
            }
        }
        library.db.with(|conn| sync_collections(conn))?;
        Ok(added)
    })
    .await?;
    let _ = app.emit("game-media", added);
    Ok(added)
}

/// A video or picture already in the library that no game has, to give to one (D-276).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Candidate {
    pub id: i64,
    pub title: String,
    pub cover_key: Option<String>,
}

/// Videos (`kind` "video") or pictures in the library with a file of their own here and no game
/// (unlinked ones too, D-294), newest first: what Add from the Library offers (D-276).
#[tauri::command]
pub async fn game_media_candidates(state: State<'_, AppState>, kind: String) -> AppResult<Vec<Candidate>> {
    with_library(&state, move |library| library.db.with(|conn| candidates(conn, &kind))).await
}

fn candidates(conn: &Connection, kind: &str) -> AppResult<Vec<Candidate>> {
    let category = if kind == "video" { "videos" } else { "pictures" };
    let mut stmt = conn.prepare(
        "SELECT i.id, i.title, i.cover_key FROM items i JOIN categories c ON c.id = i.category_id          WHERE c.key = ?1 AND NOT EXISTS (SELECT 1 FROM game_media gm WHERE gm.item_id = i.id AND gm.game_id IS NOT NULL)          AND EXISTS (SELECT 1 FROM versions v JOIN files f ON f.version_id = v.id WHERE v.item_id = i.id)          ORDER BY i.added_at DESC, i.id DESC LIMIT 5000",
    )?;
    let rows = stmt
        .query_map([category], |row| Ok(Candidate { id: row.get(0)?, title: row.get(1)?, cover_key: row.get(2)? }))?
        .collect::<Result<_, _>>()?;
    Ok(rows)
}

/// Videos or pictures of the library given to a game (D-276): each becomes one of its clips or
/// screenshots, in its collection, where it is and as it's titled. One a game already has is left;
/// one unlinked before is linked again, to this game (D-294).
#[tauri::command]
pub async fn game_media_add_items(app: AppHandle, state: State<'_, AppState>, game: i64, items: Vec<i64>) -> AppResult<usize> {
    let added = with_library(&state, move |library| {
        library.db.with(|conn| {
            let added = add_items(conn, &library.folder, game, &items)?;
            sync_collections(conn)?;
            Ok(added)
        })
    })
    .await?;
    let _ = app.emit("game-media", added);
    Ok(added)
}

fn add_items(conn: &Connection, folder: &crate::library_folder::LibraryFolder, game: i64, items: &[i64]) -> AppResult<usize> {
    let mut added = 0;
    for item in items {
        let row: Option<(String, String, String)> = conn
            .query_row(
                "SELECT f.path, f.storage, c.key FROM items i JOIN categories c ON c.id = i.category_id                  JOIN versions v ON v.item_id = i.id JOIN files f ON f.version_id = v.id                  WHERE i.id = ?1 AND c.key IN ('videos', 'pictures')                  AND NOT EXISTS (SELECT 1 FROM game_media gm WHERE gm.item_id = i.id AND gm.game_id IS NOT NULL) ORDER BY f.id LIMIT 1",
                [item],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()?;
        let Some((stored, storage, category)) = row else { continue };
        let path = folder.resolve(&stored, &storage);
        let kind = if category == "videos" { "video" } else { "picture" };
        // Unlinked before: linked again where it was remembered, wherever it came from.
        if conn.execute("UPDATE game_media SET game_id = ?2, pinned = 1 WHERE item_id = ?1", params![item, game])? == 0 {
            conn.execute(
                concat!(
                    "INSERT INTO game_media (path, game_id, item_id, source, kind, pinned, added_at) VALUES (?1, ?2, ?3, 'library', ?4, 1, ",
                    crate::db::now!(),
                    // Its file put away by Medal, Steam or a folder (yours before, D-298): given from
                    // the Library now, it's linked one by one from here on.
                    ") ON CONFLICT(path) DO UPDATE SET game_id = excluded.game_id, item_id = excluded.item_id, pinned = 1, source = 'library', away = 0, kept = NULL, adopted = 0"
                ),
                params![path.to_string_lossy(), game, item, kind],
            )?;
        }
        added += 1;
    }
    Ok(added)
}

/// Clips or screenshots unlinked (D-276, D-294): off their game, from wherever they came, and back
/// in the library as any other picture or video, the file left where it is. Remembered so, a look
/// doesn't give them to a game again; one is linked again by adding it to a game.
#[tauri::command]
pub async fn game_media_unassign(app: AppHandle, state: State<'_, AppState>, items: Vec<i64>) -> AppResult<()> {
    with_library(&state, move |library| library.db.with(|conn| unlink_items(conn, &items))).await?;
    let _ = app.emit("game-media", 0);
    Ok(())
}

/// Only those added by hand are moved or unlinked one by one (D-298): Medal's and Steam's go with
/// their integration, an Other folder's with that folder.
fn by_hand_only(conn: &Connection, items: &[i64]) -> AppResult<()> {
    let mut grouped = conn.prepare(&format!("SELECT source FROM game_media WHERE item_id = ?1 AND game_id IS NOT NULL AND source IN {GROUPED} LIMIT 1"))?;
    for item in items {
        if let Some(source) = grouped.query_row([item], |row| row.get::<_, String>(0)).optional()? {
            return Err(AppError::msg(match source.as_str() {
                "folder" => "This clip or screenshot comes from one of the game's Game media watched folders, so it goes with that folder: it isn't moved or unlinked by itself. Unlink the folder in Arcade › Configuration › Game media to take all of its files off the game.".to_string(),
                source => {
                    let name = if source == "medal" { "Medal" } else { "Steam" };
                    format!("This clip or screenshot comes from {name}, so it goes with {name}: it isn't moved or unlinked by itself. Turn {name} off, or unlink the name it was saved under, in Arcade › Configuration › Game media.")
                }
            }));
        }
    }
    Ok(())
}

fn unlink_items(conn: &mut Connection, items: &[i64]) -> AppResult<()> {
    by_hand_only(conn, items)?;
    for item in items {
        conn.execute("UPDATE game_media SET game_id = NULL, pinned = 1 WHERE item_id = ?1", [item])?;
    }
    sync_collections(conn)
}

/// Clips or screenshots (their items) to another game's, every copy of each (one item, one game,
/// D-294); kept with it, whatever a look would match them to.
#[tauri::command]
pub async fn game_media_move(app: AppHandle, state: State<'_, AppState>, items: Vec<i64>, game: i64) -> AppResult<()> {
    with_library(&state, move |library| library.db.with(|conn| move_items(conn, &items, game))).await?;
    let _ = app.emit("game-media", 0);
    Ok(())
}

fn move_items(conn: &mut Connection, items: &[i64], game: i64) -> AppResult<()> {
    by_hand_only(conn, items)?;
    for item in items {
        conn.execute("UPDATE game_media SET game_id = ?2, pinned = 1 WHERE item_id = ?1", params![item, game])?;
    }
    sync_collections(conn)
}

/// Looks now (Configuration's Look now); says what it did.
#[tauri::command]
pub async fn game_media_look_now(app: AppHandle) -> AppResult<LookReport> {
    crate::library::blocking(move || look(&app, true)).await
}

/// A look right after a change (a source, a link, a folder), even with one under way, so the
/// lists and counts follow it at once; the app hears of it either way.
fn look_soon(app: AppHandle) {
    std::thread::spawn(move || {
        let _ = look(&app, true);
        let _ = app.emit("game-media", 0);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_lose_their_dates_and_numbers() {
        assert_eq!(without_stamp("Halo Infinite 2024-01-05 14-22-10"), "Halo Infinite");
        assert_eq!(without_stamp("The Legend of Zelda (USA)-240105-142210"), "The Legend of Zelda (USA)");
        assert_eq!(without_stamp("ULUS10041_00000"), "ULUS10041");
        assert_eq!(without_stamp("GMSE01-3"), "GMSE01");
        assert_eq!(without_stamp("Crash Bandicoot 2024-01-05_14-22-10"), "Crash Bandicoot");
        assert_eq!(without_stamp("Portal"), "Portal");
        assert_eq!(without_stamp("Fortnite   12_19_2025 11_00_37 PM (1)"), "Fortnite");
        assert_eq!(without_stamp("Super Mario 64 2024-01-05 14-22-10"), "Super Mario 64");
        assert_eq!(without_stamp("20240105142210_1"), "20240105142210_1");
    }

    #[test]
    fn medal_names_and_titles() {
        assert_eq!(medal_name("MedalTVFortnite20260830002016447-trim-1788117228168").as_deref(), Some("Fortnite"));
        assert_eq!(medal_name("MedalTVBreadFred20261205170330718").as_deref(), Some("BreadFred"));
        assert_eq!(medal_name("MedalTVRocketLeague20261205170330718").as_deref(), Some("RocketLeague"));
        assert_eq!(medal_name("Fortnite 2024"), None);
        assert_eq!(title_for("Fortnite", "MedalTVFortnite20260830002016447"), "Fortnite · 2026-08-30 00:20");
        assert_eq!(title_for("Fortnite", "MedalTVFortnite20260830002016447-trim-1788117228168"), "Fortnite · 2026-08-30 00:20 (edit)");
        assert_eq!(title_for("Halo", "Halo shot"), "Halo shot");
        assert_eq!(title_for("Fortnite", "Fortnite   9_25_2026 10_26_41 AM"), "Fortnite · 2026-09-25 10:26");
        assert_eq!(title_for("Fortnite", "Fortnite   12_19_2025 11_00_37 PM (1)"), "Fortnite · 2025-12-19 23:00");
        assert_eq!(title_for("Halo", "Halo Infinite 2024-01-05 14-22-10"), "Halo · 2024-01-05 14:22");
        assert_eq!(title_for("Halo", "20240105142210_1"), "Halo · 2024-01-05 14:22");
        assert_eq!(medal_path(b"\xc8.C:\\\\Users\\\\me\\\\Videos\\\\Medal Clips\\\\"), Some(PathBuf::from("C:\\Users\\me\\Videos\\Medal Clips\\")));
        assert_eq!(medal_path(b"\x98C:\\\\Medal"), Some(PathBuf::from("C:\\Medal")));
    }

    #[test]
    fn library_media_given_to_a_game() {
        let mut conn = crate::db::memory();
        conn.execute("INSERT INTO arcade_games (path, platform, title, sort_title) VALUES ('/f.exe', 'pc', 'Fortnite', 'fortnite')", []).unwrap();
        for (title, category) in [("My clip", "videos"), ("A photo", "pictures"), ("Taken", "videos")] {
            conn.execute(&format!("INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = '{category}'), ?1, ?1)"), [title]).unwrap();
            let item = conn.last_insert_rowid();
            conn.execute("INSERT INTO versions (item_id, kind) VALUES (?1, 'digital')", [item]).unwrap();
            conn.execute("INSERT INTO files (version_id, path, storage) VALUES (?1, ?2, 'referenced')", params![conn.last_insert_rowid(), format!("C:/media/{title}.mp4")]).unwrap();
        }
        conn.execute("INSERT INTO game_media (path, game_id, item_id, source, kind, added_at) VALUES ('C:/media/Taken.mp4', 1, 3, 'medal', 'video', '2026-01-01')", []).unwrap();
        let titles = |conn: &Connection, kind: &str| candidates(conn, kind).unwrap().into_iter().map(|c| c.title).collect::<Vec<_>>();
        assert_eq!(titles(&conn, "video"), ["My clip"], "a game's clip isn't offered");
        assert_eq!(titles(&conn, "picture"), ["A photo"]);
        let folder = crate::library_folder::LibraryFolder { root: PathBuf::from("C:/lib") };
        assert_eq!(add_items(&conn, &folder, 1, &[1, 2, 3]).unwrap(), 2, "the one a game has is left");
        sync_collections(&mut conn).unwrap();
        let kinds: Vec<(i64, String, String)> = conn.prepare("SELECT item_id, kind, source FROM game_media ORDER BY item_id").unwrap().query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap().collect::<Result<_, _>>().unwrap();
        assert_eq!(kinds, [(1, "video".into(), "library".into()), (2, "picture".into(), "library".into()), (3, "video".into(), "medal".into())]);
        assert!(titles(&conn, "video").is_empty());
        let collections: i64 = conn.query_row("SELECT count(*) FROM collections WHERE kind = 'game'", [], |r| r.get(0)).unwrap();
        assert_eq!(collections, 2, "Fortnite in Videos and in Pictures");
    }

    #[test]
    fn sources_start_off_but_a_library_keeps_its_own() {
        let conn = crate::db::memory();
        assert!(sources(&conn).unwrap().iter().all(|s| !s.enabled), "a new library: every source off");
        conn.execute("INSERT INTO arcade_games (path, platform, title, sort_title) VALUES ('/f.exe', 'pc', 'Fortnite', 'fortnite')", []).unwrap();
        conn.execute("INSERT INTO game_media_sources (key, enabled) VALUES ('steam', 0)", []).unwrap();
        crate::reshape::after(&conn, 44).unwrap();
        let on: Vec<(String, bool)> = sources(&conn).unwrap().into_iter().map(|s| (s.key, s.enabled)).collect();
        assert_eq!(on, [("medal".into(), true), ("steam".into(), false)], "one that had them keeps each as it was");
    }

    #[test]
    fn a_games_folders_are_all_listed() {
        let conn = crate::db::memory();
        conn.execute("INSERT INTO arcade_games (path, platform, title, sort_title) VALUES ('/f.exe', 'pc', 'Fortnite', 'fortnite')", []).unwrap();
        conn.execute("INSERT INTO game_media_folders (game_id, path) VALUES (1, '/own')", []).unwrap();
        for (path, source, name, kind) in [("/medal/Clips/Fortnite/a.mp4", "medal", "Fortnite", "video"), ("/medal/Clips/Fortnite/b.mp4", "medal", "Fortnite", "video"), ("/medal/Screenshots/Fortnite/c.png", "medal", "Fortnite", "picture"), ("/own/d.png", "folder", "Fortnite", "picture"), ("/captures/Fortnite e.png", "added", "Fortnite", "picture")] {
            conn.execute("INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = 'videos'), 'c', 'c')", []).unwrap();
            conn.execute("INSERT INTO game_media (path, game_id, item_id, source, kind, name, pinned) VALUES (?1, 1, ?2, ?3, ?4, ?5, ?3 = 'added')", params![path, conn.last_insert_rowid(), source, kind, name]).unwrap();
        }
        let listed: Vec<(Vec<String>, String, i64, i64, bool)> =
            locations(&conn, 1).unwrap().into_iter().map(|l| (l.paths.iter().map(|p| p.replace('\\', "/")).collect(), l.source, l.clips, l.screenshots, l.folder_id.is_some())).collect();
        assert_eq!(
            listed,
            [
                (vec!["/own".into()], "folder".into(), 0, 1, true),
                (vec!["/medal/Clips/Fortnite".into(), "/medal/Screenshots/Fortnite".into()], "medal".into(), 2, 1, false),
            ],
            "its Other folder, then each name with every folder its files were found in (D-300); not a file linked by itself"
        );
        let single: Vec<(String, bool)> = of_game(&conn, 1).unwrap().screenshots.into_iter().map(|m| (m.path, m.single)).collect();
        assert!(single.contains(&("/captures/Fortnite e.png".into(), true)) && single.contains(&("/own/d.png".into(), false)), "{single:?}");
    }

    #[test]
    fn a_moved_file_keeps_its_item_and_a_moved_folder_isnt_deleted() {
        let dir = std::env::temp_dir().join(format!("digitify-moved-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("Fortnite old")).unwrap();
        let old = dir.join("Fortnite").join("a.mp4");
        let new = dir.join("Fortnite old").join("a.mp4");
        std::fs::write(&new, b"clip").unwrap();
        // Its folder renamed: not deleted. A file gone from a folder that's there: deleted.
        assert!(!gone_from_its_drive(&old), "its folder moved, not deleted");
        assert!(gone_from_its_drive(&dir.join("Fortnite old").join("b.mp4")), "deleted from its folder");

        let mut conn = crate::db::memory();
        conn.execute("INSERT INTO arcade_games (path, platform, title, sort_title) VALUES ('/f.exe', 'pc', 'Fortnite', 'fortnite')", []).unwrap();
        conn.execute("INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = 'videos'), 'My best', 'my best')", []).unwrap();
        let item = conn.last_insert_rowid();
        conn.execute("INSERT INTO versions (item_id, kind) VALUES (?1, 'digital')", [item]).unwrap();
        let (old_key, new_key) = (old.display().to_string(), new.display().to_string());
        conn.execute("INSERT INTO files (version_id, path, storage, status) VALUES (?1, ?2, 'referenced', 'missing')", params![conn.last_insert_rowid(), old_key]).unwrap();
        conn.execute("INSERT INTO game_media (path, game_id, item_id, source, kind, name) VALUES (?1, 1, ?2, 'medal', 'video', 'Fortnite')", params![old_key, item]).unwrap();

        assert!(follow_moved(&mut conn, item, &new_key, "folder").unwrap(), "found at its new place");
        let file: (String, String) = conn.query_row("SELECT path, status FROM files", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
        assert_eq!(file, (new_key.clone(), "ok".into()), "the item's file follows it");
        let media: Vec<(String, i64, String)> = conn.prepare("SELECT path, item_id, source FROM game_media").unwrap().query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap().collect::<Result<_, _>>().unwrap();
        assert_eq!(media, [(new_key.clone(), item, "folder".into())], "one record, the same item");
        assert!(!follow_moved(&mut conn, item, &new_key, "folder").unwrap(), "nothing more to follow");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn unlinking_a_name_takes_only_its_own_files() {
        let conn = crate::db::memory();
        conn.execute("INSERT INTO arcade_games (path, platform, title, sort_title) VALUES ('/f.exe', 'pc', 'Fortnite', 'fortnite')", []).unwrap();
        for (n, name) in [(1, "Fortnite"), (2, "Fortnite"), (3, "Fortnite Chapter 5")] {
            conn.execute("INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = 'videos'), 'c', 'c')", []).unwrap();
            conn.execute("INSERT INTO game_media (path, game_id, item_id, source, kind, name) VALUES (?1, 1, ?2, 'medal', 'video', ?3)", params![format!("C:/m/{n}.mp4"), conn.last_insert_rowid(), name]).unwrap();
        }
        conn.execute("INSERT INTO game_media_links (name, game_id) VALUES ('fortnitechapter5', 1)", []).unwrap();
        let listed = |conn: &Connection| linked(conn, &sources_gone(conn).unwrap()).unwrap().into_iter().map(|l| (l.name, l.count, l.manual)).collect::<Vec<_>>();
        assert_eq!(listed(&conn), [("Fortnite".into(), 2, false), ("Fortnite Chapter 5".into(), 1, true)], "matched by itself and linked by hand, both listed");
        unlink_name(&conn, "fortnitechapter5").unwrap();
        let games: Vec<Option<i64>> = conn.prepare("SELECT game_id FROM game_media ORDER BY path").unwrap().query_map([], |r| r.get(0)).unwrap().collect::<Result<_, _>>().unwrap();
        assert_eq!(games, [Some(1), Some(1), None], "Fortnite's own Medal clips stay");
        let blocked: i64 = conn.query_row("SELECT count(*) FROM game_media_blocked WHERE name = 'fortnitechapter5'", [], |r| r.get(0)).unwrap();
        assert_eq!(blocked, 1, "it waits in Not matched until linked again");
        assert_eq!(listed(&conn), [("Fortnite".into(), 2, false)]);
    }

    #[test]
    fn only_files_added_by_hand_are_moved_or_unlinked_one_by_one() {
        let mut conn = crate::db::memory();
        for title in ["Fortnite", "Roblox"] {
            conn.execute("INSERT INTO arcade_games (path, platform, title, sort_title) VALUES (?1, 'pc', ?1, ?1)", [title]).unwrap();
        }
        conn.execute("INSERT INTO game_media_folders (game_id, path) VALUES (1, 'C:/own')", []).unwrap();
        conn.execute("INSERT INTO game_media_sources (key, enabled) VALUES ('medal', 1)", []).unwrap();
        // 1 and 2: Medal's, matched by name; 3: from Fortnite's Other folder; 4: added by hand.
        for (n, path, source, name) in [(1, "C:/m/1.mp4", "medal", "Fortnite"), (2, "C:/m/2.mp4", "medal", "Fortnite"), (3, "C:/own/3.png", "folder", "Fortnite"), (4, "C:/x/4.png", "added", "Fortnite")] {
            conn.execute("INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = 'videos'), ?1, ?1)", [format!("c{n}")]).unwrap();
            conn.execute("INSERT INTO game_media (path, game_id, item_id, source, kind, name, pinned) VALUES (?1, 1, ?2, ?3, 'video', ?4, ?3 = 'added')", params![path, n, source, name]).unwrap();
        }
        sync_collections(&mut conn).unwrap();
        let state = |conn: &Connection| -> Vec<(String, Option<i64>, Option<i64>, bool)> {
            conn.prepare("SELECT path, item_id, game_id, away FROM game_media ORDER BY path").unwrap().query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))).unwrap().collect::<Result<_, _>>().unwrap()
        };
        // Medal's and the folder's go with them (D-298): not moved or unlinked one by one.
        assert!(move_items(&mut conn, &[2], 2).unwrap_err().to_string().contains("Medal"));
        assert!(unlink_items(&mut conn, &[3]).unwrap_err().to_string().contains("folder"));
        assert!(unlink_items(&mut conn, &[1, 4]).is_err(), "nothing done when one of them can't be");
        // The one added by hand is: unlinked, it's back in the Library as any other.
        unlink_items(&mut conn, &[4]).unwrap();
        assert_eq!(put_away(&mut conn).unwrap(), 0, "nothing without its game yet");
        let items = |conn: &Connection| -> Vec<i64> { conn.prepare("SELECT id FROM items ORDER BY id").unwrap().query_map([], |r| r.get(0)).unwrap().collect::<Result<_, _>>().unwrap() };
        assert_eq!(items(&conn), [1, 2, 3, 4]);

        // A favorite in a collection of yours, to see it come back so.
        conn.execute("UPDATE items SET is_favorite = 1, rating = 4 WHERE id = 2", []).unwrap();
        conn.execute("INSERT INTO collections (category_id, name, sort_name) VALUES ((SELECT id FROM categories WHERE key = 'videos'), 'Wins', 'wins')", []).unwrap();
        let wins = conn.last_insert_rowid();
        conn.execute("INSERT INTO item_collections (item_id, collection_id) VALUES (2, ?1)", [wins]).unwrap();
        // Medal off: its files leave the Library and the game; their records stay, put away.
        conn.execute("UPDATE game_media_sources SET enabled = 0 WHERE key = 'medal'", []).unwrap();
        assert_eq!(put_away(&mut conn).unwrap(), 2);
        assert_eq!(items(&conn), [3, 4]);
        let st = state(&conn);
        assert_eq!((st[1].1, st[1].2, st[1].3), (None, None, true), "C:/m/2.mp4 put away");
        // Coming back (a look brings it in as a new item): as it was.
        let kept: String = conn.query_row("SELECT kept FROM game_media WHERE path = 'C:/m/2.mp4'", [], |r| r.get(0)).unwrap();
        conn.execute("INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = 'videos'), 'c2', 'c2')", []).unwrap();
        let again = conn.last_insert_rowid();
        bring_back(&conn, again, &kept).unwrap();
        let back: (bool, Option<i64>) = conn.query_row("SELECT is_favorite, rating FROM items WHERE id = ?1", [again], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
        assert_eq!(back, (true, Some(4)));
        let held: i64 = conn.query_row("SELECT count(*) FROM item_collections WHERE item_id = ?1 AND collection_id = ?2", [again, wins], |r| r.get(0)).unwrap();
        assert_eq!(held, 1, "back in Wins");

        // The Other folder unlinked: what came from it leaves too. Its game gone does the same.
        conn.execute("DELETE FROM game_media_folders", []).unwrap();
        assert_eq!(put_away(&mut conn).unwrap(), 1);
        assert_eq!(items(&conn), [4, again]);
        // One that was yours in the Library before Game media found it stays yours.
        conn.execute("INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = 'pictures'), 'Mine', 'mine')", []).unwrap();
        let mine = conn.last_insert_rowid();
        conn.execute("INSERT INTO game_media (path, game_id, item_id, source, kind, name, adopted) VALUES ('C:/s/5.png', 2, ?1, 'steam', 'picture', 'Roblox', 1)", [mine]).unwrap();
        conn.execute("DELETE FROM arcade_games WHERE id = 2", []).unwrap();
        assert_eq!(put_away(&mut conn).unwrap(), 1);
        assert!(items(&conn).contains(&mine), "kept in the Library as any other");
        assert!(crate::library::refuse_linked(&conn, &[mine]).is_ok(), "and removed as any other");
        assert_eq!(under("C:\\own\\a\\b.png", "c:/OWN/"), cfg!(windows));
        assert!(under("/home/me/own/b.png", "/home/me/own"));
        assert!(!under("/home/me/owner/b.png", "/home/me/own"));
    }

    #[test]
    fn a_watched_folder_not_there_is_not_connected() {
        let conn = crate::db::memory();
        let dir = std::env::temp_dir().join(format!("digitify-gm-connected-{}", std::process::id()));
        let gone = dir.join("gone");
        std::fs::create_dir_all(dir.join("Clips").join("Fortnite")).unwrap();
        conn.execute("INSERT INTO arcade_games (path, platform, title, sort_title) VALUES ('/f.exe', 'pc', 'Fortnite', 'fortnite')", []).unwrap();
        conn.execute("INSERT INTO game_media_sources (key, enabled, folder) VALUES ('medal', 1, ?1)", [dir.to_string_lossy()]).unwrap();
        conn.execute("INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = 'videos'), 'c', 'c')", []).unwrap();
        let clip = dir.join("Clips").join("Fortnite").join("a.mp4");
        conn.execute("INSERT INTO game_media (path, game_id, item_id, source, kind, name) VALUES (?1, 1, ?2, 'medal', 'video', 'Fortnite')", params![clip.to_string_lossy(), conn.last_insert_rowid()]).unwrap();
        conn.execute("INSERT INTO game_media_folders (game_id, path) VALUES (1, ?1)", [gone.to_string_lossy()]).unwrap();
        let states = |conn: &Connection| -> Vec<(String, bool)> { let mut l: Vec<_> = linked(conn, &sources_gone(conn).unwrap()).unwrap().into_iter().map(|l| (l.sources.join(","), l.missing)).collect(); l.sort(); l };
        // Medal's folder there: Watching; a Game media watched folder that isn't: Not connected.
        assert_eq!(states(&conn), vec![("folder".to_string(), true), ("medal".to_string(), false)]);
        assert!(!sources(&conn).unwrap().iter().find(|s| s.key == "medal").unwrap().missing);
        let medal = locations(&conn, 1).unwrap().into_iter().find(|l| l.source == "medal").unwrap();
        assert!(!medal.missing);
        // Medal's folder gone (a drive unplugged): Medal and its names are Not connected too.
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(states(&conn), vec![("folder".to_string(), true), ("medal".to_string(), true)]);
        assert!(sources(&conn).unwrap().iter().find(|s| s.key == "medal").unwrap().missing);
        assert!(locations(&conn, 1).unwrap().into_iter().find(|l| l.source == "medal").unwrap().missing);
        // Off, it isn't Not connected: it isn't watching at all.
        conn.execute("UPDATE game_media_sources SET enabled = 0 WHERE key = 'medal'", []).unwrap();
        assert!(!sources(&conn).unwrap().iter().find(|s| s.key == "medal").unwrap().missing);
    }

    /// Medal's metadata as Medal writes it: a header, `title` first, then the rest.
    fn medal_meta(title: &str, content: Option<&str>) -> Vec<u8> {
        let text = |t: &str| -> Vec<u8> { if t.len() <= 11 { [vec![((t.len() as u8) << 4) | 7], t.as_bytes().to_vec()].concat() } else { [vec![0xC7, t.len() as u8], t.as_bytes().to_vec()].concat() } };
        let mut meta = vec![0xDC, 0x12, 0x8A];
        meta.extend(text("title"));
        meta.extend(text(title));
        meta.extend(text("clipDuration"));
        meta.extend([0x95, b'6', b'0']);
        if let Some(content) = content {
            meta.extend(text("contentTitle"));
            meta.extend(text(content));
        }
        meta
    }

    #[test]
    fn a_clips_title_in_medal() {
        assert_eq!(medal_title(&medal_meta("Goober Game", Some("Goober Game"))).as_deref(), Some("Goober Game"));
        assert_eq!(medal_title(&medal_meta("Overstimulated breakdown (After the tournament)", None)).as_deref(), Some("Overstimulated breakdown (After the tournament)"));
        assert_eq!(medal_title(&medal_meta("", Some("Maybe es la crema que esta adentro"))).as_deref(), Some("Maybe es la crema que esta adentro"));
        assert_eq!(medal_title(&medal_meta("", Some("Untitled"))), None, "Medal's Untitled is no title");
        assert_eq!(medal_title(&medal_meta("  ", None)), None);
        assert_eq!(medal_title(b"\xDC\x01"), None, "cut short: nothing");
    }

    #[test]
    fn medals_titles_read_from_a_copy_with_its_journal() {
        let data = std::env::temp_dir().join(format!("digitify-medal-titles-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&data);
        std::fs::create_dir_all(&data).unwrap();
        let db = data.join("medal-1.db");
        // Medal open, as it always is: what it wrote lately is still in its journal.
        let medal = Connection::open(&db).unwrap();
        medal.execute_batch("PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0; CREATE TABLE contents (created_at INTEGER NOT NULL, video_path TEXT, image_path TEXT, metadata BLOB NOT NULL, local_content_id TEXT UNIQUE NOT NULL);").unwrap();
        let add = |id: &str, path: &str, meta: Vec<u8>| medal.execute("INSERT INTO contents (created_at, video_path, metadata, local_content_id) VALUES (0, ?1, ?2, ?3)", params![path, meta, id]).unwrap();
        add("a", r"C:\Medal\Clips\Fortnite\MedalTVFortnite20261204144001271.mp4", medal_meta("Goober Game", None));
        add("b", r"C:\Medal\Clips\Fortnite\MedalTVFortnite20261205033419667.mp4", medal_meta("", Some("Untitled")));
        let before = (std::fs::metadata(&db).unwrap().len(), std::fs::metadata(&db).unwrap().modified().unwrap());
        let titles = medal_titles_in(&data);
        assert_eq!(titles.get(&path_key("c:/medal/clips/fortnite/MedalTVFortnite20261204144001271.mp4")).map(String::as_str), Some("Goober Game"));
        assert_eq!(titles.len(), 1, "the untitled one has none");
        // Medal's database itself untouched.
        assert_eq!((std::fs::metadata(&db).unwrap().len(), std::fs::metadata(&db).unwrap().modified().unwrap()), before);
        // A title given later is read again.
        medal.execute("UPDATE contents SET metadata = ?1 WHERE local_content_id = 'b'", [medal_meta("No AFK", None)]).unwrap();
        assert_eq!(medal_titles_in(&data).get(&path_key(r"C:\Medal\Clips\Fortnite\MedalTVFortnite20261205033419667.mp4")).map(String::as_str), Some("No AFK"));
        drop(medal);
        std::fs::remove_dir_all(&data).unwrap();
    }

    #[test]
    fn refresh_medal_name_puts_medals_title_back_and_says_why_when_it_cant() {
        let conn = crate::db::memory();
        conn.execute("INSERT INTO arcade_games (path, platform, title, sort_title) VALUES ('/f.exe', 'pc', 'Fortnite', 'fortnite')", []).unwrap();
        let clip = |path: &str, title: &str, source: &str| -> i64 {
            conn.execute("INSERT INTO items (category_id, title, sort_title, description) VALUES ((SELECT id FROM categories WHERE key = 'videos'), ?1, ?1, 'kept')", [title]).unwrap();
            let item = conn.last_insert_rowid();
            conn.execute("INSERT INTO game_media (path, game_id, item_id, source, kind, name) VALUES (?1, 1, ?2, ?3, 'video', 'Fortnite')", params![path, item, source]).unwrap();
            item
        };
        let renamed = clip(r"C:\Medal\Clips\Fortnite\MedalTVFortnite20261204144001271.mp4", "My own name", "medal");
        let gone = clip(r"C:\Medal\Clips\Fortnite\MedalTVFortnite20261203000659338.mp4", "Fortnite · 2026-12-03 00:06", "medal");
        let untitled = clip(r"C:\Medal\Clips\Fortnite\MedalTVFortnite20261130101010101.mp4", "Fortnite · 2026-11-30 10:10", "medal");
        let steam = clip(r"C:\Steam\shot.png", "A shot", "steam");
        let titles: MedalTitles = [(path_key(r"C:\Medal\Clips\Fortnite\MedalTVFortnite20261204144001271.mp4"), "Goober Game".to_string())].into_iter().collect();
        let deleted: HashSet<String> = [path_key(r"C:\Medal\Clips\Fortnite\MedalTVFortnite20261203000659338.mp4")].into_iter().collect();
        let row = |item: i64| -> (String, String, Option<String>) {
            conn.query_row("SELECT i.title, i.description, g.titled FROM items i JOIN game_media g ON g.item_id = i.id WHERE i.id = ?1", [item], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap()
        };
        // Over a name given in Digitify, asked for: Medal's title, its other details as they were.
        assert_eq!(refresh_medal_name(&conn, renamed, &titles, &deleted).unwrap(), "Goober Game");
        assert_eq!(row(renamed), ("Goober Game".into(), "kept".into(), Some("Goober Game".into())));
        // Deleted in Medal, untitled there, or not Medal's: says so, and nothing changes.
        assert!(refresh_medal_name(&conn, gone, &titles, &deleted).unwrap_err().to_string().contains("deleted list"));
        assert!(refresh_medal_name(&conn, untitled, &titles, &deleted).unwrap_err().to_string().contains("no title"));
        assert!(refresh_medal_name(&conn, steam, &titles, &deleted).is_err());
        assert_eq!(row(gone).0, "Fortnite · 2026-12-03 00:06");
        assert_eq!(row(steam).0, "A shot");
    }

    #[test]
    fn medals_deleted_list_read_by_file() {
        let data = std::env::temp_dir().join(format!("digitify-medal-deleted-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&data);
        std::fs::create_dir_all(&data).unwrap();
        let medal = Connection::open(data.join("medal-1.db")).unwrap();
        medal.execute_batch("CREATE TABLE deleted_contents (local_content_id TEXT, deleted_at INTEGER, blob BLOB);").unwrap();
        // As Medal writes it: the path inside, its backslashes doubled.
        let blob = [b"\xdc\x16#\xa7video_path\xc8c".as_slice(), br"C:\\Medal\\Clips\\Fortnite\\MedalTVFortnite20261203000659338.mp4", b"\xa7image_path\x00"].concat();
        medal.execute("INSERT INTO deleted_contents VALUES ('a', 1, ?1)", [blob]).unwrap();
        drop(medal);
        let deleted = medal_deleted_in(&data);
        assert!(deleted.contains(&path_key(r"C:\Medal\Clips\Fortnite\MedalTVFortnite20261203000659338.mp4")), "{deleted:?}");
        assert_eq!(deleted.len(), 1);
        std::fs::remove_dir_all(&data).unwrap();
    }

    #[test]
    fn medals_titles_on_clips_but_not_over_a_name_given_in_digitify() {
        let mut conn = crate::db::memory();
        conn.execute("INSERT INTO arcade_games (path, platform, title, sort_title) VALUES ('/f.exe', 'pc', 'Fortnite', 'fortnite')", []).unwrap();
        let clip = |stem: &str, title: &str, adopted: bool| -> (String, i64) {
            conn.execute("INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = 'videos'), ?1, ?1)", [title]).unwrap();
            let item = conn.last_insert_rowid();
            let path = format!(r"C:\Medal\Clips\Fortnite\{stem}.mp4");
            conn.execute("INSERT INTO game_media (path, game_id, item_id, source, kind, name, adopted) VALUES (?1, 1, ?2, 'medal', 'video', 'Fortnite', ?3)", params![path, item, adopted]).unwrap();
            (path, item)
        };
        let (named, named_item) = clip("MedalTVFortnite20261204144001271", "Fortnite · 2026-12-04 14:40", false);
        let (renamed, renamed_item) = clip("MedalTVFortnite20261205033419667", "My best win", false);
        let (edit, edit_item) = clip("MedalTVFortnite20261203232042400-trim-1796396", "Fortnite · 2026-12-03 23:20 (edit)", false);
        // In the Library before (adopted), still as Game media named it (D-322): Medal's title.
        let (yours, yours_item) = clip("MedalTVFortnite20261201213528591", "Fortnite · 2026-12-01 21:35", true);
        // In the Library before with its file's name: Medal's title shows instead (D-327).
        let (own, own_item) = clip("MedalTVFortnite20261202101010101", "MedalTVFortnite20261202101010101", true);
        let (_, untitled_item) = clip("MedalTVFortnite20261130101010101", "Fortnite · 2026-11-30 10:10", false);
        let title = |conn: &Connection, item: i64| -> String { conn.query_row("SELECT title FROM items WHERE id = ?1", [item], |r| r.get(0)).unwrap() };
        let mut titles: MedalTitles = [(&named, "Goober Game"), (&renamed, "No AFK"), (&edit, "Ghosty Busty"), (&yours, "Im Dead"), (&own, "Kum")].into_iter().map(|(p, t)| (path_key(p), t.to_string())).collect();
        assert_eq!(put_medal_titles(&mut conn, &titles).unwrap(), 4);
        assert_eq!(title(&conn, named_item), "Goober Game");
        assert_eq!(title(&conn, edit_item), "Ghosty Busty");
        assert_eq!(title(&conn, renamed_item), "My best win", "renamed in Digitify: kept");
        assert_eq!(title(&conn, yours_item), "Im Dead", "in the Library before, as Game media named it: Medal's title");
        assert_eq!(title(&conn, own_item), "Kum", "named as its file: Medal's title");
        assert_eq!(title(&conn, untitled_item), "Fortnite · 2026-11-30 10:10", "no title in Medal: kept");
        let found: i64 = conn.query_row("SELECT count(*) FROM items_fts WHERE items_fts MATCH 'goober'", [], |r| r.get(0)).unwrap();
        assert_eq!(found, 1, "found by its new title");
        // Changed in Medal: changed here. Then renamed in Digitify: Medal no longer changes it.
        titles.insert(path_key(&named), "Goober Game 2".into());
        assert_eq!(put_medal_titles(&mut conn, &titles).unwrap(), 1);
        assert_eq!(title(&conn, named_item), "Goober Game 2");
        conn.execute("UPDATE items SET title = 'Mine now' WHERE id = ?1", [named_item]).unwrap();
        titles.insert(path_key(&named), "Goober Game 3".into());
        assert_eq!(put_medal_titles(&mut conn, &titles).unwrap(), 0);
        assert_eq!(title(&conn, named_item), "Mine now");
        assert_eq!(put_medal_titles(&mut conn, &titles).unwrap(), 0, "nothing left to do");
        // Unlinked and linked again (D-314): back as Digitify names it at first, with Medal's title
        // from before still noted; Medal's title is put on it again.
        conn.execute("UPDATE items SET title = 'Fortnite · 2026-12-03 23:20 (edit)' WHERE id = ?1", [edit_item]).unwrap();
        assert_eq!(put_medal_titles(&mut conn, &titles).unwrap(), 1);
        assert_eq!(title(&conn, edit_item), "Ghosty Busty");
    }

    #[test]
    fn a_source_switched_off_starts_afresh() {
        let mut conn = crate::db::memory();
        conn.execute("INSERT INTO arcade_games (path, platform, title, sort_title) VALUES ('/f.exe', 'pc', 'Fortnite', 'fortnite')", []).unwrap();
        conn.execute("INSERT INTO game_media_sources (key, enabled) VALUES ('medal', 1), ('steam', 1)", []).unwrap();
        for (path, source, name) in [("/m/a.mp4", "medal", "backrooms"), ("/m/b.mp4", "medal", "Fortnite"), ("/s/c.png", "steam", "Among Us")] {
            conn.execute("INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = 'videos'), 'c', 'c')", []).unwrap();
            conn.execute("INSERT INTO game_media (path, game_id, item_id, source, kind, name) VALUES (?1, 1, ?2, ?3, 'video', ?4)", params![path, conn.last_insert_rowid(), source, name]).unwrap();
        }
        conn.execute("INSERT INTO game_media_links (name, game_id) VALUES ('backrooms', 1)", []).unwrap();
        unlink_name(&conn, "fortnite").unwrap();
        unlink_name(&conn, "amongus").unwrap();
        let count = |conn: &Connection, table: &str| -> i64 { conn.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0)).unwrap() };
        assert_eq!(start_afresh(&mut conn).unwrap(), 0, "both on: nothing forgotten");
        // Medal off: its names unlinked and linked by hand are forgotten; Steam's unlinked one stays.
        conn.execute("UPDATE game_media_sources SET enabled = 0 WHERE key = 'medal'", []).unwrap();
        put_away(&mut conn).unwrap();
        assert_eq!(start_afresh(&mut conn).unwrap(), 2);
        assert_eq!((count(&conn, "game_media_links"), count(&conn, "game_media_blocked")), (0, 1));
        let blocked: String = conn.query_row("SELECT name FROM game_media_blocked", [], |r| r.get(0)).unwrap();
        assert_eq!(blocked, "amongus");
        // Linked shows no name with none of its files in.
        assert!(linked(&conn, &sources_gone(&conn).unwrap()).unwrap().iter().all(|l| l.count > 0));
    }

    #[test]
    fn screenshots_from_before_game_media_are_linked_one_by_one() {
        let mut conn = crate::db::memory();
        conn.execute("INSERT INTO arcade_games (path, platform, title, sort_title) VALUES ('/f.exe', 'pc', 'Fortnite', 'fortnite')", []).unwrap();
        conn.execute("INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = 'pictures'), 'c', 'c')", []).unwrap();
        conn.execute("INSERT INTO game_media (path, game_id, item_id, source, kind) VALUES ('/Captures/Fortnite 9_25_2026.png', 1, 1, 'screenshots', 'picture')", []).unwrap();
        assert!(unlink_items(&mut conn, &[1]).is_ok(), "never refused: not Medal's, Steam's nor a folder's");
        conn.execute("UPDATE game_media SET game_id = 1, pinned = 0", []).unwrap();
        conn.execute_batch(include_str!("../../migrations/0049_game_media_legacy.sql")).unwrap();
        let row: (String, bool) = conn.query_row("SELECT source, pinned FROM game_media", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
        assert_eq!(row, ("added".into(), true));
        assert!(of_game(&conn, 1).unwrap().screenshots[0].single, "Move and Unlink of its own");
        assert!(locations(&conn, 1).unwrap().is_empty(), "no folder of its own");
    }

    #[test]
    fn media_find_their_games() {
        let dir = std::env::temp_dir().join(format!("digitify-game-media-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        for folder in ["medal/Clips/Bread  Fred", "medal/Clips/Fortnite", "medal/Edits", "medal/Thumbnails", "medal/Screenshots/Roblox"] {
            std::fs::create_dir_all(dir.join(folder)).unwrap();
        }
        for name in [
            "medal/Clips/Fortnite/MedalTVFortnite20260830002016447.mp4",
            "medal/Clips/Bread  Fred/MedalTVBreadFred20261205170330718.mp4",
            "medal/Edits/MedalTVFortnite20260830002016447-trim-1788117228168.mp4",
            "medal/Thumbnails/MedalTVFortnite20260830002016447.jpg",
            "medal/Screenshots/Roblox/MedalTVRoblox20261205170330718.png",
        ] {
            std::fs::write(dir.join(name), b"x").unwrap();
        }
        let games = vec![
            Game { id: 1, title: "Mario Sunshine".into(), game_id: Some("GMSE01".into()), path: "/g/sunshine.iso".into(), ..Game::default() },
            Game { id: 2, title: "Super Mario 64".into(), path: "/n64/Super Mario 64 (USA).z64".into(), ..Game::default() },
            Game { id: 3, title: "Fortnite".into(), path: "store://epic/fn".into(), store: Some("epic".into()), store_key: Some("fn".into()), ..Game::default() },
            Game { id: 4, title: "Bread and Fred".into(), path: "store://steam/1".into(), store: Some("steam".into()), store_key: Some("1".into()), ..Game::default() },
            Game { id: 5, title: "Roblox".into(), path: "C:/Roblox/Roblox.exe".into(), ..Game::default() },
        ];
        let none = HashMap::new();
        let matched = |found: Vec<Found>, links: &HashMap<String, i64>| {
            let mut out: Vec<(String, Option<i64>)> = found.iter().map(|f| (f.path.file_name().unwrap().to_string_lossy().into_owned(), game_for(&f.names, &games, links).map(|g| g.id))).collect();
            out.sort();
            out
        };
        assert_eq!(
            matched(medal_media(&dir.join("medal")), &none),
            vec![
                ("MedalTVBreadFred20261205170330718.mp4".into(), Some(4)),
                ("MedalTVFortnite20260830002016447-trim-1788117228168.mp4".into(), Some(3)),
                ("MedalTVFortnite20260830002016447.mp4".into(), Some(3)),
                ("MedalTVRoblox20261205170330718.png".into(), Some(5)),
            ]
        );
        // A name linked in Configuration finds its game.
        let links = HashMap::from([(norm("Unknown Game"), 2)]);
        assert_eq!(game_for(&["Unknown Game".into()], &games, &none).map(|g| g.id), None);
        assert_eq!(game_for(&["Unknown Game".into()], &games, &links).map(|g| g.id), Some(2));

        let steam = dir.join("steam");
        let app = steam.join("userdata/123/760/remote/1/screenshots");
        std::fs::create_dir_all(app.join("thumbnails")).unwrap();
        std::fs::write(app.join("20240105142210_1.jpg"), b"x").unwrap();
        std::fs::write(app.join("thumbnails/20240105142210_1.jpg"), b"x").unwrap();
        // Another app's screenshot, of a game not in Arcade: counted in Files detected only.
        let other = steam.join("userdata/123/760/remote/999/screenshots");
        std::fs::create_dir_all(&other).unwrap();
        std::fs::write(other.join("20240105142211_1.png"), b"x").unwrap();
        let (shots, others) = steam_media(&[steam_userdata(&steam)], &games);
        assert_eq!(shots.len(), 1);
        assert_eq!(shots[0].game, Some(4));
        assert_eq!(others, 1);
        assert_eq!(steam_userdata(&steam.join("userdata")), steam.join("userdata"), "Steam's folder or its userdata, either");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
