//! Lyrics (D-267): a song's words in Now playing, from a `.lrc` given to it in Digitify (D-292),
//! a `.lrc` file beside it (same name) or its own tags. Timed lyrics (LRC's `[mm:ss.xx]`) follow
//! the song line by line; plain ones show as text. The song's files and a `.lrc` are only read
//! (D-009), and nothing is looked up online.

use std::path::{Path, PathBuf};

use lofty::prelude::*;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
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
    /// `added`, `file`, `tags`, or none.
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
                    source: found.as_ref().map(|l| l.source),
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
         ON CONFLICT(part_id) DO UPDATE SET name = excluded.name, text = excluded.text, added_at = excluded.added_at",
        params![part, name, text],
    )?;
    Ok(())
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
