//! Lyrics (D-267): a song's words in Now playing, from a `.lrc` given to it in Digitify (D-292),
//! a `.lrc` file beside it (same name) or its own tags. Timed lyrics (LRC's `[mm:ss.xx]`) follow
//! the song line by line; plain ones show as text. The song's files and a `.lrc` are only read
//! (D-009). Lyrics are looked up online only when asked, on LRCLIB (D-316), with nothing sent
//! but the song's title, artist, album and length; what's picked is kept in the library alone.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use lofty::prelude::*;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use serde_json::Value;
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::library::with_library;
use crate::{AppState, Library};

/// One timed line.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Line {
    /// Seconds into the song.
    pub time: f64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Lyrics {
    /// Timed lines, when the lyrics have times.
    pub synced: Option<Vec<Line>>,
    /// The words as they are, without times.
    pub plain: String,
    /// Where they came from: `added` (a .lrc given to it in Digitify, D-292), `file` (a .lrc
    /// beside the song) or `tags`.
    pub source: &'static str,
}

/// `[mm:ss]`, `[mm:ss.xx]` or `[mm:ss:xx]` as seconds.
fn stamp(text: &str) -> Option<f64> {
    let (minutes, rest) = text.split_once(':')?;
    let minutes: f64 = minutes.trim().parse().ok()?;
    let rest = rest.replacen(':', ".", 1);
    let seconds: f64 = rest.trim().parse().ok()?;
    (minutes >= 0.0 && (0.0..60.0).contains(&seconds)).then_some(minutes * 60.0 + seconds)
}

/// Lyrics from text: timed when its lines carry LRC times (several on a line repeat it), with an
/// `[offset:±ms]` applied; LRC's own tags (`[ar:…]`, `[ti:…]`) left out of the words.
pub fn parse(text: &str) -> Option<Lyrics> {
    let text = text.trim_start_matches('\u{feff}');
    let mut offset = 0.0;
    let mut timed: Vec<Line> = Vec::new();
    let mut plain: Vec<String> = Vec::new();
    for raw in text.lines() {
        let mut rest = raw.trim();
        let mut times = Vec::new();
        let mut tag = false;
        while let Some(inner) = rest.strip_prefix('[').and_then(|r| r.split_once(']')) {
            let (inside, after) = inner;
            if let Some(time) = stamp(inside) {
                times.push(time);
            } else if let Some((key, value)) = inside.split_once(':') {
                if key.trim().eq_ignore_ascii_case("offset") {
                    offset = value.trim().parse::<f64>().unwrap_or(0.0) / 1000.0;
                }
                tag = true;
            } else {
                break;
            }
            rest = after.trim_start();
        }
        // Word-by-word times (`<mm:ss.xx>`, "enhanced" LRC) are dropped; the line stays.
        let words: String = {
            let mut out = String::new();
            let mut inside = false;
            for c in rest.chars() {
                match c {
                    '<' if !inside => inside = true,
                    '>' if inside => inside = false,
                    _ if !inside => out.push(c),
                    _ => {}
                }
            }
            out.trim().to_string()
        };
        if times.is_empty() {
            if !tag {
                plain.push(words);
            }
            continue;
        }
        for time in &times {
            timed.push(Line { time: *time, text: words.clone() });
        }
        plain.push(words);
    }
    let plain = plain.join("\n").trim().to_string();
    if !timed.is_empty() {
        // The offset moves the words earlier when positive, as LRC defines it.
        for line in &mut timed {
            line.time = (line.time - offset).max(0.0);
        }
        timed.sort_by(|a, b| a.time.total_cmp(&b.time));
        return Some(Lyrics { synced: Some(timed), plain, source: "tags" });
    }
    (!plain.is_empty()).then(|| Lyrics { synced: None, plain, source: "tags" })
}

/// A `.lrc` beside the song with its name (any case).
pub fn beside(song: &Path) -> Option<PathBuf> {
    let stem = song.file_stem()?.to_string_lossy().to_lowercase();
    std::fs::read_dir(song.parent()?)
        .ok()?
        .flatten()
        .map(|entry| entry.path())
        .find(|path| path.extension().is_some_and(|e| e.eq_ignore_ascii_case("lrc")) && path.file_stem().is_some_and(|s| s.to_string_lossy().to_lowercase() == stem))
}

/// The lyrics of the song at `path`: its `.lrc`, else its tags.
pub fn of_file(path: &Path) -> Option<Lyrics> {
    if let Some(lrc) = beside(path) {
        if let Ok(bytes) = std::fs::read(&lrc) {
            if let Some(mut found) = parse(&String::from_utf8_lossy(&bytes)) {
                found.source = "file";
                return Some(found);
            }
        }
    }
    let tagged = lofty::read_from_path(path).ok()?;
    let tag = tagged.primary_tag().or_else(|| tagged.first_tag())?;
    [ItemKey::Lyrics, ItemKey::UnsyncLyrics].into_iter().find_map(|key| tag.get_string(key).and_then(parse))
}

/// The text of a `.lrc` file: UTF-8 (with or without its mark) or UTF-16 with its mark.
fn text_of(bytes: &[u8]) -> String {
    let utf16 = |bytes: &[u8], little: bool| {
        let units: Vec<u16> = bytes.chunks_exact(2).map(|p| if little { u16::from_le_bytes([p[0], p[1]]) } else { u16::from_be_bytes([p[0], p[1]]) }).collect();
        String::from_utf16_lossy(&units)
    };
    match bytes {
        [0xff, 0xfe, rest @ ..] => utf16(rest, true),
        [0xfe, 0xff, rest @ ..] => utf16(rest, false),
        _ => String::from_utf8_lossy(bytes).into_owned(),
    }
}

/// The lyrics given to a track in Digitify (D-292): the .lrc's name and its words.
fn added(conn: &Connection, part: i64) -> AppResult<Option<(String, String)>> {
    Ok(conn.query_row("SELECT name, text FROM track_lyrics WHERE part_id = ?1", [part], |row| Ok((row.get(0)?, row.get(1)?))).optional()?)
}

/// A track's song file on this computer, when it's there.
fn song_of(library: &Library, part: i64) -> AppResult<Option<PathBuf>> {
    let file: Option<(String, String)> = library.db.with(|conn| {
        Ok(conn
            .query_row(
                "SELECT f.path, f.storage FROM files f JOIN versions v ON v.id = f.version_id \
                 WHERE f.part_id = ?1 AND v.kind = 'digital' ORDER BY v.is_primary DESC, v.id LIMIT 1",
                [part],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()?)
    })?;
    Ok(file.map(|(path, storage)| library.folder.resolve(&path, &storage)).filter(|p| p.is_file()))
}

/// A track's lyrics: those given to it in Digitify, else its song's.
fn of_track(library: &Library, part: i64) -> AppResult<Option<Lyrics>> {
    if let Some((_, text)) = library.db.with(|conn| added(conn, part))? {
        if let Some(mut found) = parse(&text) {
            found.source = "added";
            return Ok(Some(found));
        }
    }
    Ok(song_of(library, part)?.and_then(|song| of_file(&song)))
}

/// A track's lyrics (a part's id, as the queue has it); none when it has none.
#[tauri::command]
pub async fn track_lyrics(state: State<'_, AppState>, id: i64) -> AppResult<Option<Lyrics>> {
    with_library(&state, move |library| of_track(&library, id)).await
}

/// Where a track's lyrics come from, for Edit details (D-292).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsInfo {
    pub part: i64,
    /// `added`, `lrclib` (found on LRCLIB, D-316), `file`, `tags`, or none.
    pub source: Option<&'static str>,
    /// The .lrc's name: the one given to it, or the one beside the song.
    pub name: Option<String>,
    /// Timed, line by line.
    pub synced: bool,
    /// How many lines of words.
    pub lines: usize,
}

#[tauri::command]
pub async fn lyrics_info(state: State<'_, AppState>, parts: Vec<i64>) -> AppResult<Vec<LyricsInfo>> {
    with_library(&state, move |library| {
        parts
            .into_iter()
            .map(|part| {
                let given = library.db.with(|conn| added(conn, part))?;
                let song = if given.is_none() { song_of(&library, part)? } else { None };
                let name = given.as_ref().map(|(name, _)| name.clone()).or_else(|| song.as_deref().and_then(beside).and_then(|lrc| lrc.file_name().map(|n| n.to_string_lossy().into_owned())));
                let found = match &given {
                    Some((_, text)) => parse(text).map(|mut l| {
                        l.source = "added";
                        l
                    }),
                    None => song.as_deref().and_then(of_file),
                };
                Ok(LyricsInfo {
                    part,
                    source: found.as_ref().map(|l| if l.source == "added" && from_lrclib(&library, part) { "lrclib" } else { l.source }),
                    name: if found.as_ref().is_some_and(|l| l.source != "tags") { name } else { None },
                    synced: found.as_ref().is_some_and(|l| l.synced.is_some()),
                    lines: found.as_ref().map_or(0, |l| l.plain.lines().filter(|line| !line.trim().is_empty()).count()),
                })
            })
            .collect()
    })
    .await
}

/// A .lrc picked for a track, read and looked over before it's given to it (D-292).
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LrcCheck {
    pub name: String,
    pub synced: bool,
    pub lines: usize,
    /// Why it may be another song's: the song it names, or words running past the song's end.
    pub doubt: Option<String>,
}

/// LRC's own tags: `[ti:…]`, `[ar:…]`.
fn lrc_tag(text: &str, key: &str) -> Option<String> {
    text.lines().find_map(|line| {
        let inner = line.trim().strip_prefix('[')?.strip_suffix(']')?;
        let (k, value) = inner.split_once(':')?;
        (k.trim().eq_ignore_ascii_case(key) && !value.trim().is_empty()).then(|| value.trim().to_string())
    })
}

fn letters(text: &str) -> String {
    text.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect()
}

fn clock(seconds: f64) -> String {
    let s = seconds.max(0.0).round() as i64;
    format!("{}:{:02}", s / 60, s % 60)
}

/// Reads a .lrc picked for a song: its name, its words, and whether it may be another song's.
fn read_lrc(path: &Path, title: &str, seconds: Option<f64>) -> AppResult<(LrcCheck, String)> {
    if !path.extension().is_some_and(|e| e.eq_ignore_ascii_case("lrc")) {
        return Err(AppError::msg("Pick a .lrc file."));
    }
    let size = std::fs::metadata(path).map_err(|_| AppError::msg("That file isn't there."))?.len();
    if size > 1024 * 1024 {
        return Err(AppError::msg("That file is too big to be lyrics."));
    }
    let text = text_of(&std::fs::read(path)?);
    let found = parse(&text).ok_or_else(|| AppError::msg("That file has no lyrics in it."))?;
    let named = lrc_tag(&text, "ti");
    let doubt = match (&named, seconds, found.synced.as_ref().and_then(|lines| lines.last())) {
        (Some(named), _, _) if !letters(named).is_empty() && !letters(title).is_empty() && !letters(named).contains(&letters(title)) && !letters(title).contains(&letters(named)) => {
            let by = lrc_tag(&text, "ar").map(|artist| format!(" by {artist}")).unwrap_or_default();
            Some(format!("It's written for “{named}”{by}, not “{title}”."))
        }
        (_, Some(seconds), Some(last)) if last.time > seconds + 15.0 => Some(format!("Its words go on to {}, after the song ends at {}.", clock(last.time), clock(seconds))),
        _ => None,
    };
    let lines = found.plain.lines().filter(|line| !line.trim().is_empty()).count();
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    Ok((LrcCheck { name, synced: found.synced.is_some(), lines, doubt }, text))
}

/// The song a lyrics file is for: a track's title and length. Lyrics go with songs only.
fn track_of(conn: &Connection, part: i64) -> AppResult<(String, Option<f64>)> {
    conn.query_row("SELECT coalesce(title, ''), duration_ms FROM parts WHERE id = ?1 AND kind = 'track'", [part], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, Option<i64>>(1)?.map(|ms| ms as f64 / 1000.0)))
    })
    .optional()?
    .ok_or_else(|| AppError::msg("Lyrics go with a song."))
}

/// A .lrc picked for a track, looked over (D-292): what it holds, and why it may be another song's.
#[tauri::command]
pub async fn lyrics_check(state: State<'_, AppState>, part: i64, path: String) -> AppResult<LrcCheck> {
    with_library(&state, move |library| {
        let (title, seconds) = library.db.with(|conn| track_of(conn, part))?;
        Ok(read_lrc(Path::new(&path), &title, seconds)?.0)
    })
    .await
}

/// A .lrc given to a track (D-292), in place of any it had: its words kept in the library, the
/// file itself only read.
#[tauri::command]
pub async fn lyrics_add(state: State<'_, AppState>, part: i64, path: String) -> AppResult<()> {
    with_library(&state, move |library| {
        library.db.with(|conn| {
            let (title, seconds) = track_of(conn, part)?;
            let (check, text) = read_lrc(Path::new(&path), &title, seconds)?;
            give(conn, part, &check.name, &text)
        })
    })
    .await
}

fn give(conn: &Connection, part: i64, name: &str, text: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO track_lyrics (part_id, name, text) VALUES (?1, ?2, ?3) \
         ON CONFLICT(part_id) DO UPDATE SET name = excluded.name, text = excluded.text, added_at = excluded.added_at, lrclib_id = NULL",
        params![part, name, text],
    )?;
    Ok(())
}

/// Whether the lyrics given to a track were found on LRCLIB (D-316).
fn from_lrclib(library: &Library, part: i64) -> bool {
    library
        .db
        .with(|conn| Ok(conn.query_row("SELECT lrclib_id IS NOT NULL FROM track_lyrics WHERE part_id = ?1", [part], |row| row.get::<_, bool>(0)).optional()?))
        .ok()
        .flatten()
        .unwrap_or(false)
}

/// The lyrics given to a track taken off (D-292): its song's own, if any, show again.
#[tauri::command]
pub async fn lyrics_remove(state: State<'_, AppState>, part: i64) -> AppResult<()> {
    with_library(&state, move |library| {
        library.db.with(|conn| {
            conn.execute("DELETE FROM track_lyrics WHERE part_id = ?1", [part])?;
            Ok(())
        })
    })
    .await
}

// ---------------------------------------------------------------------------------------------
// LRCLIB (D-316)

const LRCLIB: &str = "https://lrclib.net/api";
/// As LRCLIB asks: the app's name, its version and its page.
const AGENT: &str = concat!("Digitify ", env!("CARGO_PKG_VERSION"), " (https://github.com/Ryken64/Digitify)");
/// LRCLIB matches a length within two seconds.
const CLOSE: f64 = 2.0;

/// What's sent to LRCLIB about a song: its title, artist, album and length, nothing else.
#[derive(Debug, Clone, PartialEq)]
struct Song {
    title: String,
    artist: Option<String>,
    album: Option<String>,
    seconds: Option<f64>,
}

fn song_info(conn: &Connection, part: i64) -> AppResult<Song> {
    conn.query_row(
        "SELECT coalesce(nullif(p.title, ''), i.title), \
                coalesce(json_extract(p.metadata, '$.artist'), (SELECT group_concat(pe.name, ', ') FROM item_people ip JOIN people pe ON pe.id = ip.person_id \
                                                                WHERE ip.item_id = i.id AND ip.role = 'artist')), \
                json_extract(i.metadata, '$.album'), p.duration_ms \
         FROM parts p JOIN items i ON i.id = p.item_id WHERE p.id = ?1 AND p.kind = 'track'",
        [part],
        |row| {
            Ok(Song {
                title: row.get::<_, Option<String>>(0)?.unwrap_or_default(),
                artist: row.get::<_, Option<String>>(1)?.filter(|a| !a.trim().is_empty()),
                album: row.get::<_, Option<String>>(2)?.filter(|a| !a.trim().is_empty()),
                seconds: row.get::<_, Option<i64>>(3)?.map(|ms| ms as f64 / 1000.0),
            })
        },
    )
    .optional()?
    .ok_or_else(|| AppError::msg("Lyrics go with a song."))
}

/// A record found on LRCLIB, as Edit details lists it.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OnlineLyrics {
    pub id: i64,
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub seconds: Option<f64>,
    /// Timed, line by line.
    pub synced: bool,
    /// No words: an instrumental.
    pub instrumental: bool,
    /// The first lines of its words.
    pub preview: Vec<String>,
    /// The song's own title, artist and length (within two seconds) on LRCLIB.
    pub exact: bool,
    /// Why it may be another song's: another title, or another length.
    pub doubt: Option<String>,
}

/// A record from LRCLIB's answer, looked over against the song; its words alongside.
fn online_of(record: &Value, song: &Song) -> Option<(OnlineLyrics, Option<String>)> {
    let text = |key: &str| record.get(key).and_then(Value::as_str).map(str::trim).filter(|t| !t.is_empty()).map(str::to_string);
    let id = record.get("id")?.as_i64()?;
    let title = text("trackName").or_else(|| text("name"))?;
    let artist = text("artistName").unwrap_or_default();
    let seconds = record.get("duration").and_then(Value::as_f64).filter(|s| *s > 0.0);
    let synced = text("syncedLyrics");
    let words = synced.clone().or_else(|| text("plainLyrics"));
    let instrumental = record.get("instrumental").and_then(Value::as_bool).unwrap_or(false) || words.is_none();
    let preview = words.as_deref().and_then(parse).map(|l| l.plain.lines().map(str::trim).filter(|l| !l.is_empty()).take(3).map(str::to_string).collect()).unwrap_or_default();
    let same_title = alike(&title, &song.title);
    let same_artist = song.artist.as_deref().map_or(true, |a| alike(a, &artist));
    let off = match (seconds, song.seconds) {
        (Some(theirs), Some(ours)) => (theirs - ours).abs() > CLOSE,
        _ => false,
    };
    let doubt = if !same_title {
        Some(format!("It's “{title}”, not “{}”.", song.title))
    } else if off {
        Some(format!("It's {} long; the song is {}.", clock(seconds.unwrap_or(0.0)), clock(song.seconds.unwrap_or(0.0))))
    } else {
        None
    };
    let exact = same_title && same_artist && !off && seconds.is_some();
    Some((OnlineLyrics { id, title, artist, album: text("albumName"), seconds, synced: synced.is_some(), instrumental, preview, exact, doubt }, words))
}

/// The same name, or one within the other ("Breeze", "Breeze (Live)").
fn alike(a: &str, b: &str) -> bool {
    let (a, b) = (letters(a), letters(b));
    a == b || (!a.is_empty() && !b.is_empty() && (a.contains(&b) || b.contains(&a)))
}

/// The closest first: the song itself, then those of its title, timed ones, those nearest its length.
fn ranked(mut found: Vec<OnlineLyrics>, song: &Song) -> Vec<OnlineLyrics> {
    let distance = |l: &OnlineLyrics| match (l.seconds, song.seconds) {
        (Some(a), Some(b)) => (a - b).abs(),
        _ => f64::MAX,
    };
    found.sort_by(|a, b| {
        (b.exact, alike(&b.title, &song.title), b.doubt.is_none(), !b.instrumental, b.synced)
            .cmp(&(a.exact, alike(&a.title, &song.title), a.doubt.is_none(), !a.instrumental, a.synced))
            .then(distance(a).total_cmp(&distance(b)))
    });
    let mut seen = HashSet::new();
    found.retain(|l| seen.insert(l.id));
    found
}

fn lrclib(path: &str, query: &[(&str, &str)]) -> AppResult<Option<Value>> {
    let mut request = crate::online::http::get(&format!("{LRCLIB}/{path}"))?.set("User-Agent", AGENT);
    for (key, value) in query {
        request = request.query(key, value);
    }
    crate::online::http::json_found("LRCLIB", request)
}

/// The song's own record on LRCLIB: its title, artist, album and length (within two seconds).
fn exact(song: &Song) -> AppResult<Option<(OnlineLyrics, Option<String>)>> {
    let (Some(artist), Some(seconds)) = (song.artist.as_deref(), song.seconds) else { return Ok(None) };
    if song.title.trim().is_empty() || !(1.0..=3600.0).contains(&seconds) {
        return Ok(None);
    }
    let length = format!("{}", seconds.round() as i64);
    let mut query = vec![("track_name", song.title.as_str()), ("artist_name", artist), ("duration", length.as_str())];
    if let Some(album) = song.album.as_deref() {
        query.push(("album_name", album));
    }
    Ok(lrclib("get", &query)?.and_then(|record| online_of(&record, song)))
}

/// Lyrics on LRCLIB for a song (D-316): its own record when there's one, and those found by its
/// title and artist, or by what was typed. Nothing is kept until one is picked.
#[tauri::command]
pub async fn lyrics_online_find(state: State<'_, AppState>, part: i64, query: Option<String>) -> AppResult<Vec<OnlineLyrics>> {
    let song = with_library(&state, move |library| library.db.with(|conn| song_info(conn, part))).await?;
    tauri::async_runtime::spawn_blocking(move || {
        let typed = query.map(|q| q.trim().to_string()).filter(|q| !q.is_empty());
        let mut found: Vec<OnlineLyrics> = Vec::new();
        let search = |pairs: &[(&str, &str)]| -> AppResult<Vec<OnlineLyrics>> {
            let answer = lrclib("search", pairs)?.unwrap_or(Value::Null);
            Ok(answer.as_array().map(|list| list.iter().filter_map(|r| online_of(r, &song)).map(|(l, _)| l).collect()).unwrap_or_default())
        };
        match &typed {
            Some(q) => found.extend(search(&[("q", q.as_str())])?),
            None => {
                if song.title.trim().is_empty() {
                    return Err(AppError::msg("This song has no title to look for. Type what to look for."));
                }
                if let Some((own, _)) = exact(&song)? {
                    found.push(own);
                }
                let mut pairs = vec![("track_name", song.title.as_str())];
                if let Some(artist) = song.artist.as_deref() {
                    pairs.push(("artist_name", artist));
                }
                found.extend(search(&pairs)?);
                // Under another artist's name, or none: by the title alone.
                if found.is_empty() {
                    found.extend(search(&[("q", song.title.as_str())])?);
                }
            }
        }
        Ok(ranked(found, &song))
    })
    .await
    .map_err(|e| AppError::msg(e.to_string()))?
}

/// The words of an LRCLIB record, as a .lrc's: timed when it has times.
fn words_of(id: i64, song: &Song) -> AppResult<(OnlineLyrics, String)> {
    let record = lrclib(&format!("get/{id}"), &[])?.ok_or_else(|| AppError::msg("Those lyrics aren't on LRCLIB anymore."))?;
    let (found, words) = online_of(&record, song).ok_or_else(|| AppError::msg("LRCLIB sent an answer Digitify couldn't read."))?;
    let words = words.filter(|w| w.len() <= 1024 * 1024 && parse(w).is_some()).ok_or_else(|| AppError::msg("Those are an instrumental's: there are no words to show."))?;
    Ok((found, words))
}

fn give_online(conn: &Connection, part: i64, found: &OnlineLyrics, words: &str) -> AppResult<()> {
    let name = if found.artist.is_empty() { found.title.clone() } else { format!("{} – {}", found.artist, found.title) };
    give(conn, part, &name, words)?;
    conn.execute("UPDATE track_lyrics SET lrclib_id = ?2 WHERE part_id = ?1", params![part, found.id])?;
    Ok(())
}

/// Lyrics picked on LRCLIB given to a song (D-316), in place of any it had: kept in the library
/// alone, as a .lrc added in Digitify; the song's files aren't touched.
#[tauri::command]
pub async fn lyrics_online_use(state: State<'_, AppState>, part: i64, id: i64) -> AppResult<()> {
    let library = state.library()?;
    let song = with_library(&state, move |library| library.db.with(|conn| song_info(conn, part))).await?;
    let (found, words) = tauri::async_runtime::spawn_blocking(move || words_of(id, &song)).await.map_err(|e| AppError::msg(e.to_string()))??;
    with_library(&state, move |_| library.db.with(|conn| give_online(conn, part, &found, &words))).await
}

/// What Find for all did.
#[derive(Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct OnlineAll {
    /// Songs with no lyrics, looked for.
    pub looked: usize,
    /// Of those, found and given theirs.
    pub found: usize,
}

/// Lyrics for the songs with none (D-316): each one's own record on LRCLIB only (its title,
/// artist and length), one song at a time, a little apart, as LRCLIB asks.
#[tauri::command]
pub async fn lyrics_online_all(state: State<'_, AppState>, parts: Vec<i64>) -> AppResult<OnlineAll> {
    let library = state.library()?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut done = OnlineAll::default();
        for part in parts {
            if of_track(&library, part)?.is_some() {
                continue;
            }
            let song = library.db.with(|conn| song_info(conn, part))?;
            if done.looked > 0 {
                std::thread::sleep(std::time::Duration::from_millis(300));
            }
            done.looked += 1;
            let Some((found, Some(words))) = exact(&song)? else { continue };
            if found.exact && !found.instrumental && parse(&words).is_some() {
                library.db.with(|conn| give_online(conn, part, &found, &words))?;
                done.found += 1;
            }
        }
        Ok(done)
    })
    .await
    .map_err(|e| AppError::msg(e.to_string()))?
}

/// A song copied into the library brings the .lrc beside it along (D-292), as lyrics given to it:
/// the copy has none beside it.
pub fn bring_along(conn: &Connection, part: i64, song: &Path) -> AppResult<()> {
    let Some(lrc) = beside(song) else { return Ok(()) };
    let text = text_of(&std::fs::read(&lrc)?);
    if parse(&text).is_some() {
        let name = lrc.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        conn.execute("INSERT OR IGNORE INTO track_lyrics (part_id, name, text) VALUES (?1, ?2, ?3)", params![part, name, text])?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn timed_lyrics_are_read_in_order() {
        let found = parse("\u{feff}[ti:Song]\n[ar:Someone]\n[offset:500]\n[00:12.50]Second line\n[00:01.00][00:20]First and <00:01.50>again\n\n[01:02:30]Last").unwrap();
        let lines = found.synced.unwrap();
        let times: Vec<f64> = lines.iter().map(|l| (l.time * 100.0).round() / 100.0).collect();
        assert_eq!(times, vec![0.5, 12.0, 19.5, 61.8]);
        assert_eq!(lines[0].text, "First and again");
        assert_eq!(lines[1].text, "Second line");
        assert!(!found.plain.contains("ti:") && found.plain.contains("Second line"));
    }

    #[test]
    fn plain_lyrics_stay_text() {
        let found = parse("Just words\nwith no times\n").unwrap();
        assert_eq!(found.synced, None);
        assert_eq!(found.plain, "Just words\nwith no times");
        assert_eq!(parse("  \n"), None);
    }

    #[test]
    fn a_lrc_picked_is_read_and_looked_over() {
        let dir = std::env::temp_dir().join(format!("digitify-lrc-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let lrc = dir.join("Breeze.lrc");
        std::fs::write(&lrc, "[ti:Breeze]\n[ar:Someone]\n[00:02.00]Hello\n[00:05.00]Again\n").unwrap();
        let (check, _) = read_lrc(&lrc, "Breeze (Remastered)", Some(180.0)).unwrap();
        assert_eq!(check, LrcCheck { name: "Breeze.lrc".into(), synced: true, lines: 2, doubt: None });
        let (other, _) = read_lrc(&lrc, "Thunder", Some(180.0)).unwrap();
        assert_eq!(other.doubt.as_deref(), Some("It's written for “Breeze” by Someone, not “Thunder”."));
        let long = dir.join("Long.lrc");
        std::fs::write(&long, "[00:02.00]Hello\n[04:10.00]Still singing\n").unwrap();
        assert_eq!(read_lrc(&long, "Short", Some(120.0)).unwrap().0.doubt.as_deref(), Some("Its words go on to 4:10, after the song ends at 2:00."));
        let utf16 = dir.join("Wide.lrc");
        let mut bytes = vec![0xff, 0xfe];
        bytes.extend("[00:01.00]Ñandú".encode_utf16().flat_map(|u| u.to_le_bytes()));
        std::fs::write(&utf16, bytes).unwrap();
        assert_eq!(read_lrc(&utf16, "Wide", None).unwrap().0.lines, 1);
        let empty = dir.join("Empty.lrc");
        std::fs::write(&empty, "[ti:Nothing]\n").unwrap();
        assert!(read_lrc(&empty, "Nothing", None).is_err(), "no words, no lyrics");
        assert!(read_lrc(&dir.join("song.txt"), "x", None).is_err(), "only a .lrc");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn lyrics_given_to_a_track_come_first() {
        let conn = crate::db::memory();
        conn.execute("INSERT INTO items (category_id, title, sort_title) VALUES ((SELECT id FROM categories WHERE key = 'music'), 'Album', 'album')", []).unwrap();
        conn.execute("INSERT INTO parts (item_id, kind, number, title, duration_ms, position) VALUES (1, 'track', 1, 'Breeze', 180000, 0)", []).unwrap();
        conn.execute("INSERT INTO parts (item_id, kind, number, title, position) VALUES (1, 'chapter', 1, 'Not a song', 1)", []).unwrap();
        assert_eq!(track_of(&conn, 1).unwrap(), ("Breeze".to_string(), Some(180.0)));
        assert!(track_of(&conn, 2).is_err(), "lyrics go with songs only");
        give(&conn, 1, "Breeze.lrc", "[00:01.00]First").unwrap();
        give(&conn, 1, "Breeze (live).lrc", "[00:01.00]Second").unwrap();
        assert_eq!(added(&conn, 1).unwrap(), Some(("Breeze (live).lrc".to_string(), "[00:01.00]Second".to_string())), "replaced, not added twice");
        conn.execute("DELETE FROM items WHERE id = 1", []).unwrap();
        assert_eq!(added(&conn, 1).unwrap(), None, "gone with its song");
    }

    #[test]
    fn lrclib_records_are_looked_over_and_ranked() {
        let song = Song { title: "Breeze".into(), artist: Some("Someone".into()), album: None, seconds: Some(180.4) };
        let record = |id: i64, title: &str, artist: &str, seconds: f64, synced: Option<&str>, plain: Option<&str>| {
            serde_json::json!({ "id": id, "trackName": title, "artistName": artist, "albumName": "Air", "duration": seconds, "instrumental": synced.is_none() && plain.is_none(), "syncedLyrics": synced, "plainLyrics": plain })
        };
        let (own, words) = online_of(&record(1, "Breeze", "Someone", 181.0, Some("[00:01.00]Hello\n[00:03.00]Again"), Some("Hello\nAgain")), &song).unwrap();
        assert!(own.exact && own.synced && own.doubt.is_none());
        assert_eq!(own.preview, ["Hello", "Again"]);
        assert!(words.unwrap().starts_with("[00:01.00]"), "the timed words are the ones kept");
        let (long, _) = online_of(&record(2, "Breeze (Live)", "Someone", 240.0, None, Some("Live words")), &song).unwrap();
        assert_eq!(long.doubt.as_deref(), Some("It's 4:00 long; the song is 3:00."));
        assert!(!long.exact && !long.synced);
        let (other, _) = online_of(&record(3, "Thunder", "Someone", 180.0, Some("[00:01.00]Boom"), None), &song).unwrap();
        assert_eq!(other.doubt.as_deref(), Some("It's “Thunder”, not “Breeze”."));
        let (quiet, words) = online_of(&record(4, "Breeze", "Someone", 180.0, None, None), &song).unwrap();
        assert!(quiet.instrumental && words.is_none() && quiet.preview.is_empty());
        let order: Vec<i64> = ranked(vec![other.clone(), quiet.clone(), long.clone(), own.clone(), own.clone()], &song).iter().map(|l| l.id).collect();
        assert_eq!(order, [1, 4, 2, 3], "the song's own first, each once; another title last");
    }

    #[test]
    fn lyrics_from_lrclib_are_kept_as_given_ones() {
        let conn = crate::db::memory();
        conn.execute("INSERT INTO items (category_id, title, sort_title, metadata) VALUES ((SELECT id FROM categories WHERE key = 'music'), 'Breeze', 'breeze', '{\"album\":\"Air\"}')", []).unwrap();
        conn.execute("INSERT INTO parts (item_id, kind, number, title, duration_ms, position, metadata) VALUES (1, 'track', 1, 'Breeze', 180000, 0, '{\"artist\":\"Someone\"}')", []).unwrap();
        let song = song_info(&conn, 1).unwrap();
        assert_eq!(song, Song { title: "Breeze".into(), artist: Some("Someone".into()), album: Some("Air".into()), seconds: Some(180.0) });
        let found = OnlineLyrics { id: 77, title: "Breeze".into(), artist: "Someone".into(), album: None, seconds: Some(180.0), synced: true, instrumental: false, preview: vec![], exact: true, doubt: None };
        give_online(&conn, 1, &found, "[00:01.00]Hello").unwrap();
        let kept: (String, String, Option<i64>) = conn.query_row("SELECT name, text, lrclib_id FROM track_lyrics WHERE part_id = 1", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap();
        assert_eq!(kept, ("Someone – Breeze".to_string(), "[00:01.00]Hello".to_string(), Some(77)));
        give(&conn, 1, "Breeze.lrc", "[00:01.00]Mine").unwrap();
        let id: Option<i64> = conn.query_row("SELECT lrclib_id FROM track_lyrics WHERE part_id = 1", [], |r| r.get(0)).unwrap();
        assert_eq!(id, None, "a .lrc picked in its place isn't LRCLIB's");
    }

    #[test]
    fn a_lrc_beside_the_song_is_found() {
        let dir = std::env::temp_dir().join(format!("digitify-lyrics-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let song = dir.join("Breeze.mp3");
        std::fs::write(&song, b"not really audio").unwrap();
        std::fs::write(dir.join("breeze.LRC"), "[00:02.00]Hello").unwrap();
        let found = of_file(&song).unwrap();
        assert_eq!(found.source, "file");
        assert_eq!(found.synced.unwrap()[0].text, "Hello");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
