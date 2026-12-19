//! Copy (D-221): a picture's, a video's or a song's file on the clipboard, as File Explorer copies
//! it, to paste in a chat (Discord's, say), a mail or a folder. Only the file's place goes on the
//! clipboard; the app it's pasted in reads the file.

use std::path::PathBuf;

use rusqlite::params;
use tauri::{AppHandle, State};

use crate::error::{AppError, AppResult};
use crate::library::with_library;
use crate::AppState;

/// Puts the files of `ids` on the clipboard (each item's own copy, its first if it has several, when
/// it's on this computer); returns how many.
#[tauri::command]
pub async fn items_copy_files(app: AppHandle, state: State<'_, AppState>, ids: Vec<i64>) -> AppResult<usize> {
    let files: Vec<PathBuf> = with_library(&state, move |library| {
        let rows: Vec<(String, String)> = library.db.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT f.path, f.storage FROM files f \
                 WHERE f.version_id = (SELECT v.id FROM versions v WHERE v.item_id = ?1 AND EXISTS (SELECT 1 FROM files WHERE version_id = v.id) \
                                       ORDER BY v.is_primary DESC, v.id LIMIT 1) \
                 ORDER BY f.position, f.id",
            )?;
            let mut out = Vec::new();
            for id in &ids {
                let rows = stmt.query_map(params![id], |row| Ok((row.get(0)?, row.get(1)?)))?;
                for row in rows {
                    out.push(row?);
                }
            }
            Ok(out)
        })?;
        Ok(rows.into_iter().map(|(path, storage)| library.folder.resolve(&path, &storage)).filter(|p| p.is_file()).collect())
    })
    .await?;
    if files.is_empty() {
        return Err(AppError::msg("Its file isn't on this computer."));
    }
    put_files(&app, &files)?;
    Ok(files.len())
}

/// Copy from the player (D-375): the film's, the episode's or the video's own file, the one that plays.
#[tauri::command]
pub async fn watch_copy_file(app: AppHandle, state: State<'_, AppState>, id: i64, part: Option<i64>) -> AppResult<usize> {
    let file = with_library(&state, move |library| library.db.with(|conn| crate::watch::video_file(library, conn, id, part))).await?;
    put_files(&app, &[file])?;
    Ok(1)
}

/// As File Explorer copies: a file list (CF_HDROP) that says it's a copy, not a move.
#[cfg(windows)]
fn put_files(_app: &AppHandle, files: &[PathBuf]) -> AppResult<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Foundation::{GlobalFree, POINT};
    use windows_sys::Win32::System::DataExchange::{CloseClipboard, EmptyClipboard, OpenClipboard, RegisterClipboardFormatW, SetClipboardData};
    use windows_sys::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE, GMEM_ZEROINIT};
    use windows_sys::Win32::UI::Shell::DROPFILES;

    const CF_HDROP: u32 = 15;
    const DROPEFFECT_COPY: u32 = 1;

    /// Memory the clipboard takes over once it's set.
    unsafe fn global(bytes: &[u8]) -> AppResult<*mut core::ffi::c_void> {
        let memory = GlobalAlloc(GMEM_MOVEABLE | GMEM_ZEROINIT, bytes.len());
        if memory.is_null() {
            return Err(AppError::msg("Out of memory for the clipboard."));
        }
        let at = GlobalLock(memory) as *mut u8;
        if at.is_null() {
            GlobalFree(memory);
            return Err(AppError::msg("Out of memory for the clipboard."));
        }
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), at, bytes.len());
        GlobalUnlock(memory);
        Ok(memory)
    }

    // DROPFILES, then each path in UTF-16 ending in a nul, then one more nul.
    let header = std::mem::size_of::<DROPFILES>();
    let mut list: Vec<u16> = Vec::new();
    for file in files {
        list.extend(file.as_os_str().encode_wide());
        list.push(0);
    }
    list.push(0);
    let drop = DROPFILES { pFiles: header as u32, pt: POINT { x: 0, y: 0 }, fNC: 0, fWide: 1 };
    let mut bytes = vec![0u8; header + list.len() * 2];
    unsafe {
        std::ptr::copy_nonoverlapping(&drop as *const DROPFILES as *const u8, bytes.as_mut_ptr(), header);
    }
    for (i, unit) in list.iter().enumerate() {
        bytes[header + i * 2..header + i * 2 + 2].copy_from_slice(&unit.to_le_bytes());
    }

    unsafe {
        // Another app may hold the clipboard a moment.
        let mut opened = false;
        for _ in 0..10 {
            if OpenClipboard(std::ptr::null_mut()) != 0 {
                opened = true;
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(30));
        }
        if !opened {
            return Err(AppError::msg("Another app is using the clipboard; try again."));
        }
        let result = (|| {
            EmptyClipboard();
            let list = global(&bytes)?;
            if SetClipboardData(CF_HDROP, list).is_null() {
                GlobalFree(list);
                return Err(AppError::msg("Couldn't put the file on the clipboard."));
            }
            let name: Vec<u16> = "Preferred DropEffect".encode_utf16().chain([0]).collect();
            let effect_format = RegisterClipboardFormatW(name.as_ptr());
            if effect_format != 0 {
                let effect = global(&DROPEFFECT_COPY.to_le_bytes())?;
                if SetClipboardData(effect_format, effect).is_null() {
                    GlobalFree(effect);
                }
            }
            Ok(())
        })();
        CloseClipboard();
        result
    }
}

/// As the file managers copy: the files' addresses, for apps and for GNOME's and KDE's file managers,
/// and a picture's own bytes for apps that paste pictures only. GTK's clipboard is on the main thread.
#[cfg(target_os = "linux")]
fn put_files(app: &AppHandle, files: &[PathBuf]) -> AppResult<()> {
    let uris: Vec<String> = files.iter().filter_map(|file| tauri::Url::from_file_path(file).ok().map(String::from)).collect();
    if uris.is_empty() {
        return Err(AppError::msg("Couldn't put the file on the clipboard."));
    }
    // One picture: its own bytes too, in its own type.
    let picture = (files.len() == 1)
        .then(|| {
            let ext = files[0].extension()?.to_str()?.to_ascii_lowercase();
            let mime = match ext.as_str() {
                "png" => "image/png",
                "jpg" | "jpeg" => "image/jpeg",
                "gif" => "image/gif",
                "webp" => "image/webp",
                "bmp" => "image/bmp",
                _ => return None,
            };
            Some((mime, std::fs::read(&files[0]).ok()?))
        })
        .flatten();
    let (done, wait) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        use gtk::gdk;
        use gtk::{TargetEntry, TargetFlags};
        let mut targets = vec![
            TargetEntry::new("x-special/gnome-copied-files", TargetFlags::OTHER_APP, 0),
            TargetEntry::new("text/uri-list", TargetFlags::OTHER_APP, 1),
            TargetEntry::new("UTF8_STRING", TargetFlags::OTHER_APP, 2),
        ];
        if let Some((mime, _)) = &picture {
            targets.push(TargetEntry::new(mime, TargetFlags::OTHER_APP, 3));
        }
        let clipboard = gtk::Clipboard::get(&gdk::SELECTION_CLIPBOARD);
        let set = clipboard.set_with_data(&targets, move |_, data, info| match info {
            0 => {
                let text = format!("copy\n{}", uris.join("\n"));
                data.set(&gdk::Atom::intern("x-special/gnome-copied-files"), 8, text.as_bytes());
            }
            1 => {
                let list: Vec<&str> = uris.iter().map(String::as_str).collect();
                data.set_uris(&list);
            }
            2 => {
                data.set_text(&uris.join("\n"));
            }
            _ => {
                if let Some((mime, bytes)) = &picture {
                    data.set(&gdk::Atom::intern(mime), 8, bytes);
                }
            }
        });
        let _ = done.send(set);
    })
    .map_err(|e| AppError::msg(format!("Couldn't reach the clipboard: {e}")))?;
    match wait.recv_timeout(std::time::Duration::from_secs(5)) {
        Ok(true) => Ok(()),
        _ => Err(AppError::msg("Couldn't put the file on the clipboard.")),
    }
}

#[cfg(not(any(windows, target_os = "linux")))]
fn put_files(_app: &AppHandle, _files: &[PathBuf]) -> AppResult<()> {
    Err(AppError::msg("Copying files isn't available here."))
}
