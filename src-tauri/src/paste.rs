//! Paste pictures (D-264): pictures and GIFs copied in a browser or a file manager, pasted into
//! Pictures' Add › Paste pictures (or with Ctrl+V in Pictures) and added like files.
//!
//! A browser's Copy image puts a still copy of the picture on the clipboard (a GIF's first frame
//! only) and the picture's web address beside it. So when the page gives one, the original is
//! fetched from it, once, and kept as it is: a GIF stays animated and a photo keeps its full size.
//! Offline, or when the address doesn't give a picture, the copy from the clipboard is kept.
//! Each picture is written to a folder of its own in the cache, and the import copies it from there
//! into the library (D-125).

use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{Duration, SystemTime};

use tauri::{AppHandle, Manager};

use crate::error::{AppError, AppResult};
use crate::tools::percent_decode;

/// The largest picture taken, from the web or the clipboard.
const MAX_BYTES: u64 = 100 * 1024 * 1024;
/// How long a pasted picture's file waits in the cache: long past its import.
const KEEP: Duration = Duration::from_secs(24 * 60 * 60);

/// A pictures category is open, so a picture dragged from a browser is taken (D-264).
pub(crate) static DROP_READY: AtomicBool = AtomicBool::new(false);

/// Whether a pictures category is open, to take a picture dragged from a browser.
#[tauri::command]
pub fn pictures_drop_ready(ready: bool) {
    DROP_READY.store(ready, Ordering::Relaxed);
}

/// The picture's kind, from its first bytes, as its extension; none when it isn't one.
fn sniff(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("gif")
    } else if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        Some("png")
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("jpg")
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("webp")
    } else if bytes.starts_with(b"BM") && bytes.len() > 26 {
        Some("bmp")
    } else if bytes.starts_with(b"II*\0") || bytes.starts_with(b"MM\0*") {
        Some("tif")
    } else {
        None
    }
}

/// A name for the file, from the picture's web address or its own file name, else `fallback` (the
/// app's "Pasted picture" and the local time); never anything that can't be a file's name.
fn name_for(url: Option<&str>, name: Option<&str>, fallback: Option<&str>) -> String {
    let from_url = url.and_then(|u| url::Url::parse(u).ok()).and_then(|u| {
        let last = u.path_segments()?.filter(|s| !s.is_empty()).last()?.to_string();
        let last = percent_decode(&last);
        let (stem, ext) = last.rsplit_once('.')?;
        crate::files::IMAGE_EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str()).then(|| stem.to_string())
    });
    // A browser's still copy is called just "image.png": not a name.
    let from_name = name.and_then(|n| n.rsplit_once('.').map(|(stem, _)| stem.to_string()).or(Some(n.to_string()))).filter(|stem| !stem.eq_ignore_ascii_case("image"));
    let clean: String = from_url
        .or(from_name)
        .or(fallback.map(str::to_string))
        .unwrap_or_default()
        .chars()
        .map(|c| if c.is_control() || r#"<>:"/\|?*"#.contains(c) { ' ' } else { c })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let clean: String = clean.trim_matches('.').chars().take(80).collect();
    if clean.trim().is_empty() {
        "Pasted picture".to_string()
    } else {
        clean.trim().to_string()
    }
}

/// The original picture at `url`, or why not.
fn fetch(url: &str) -> AppResult<Vec<u8>> {
    let response = crate::online::http::agent()?
        .get(url)
        .timeout(Duration::from_secs(30))
        .call()
        .map_err(|error| crate::online::http::explain("the site", error))?;
    let mut bytes = Vec::new();
    response.into_reader().take(MAX_BYTES + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err(AppError::msg("The picture is too big."));
    }
    Ok(bytes)
}

/// The picture to keep: the original from `url` when there is one and it's a picture, else the
/// copy from the clipboard.
fn choose(url: Option<&str>, copied: Vec<u8>, fetcher: impl Fn(&str) -> AppResult<Vec<u8>>) -> AppResult<(Vec<u8>, &'static str)> {
    let web = url.filter(|u| u.starts_with("https://") || u.starts_with("http://"));
    let mut why = None;
    if let Some(web) = web {
        match fetcher(web) {
            Ok(bytes) => match sniff(&bytes) {
                Some(ext) => return Ok((bytes, ext)),
                None => why = Some(AppError::msg("The address didn't give a picture.")),
            },
            Err(error) => why = Some(error),
        }
    }
    if copied.len() as u64 > MAX_BYTES {
        return Err(AppError::msg("The picture is too big."));
    }
    match sniff(&copied) {
        Some(ext) => Ok((copied, ext)),
        None => Err(why.unwrap_or_else(|| AppError::msg("What was pasted isn't a picture Digitify can show."))),
    }
}

/// Clears pasted pictures' files older than a day.
fn tidy(dir: &Path) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    let now = SystemTime::now();
    for entry in entries.flatten() {
        let old = entry.metadata().and_then(|m| m.modified()).ok().and_then(|at| now.duration_since(at).ok()).is_some_and(|age| age > KEEP);
        if old {
            let _ = std::fs::remove_dir_all(entry.path());
        }
    }
}

/// One pasted picture: the body is the clipboard's copy (empty when there's only an address), the
/// header `x-url` the picture's web address and `x-name` its file's name, both percent-encoded.
/// Returns the file it was written to, for the import.
#[tauri::command]
pub async fn pictures_paste(app: AppHandle, request: tauri::ipc::Request<'_>) -> AppResult<String> {
    let copied = match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => bytes.clone(),
        tauri::ipc::InvokeBody::Json(_) => Vec::new(),
    };
    let header = |key: &str| request.headers().get(key).and_then(|v| v.to_str().ok()).map(percent_decode).filter(|v| !v.is_empty());
    let url = header("x-url");
    let name = header("x-name");
    let fallback = header("x-fallback");
    let root = app.path().app_cache_dir()?.join("pasted");
    tauri::async_runtime::spawn_blocking(move || -> AppResult<String> {
        let (bytes, ext) = choose(url.as_deref(), copied, fetch)?;
        tidy(&root);
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let stamp = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
        // A folder for each, so two pictures of the same name never meet.
        let dir: PathBuf = root.join(format!("{stamp}-{}", NEXT.fetch_add(1, Ordering::Relaxed)));
        std::fs::create_dir_all(&dir)?;
        let path = dir.join(format!("{}.{ext}", name_for(url.as_deref(), name.as_deref(), fallback.as_deref())));
        std::fs::write(&path, bytes)?;
        Ok(path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| AppError::msg(e.to_string()))?
}

#[cfg(test)]
mod tests {
    use super::*;

    const GIF: &[u8] = b"GIF89a\x01\x00\x01\x00\x00\x00\x00;";
    const PNG: &[u8] = &[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0];

    #[test]
    fn the_original_is_kept_when_the_address_gives_a_picture() {
        let (bytes, ext) = choose(Some("https://example.com/cat.gif"), PNG.to_vec(), |_| Ok(GIF.to_vec())).unwrap();
        assert_eq!((bytes.as_slice(), ext), (GIF, "gif"), "the animated original, not the still copy");
    }

    #[test]
    fn the_copy_is_kept_offline_or_when_the_address_gives_no_picture() {
        let offline = choose(Some("https://example.com/cat.gif"), PNG.to_vec(), |_| Err(AppError::msg("offline"))).unwrap();
        assert_eq!(offline.1, "png");
        let page = choose(Some("https://example.com/page"), PNG.to_vec(), |_| Ok(b"<html>".to_vec())).unwrap();
        assert_eq!(page.1, "png");
        // Only a web address is fetched.
        let local = choose(Some("file:///C:/secret.gif"), PNG.to_vec(), |_| panic!("not fetched")).unwrap();
        assert_eq!(local.1, "png");
        assert!(choose(None, b"plain text".to_vec(), |_| unreachable!()).is_err(), "nothing that isn't a picture");
        assert!(choose(Some("https://example.com/x"), Vec::new(), |_| Err(AppError::msg("offline"))).is_err());
    }

    #[test]
    fn pictures_are_named_from_their_address_or_file() {
        let when = Some("Pasted picture 2026-12-09 10.30.00");
        assert_eq!(name_for(Some("https://e.com/media/Happy%20Cat.gif?x=1"), Some("image.png"), when), "Happy Cat");
        assert_eq!(name_for(None, Some("beach day.jpg"), when), "beach day");
        assert_eq!(name_for(Some("https://e.com/x/a:b*c.png"), None, when), "a b c");
        assert_eq!(name_for(Some("https://e.com/images?q=tbn"), Some("image.png"), when), "Pasted picture 2026-12-09 10.30.00");
        assert_eq!(name_for(None, None, None), "Pasted picture");
        // The shared decoding (D-310) keeps a name's "&" and "+".
        assert_eq!(name_for(Some("https://e.com/Tom%20&%20Jerry+1.png"), None, when), "Tom & Jerry+1");
    }
}
