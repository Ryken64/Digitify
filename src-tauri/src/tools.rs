//! Locating the helper programs shipped with the app (D-002).

#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

/// Starts console helpers (ffmpeg, ffprobe, explorer) without flashing a console window.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Finds a helper executable: next to the app, in the bundled `ffmpeg` folder, or — for builds
/// run from the source tree — in the project's `tools/ffmpeg` folder. On Linux the system's
/// (`/usr/bin/ffmpeg`…) is used when none ships with the app.
pub fn find(name: &str) -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    find_in(exe.parent()?, name)
}

/// A program on the system's PATH.
pub fn find_on_path(name: &str) -> Option<PathBuf> {
    let file = if cfg!(windows) { format!("{name}.exe") } else { name.to_string() };
    std::env::var_os("PATH").and_then(|paths| std::env::split_paths(&paths).map(|p| p.join(&file)).find(|candidate| candidate.is_file()))
}

/// Text as Windows' wide strings want it: UTF-16, ending in a NUL.
#[cfg(windows)]
pub fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Standard Base64, with padding (data URLs, PowerShell's encoded commands).
pub fn base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let n = (u32::from(chunk[0]) << 16) | (u32::from(*chunk.get(1).unwrap_or(&0)) << 8) | u32::from(*chunk.get(2).unwrap_or(&0));
        for (i, shift) in [18, 12, 6, 0].into_iter().enumerate() {
            out.push(if i <= chunk.len() { TABLE[(n >> shift) as usize & 63] as char } else { '=' });
        }
    }
    out
}

/// Text with its `%XX` escapes decoded: a link's file name, a path sent in a header (it may hold
/// any character). Anything else, `+` and `&` included, is kept as it is; bytes that aren't UTF-8
/// become �.
pub fn percent_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let hex = |at: usize| bytes.get(at).and_then(|&b| (b as char).to_digit(16));
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            if let (Some(high), Some(low)) = (hex(i + 1), hex(i + 2)) {
                out.push((high * 16 + low) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// A name as two names are compared: letters and digits only, lower case (duplicates, a game's
/// clips; D-310).
pub fn norm(text: &str) -> String {
    text.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect()
}

/// Like `find`, looking first in `dir` (the app's folder).
pub fn find_in(dir: &Path, name: &str) -> Option<PathBuf> {
    let file = if cfg!(windows) { format!("{name}.exe") } else { name.to_string() };
    let bundled = [dir.join(&file), dir.join("ffmpeg").join(&file)]
        .into_iter()
        .chain(dir.ancestors().take(5).map(|ancestor| ancestor.join("tools").join("ffmpeg").join(&file)))
        .find(|candidate| candidate.is_file());
    if bundled.is_some() || cfg!(windows) {
        return bundled;
    }
    find_on_path(name)
}

pub fn command(program: &Path) -> Command {
    #[allow(unused_mut)]
    let mut command = host_command(program);
    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);
    command
}

/// The text of a file someone brought (D-331): UTF-8 (with or without its mark), UTF-16 with its
/// mark, or else Windows-1252, as older programs on Windows saved it. Read as UTF-8 regardless, its
/// accents and symbols ("Corazón", "½", "«»") came out as "�".
pub fn text(bytes: &[u8]) -> String {
    let utf16 = |bytes: &[u8], little: bool| {
        let units: Vec<u16> = bytes.chunks_exact(2).map(|p| if little { u16::from_le_bytes([p[0], p[1]]) } else { u16::from_be_bytes([p[0], p[1]]) }).collect();
        String::from_utf16_lossy(&units)
    };
    match bytes {
        [0xef, 0xbb, 0xbf, rest @ ..] => String::from_utf8_lossy(rest).into_owned(),
        [0xff, 0xfe, rest @ ..] => utf16(rest, true),
        [0xfe, 0xff, rest @ ..] => utf16(rest, false),
        _ => match std::str::from_utf8(bytes) {
            Ok(text) => text.to_string(),
            Err(_) => bytes.iter().map(|&b| windows_1252(b)).collect(),
        },
    }
}

/// [`text`] of the file at `path`.
pub fn read_text(path: &Path) -> std::io::Result<String> {
    std::fs::read(path).map(|bytes| text(&bytes))
}

/// One byte of Windows-1252: Latin-1, but for the punctuation and letters at 0x80 to 0x9F.
fn windows_1252(byte: u8) -> char {
    const HIGH: [char; 32] = [
        '€', '\u{81}', '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', '\u{8d}', 'Ž', '\u{8f}', '\u{90}', '‘', '’', '“', '”', '•', '–', '—', '˜', '™', 'š', '›', 'œ', '\u{9d}', 'ž', 'Ÿ',
    ];
    match byte {
        0x80..=0x9f => HIGH[(byte - 0x80) as usize],
        _ => byte as char,
    }
}

/// Windows PowerShell running `script`, passed encoded so no quoting can break it, and told to
/// write as UTF-8 (D-331): otherwise it writes in the console's code page, where a name's letters
/// outside it come back as "?" or broken ("Pokémon" as "Pok�mon").
#[cfg(windows)]
pub fn powershell(script: &str) -> Command {
    let script = format!("[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; {script}");
    let encoded: Vec<u8> = script.encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
    let mut powershell = command(Path::new("powershell"));
    powershell.args(["-NoProfile", "-NonInteractive", "-EncodedCommand", &base64(&encoded)]);
    powershell
}

#[cfg(test)]
mod text_tests {
    #[test]
    fn text_files_in_every_encoding_keep_their_letters() {
        let words = "Corazón, mañana — ½ «hola» ™ €";
        assert_eq!(super::text(words.as_bytes()), words);
        assert_eq!(super::text(&[b"\xef\xbb\xbf".as_slice(), words.as_bytes()].concat()), words, "UTF-8 with its mark");
        let utf16: Vec<u8> = [0xff, 0xfe].into_iter().chain(words.encode_utf16().flat_map(u16::to_le_bytes)).collect();
        assert_eq!(super::text(&utf16), words, "UTF-16");
        let windows: Vec<u8> = b"Coraz\xf3n, ma\xf1ana \x97 \xbd \xabhola\xbb \x99 \x80".to_vec();
        assert_eq!(super::text(&windows), words, "Windows-1252");
        assert_eq!(super::text("🎮 日本語".as_bytes()), "🎮 日本語");
    }
}

#[cfg(all(test, windows))]
mod powershell_tests {
    #[test]
    fn powershell_keeps_every_letter_symbol_and_emoji() {
        let text = "Pokémon™ Ñandú ½ «» — ★ 🎮 日本語";
        let output = super::powershell("Write-Output ([string]::Concat([char[]]@(80,111,107,233,109,111,110,8482,32,209,97,110,100,250,32,189,32,171,187,32,8212,32,9733,32,55356,57262,32,26085,26412,35486)))").output().unwrap();
        assert_eq!(String::from_utf8(output.stdout).unwrap().trim(), text);
    }
}

/// A command for a program of the system's own (mpv, ffmpeg, xdg-open, udisksctl…).
///
/// Inside the Linux AppImage, its launcher points `LD_LIBRARY_PATH`, `PATH` and the GTK, GIO,
/// GStreamer and Python paths at the libraries the AppImage carries (built on an older Ubuntu).
/// The system's programs must not inherit them: they would load those libraries instead of their
/// own and fail to start (no video thumbnails, no playback on Arch and other newer systems). So
/// every entry that points inside the AppImage is taken out again. Elsewhere this is `Command::new`.
pub fn host_command(program: impl AsRef<std::ffi::OsStr>) -> Command {
    #[allow(unused_mut)]
    let mut command = Command::new(program);
    #[cfg(target_os = "linux")]
    for (key, value) in appimage_env_fixes() {
        match value {
            Some(value) => command.env(key, value),
            None => command.env_remove(key),
        };
    }
    command
}

/// What to change in a child's environment to undo the AppImage launcher's settings: each variable
/// with paths inside the AppImage keeps only its other paths (or goes away), and the launcher's
/// own markers are removed. Empty outside an AppImage.
#[cfg(target_os = "linux")]
fn appimage_env_fixes() -> Vec<(std::ffi::OsString, Option<std::ffi::OsString>)> {
    use std::os::unix::ffi::OsStrExt;
    let Some(appdir) = std::env::var_os("APPDIR").filter(|_| std::env::var_os("APPIMAGE").is_some()) else {
        return Vec::new();
    };
    env_fixes(appdir.as_bytes(), std::env::vars_os())
}

#[cfg(target_os = "linux")]
fn env_fixes(
    appdir: &[u8],
    vars: impl Iterator<Item = (std::ffi::OsString, std::ffi::OsString)>,
) -> Vec<(std::ffi::OsString, Option<std::ffi::OsString>)> {
    use std::ffi::OsString;
    use std::os::unix::ffi::{OsStrExt, OsStringExt};
    // Set by the launcher (or its hooks) with no paths in them, or naming the AppImage itself.
    const LAUNCHER_ONLY: [&str; 7] =
        ["APPDIR", "APPIMAGE", "ARGV0", "OWD", "GTK_THEME", "PYTHONDONTWRITEBYTECODE", "GST_REGISTRY_REUSE_PLUGIN_SCANNER"];
    let appdir = appdir.strip_suffix(b"/").unwrap_or(appdir);
    let mut fixes = Vec::new();
    for (key, value) in vars {
        if LAUNCHER_ONLY.iter().any(|name| key.as_bytes() == name.as_bytes()) {
            fixes.push((key, None));
            continue;
        }
        let bytes = value.as_bytes();
        if !bytes.windows(appdir.len()).any(|w| w == appdir) {
            continue;
        }
        let kept: Vec<&[u8]> = bytes
            .split(|b| *b == b':')
            .filter(|entry| !entry.is_empty() && !entry.starts_with(appdir))
            .collect();
        let value = (!kept.is_empty()).then(|| OsString::from_vec(kept.join(&b':')));
        fixes.push((key, value));
    }
    fixes
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use std::ffi::OsString;

    fn var(key: &str, value: &str) -> (OsString, OsString) {
        (key.into(), value.into())
    }

    #[test]
    fn appimage_paths_are_taken_out_of_child_environments() {
        let app = "/tmp/.mount_DigiXY";
        let vars = vec![
            var("LD_LIBRARY_PATH", "/tmp/.mount_DigiXY/usr/lib/:/tmp/.mount_DigiXY/usr/lib64/:"),
            var("PATH", "/tmp/.mount_DigiXY/usr/bin/:/usr/local/bin:/usr/bin"),
            var("XDG_DATA_DIRS", "/tmp/.mount_DigiXY/usr/share/:/usr/share:"),
            var("GTK_THEME", "Adwaita:light"),
            var("APPDIR", app),
            var("HOME", "/home/someone"),
            var("GST_PLUGIN_SYSTEM_PATH_1_0", "/tmp/.mount_DigiXY/usr/lib/gstreamer-1.0:"),
        ];
        let fixes = super::env_fixes(app.as_bytes(), vars.into_iter());
        let get = |key: &str| fixes.iter().find(|(k, _)| k == key).map(|(_, v)| v.clone());
        assert_eq!(get("LD_LIBRARY_PATH"), Some(None));
        assert_eq!(get("PATH"), Some(Some("/usr/local/bin:/usr/bin".into())));
        assert_eq!(get("XDG_DATA_DIRS"), Some(Some("/usr/share".into())));
        assert_eq!(get("GTK_THEME"), Some(None));
        assert_eq!(get("APPDIR"), Some(None));
        assert_eq!(get("GST_PLUGIN_SYSTEM_PATH_1_0"), Some(None));
        assert_eq!(get("HOME"), None, "untouched variables are left alone");
    }
}

/// A test run (`DIGITIFY_NO_LAUNCH` set) opens nothing of this computer's: no game, launcher, emulator
/// or web page. A controller in the owner's hands reaches the test's window too.
pub fn outside_allowed() -> std::io::Result<()> {
    match std::env::var_os("DIGITIFY_NO_LAUNCH") {
        Some(_) => Err(std::io::Error::other("Test mode (DIGITIFY_NO_LAUNCH): nothing outside Digitify is opened.")),
        None => Ok(()),
    }
}

/// Opens a link or app target the way the system does (a web page in the browser; `steam://`,
/// `com.epicgames.launcher://` or `heroic://` in its launcher; `shell:AppsFolder\\…` on Windows).
/// Windows: the shell itself (`ShellExecuteW`), not `explorer.exe`, which falls back to opening a
/// folder for links with a query string such as Epic's (D-040).
#[cfg(windows)]
pub fn open_link(target: &str) -> std::io::Result<()> {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
    outside_allowed()?;
    let (verb, target) = (wide("open"), wide(target));
    let result = unsafe { ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), target.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL) };
    if result as isize <= 32 {
        return Err(std::io::Error::other(format!("Windows couldn't open it (code {})", result as isize)));
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn open_link(target: &str) -> std::io::Result<()> {
    outside_allowed()?;
    host_command("xdg-open").arg(target).spawn().map(|_| ())
}
