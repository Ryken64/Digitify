//! The emulators' own icons (D-123), read from the programs found on this computer, as the
//! launchers' art is (D-037): nothing is shipped or downloaded. On Windows a program's icon is
//! taken from its .exe (through Windows' own drawing library, once, then kept); on Linux from the
//! icon its desktop entry or Flatpak installs. An emulator without one shows its initials instead.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use super::detect::{Emulator, Program};

/// Each found emulator's icon as a data URL, by its key; `cache` keeps the ones taken from programs.
pub fn icons(found: &[(Emulator, Program)], cache: &Path) -> HashMap<&'static str, String> {
    let mut out = HashMap::new();
    #[cfg(windows)]
    {
        let _ = std::fs::create_dir_all(cache);
        let wanted: Vec<(Emulator, PathBuf, PathBuf)> = found
            .iter()
            .filter_map(|(emulator, program)| match program {
                Program::Native(exe) => Some((*emulator, exe.clone(), cache.join(format!("{}.png", emulator.key())))),
                Program::Flatpak(_) => None,
            })
            .collect();
        // Taken again when the program is newer than the icon kept (an update).
        let stale = |exe: &Path, png: &Path| {
            let modified = |p: &Path| std::fs::metadata(p).and_then(|m| m.modified()).ok();
            match (modified(exe), modified(png)) {
                (Some(program), Some(icon)) => program > icon,
                (_, None) => true,
                _ => false,
            }
        };
        let missing: Vec<&(Emulator, PathBuf, PathBuf)> = wanted.iter().filter(|(_, exe, png)| stale(exe, png)).collect();
        if !missing.is_empty() {
            extract_windows(&missing.iter().map(|(_, exe, png)| (exe.as_path(), png.as_path())).collect::<Vec<_>>());
            // A program whose icon couldn't be read leaves an empty file, so Windows PowerShell isn't
            // started again for it every time Arcade looks (D-152); its initials show instead.
            for (_, _, png) in &missing {
                if !png.is_file() {
                    let _ = std::fs::write(png, b"");
                }
            }
        }
        for (emulator, _, png) in &wanted {
            if let Some(url) = data_url(png) {
                out.insert(emulator.key(), url);
            }
        }
    }
    #[cfg(not(windows))]
    {
        let _ = cache;
        for (emulator, program) in found {
            if let Some(url) = linux_icon(program).and_then(|p| data_url(&p)) {
                out.insert(emulator.key(), url);
            }
        }
    }
    out
}

pub(super) fn data_url(path: &Path) -> Option<String> {
    let bytes = std::fs::read(path).ok().filter(|b| !b.is_empty() && b.len() < 512 * 1024)?;
    let mime = match super::games::extension(path).as_str() {
        "svg" => "image/svg+xml",
        "jpg" | "jpeg" => "image/jpeg",
        "ico" => "image/x-icon",
        _ => "image/png",
    };
    Some(format!("data:{mime};base64,{}", crate::tools::base64(&bytes)))
}

/// Saves each program's icon as a PNG, in one run of Windows PowerShell (its drawing library reads
/// a program's icon). The list goes in an environment variable, the script as an encoded command.
#[cfg(windows)]
pub(super) fn extract_windows(pairs: &[(&Path, &Path)]) {
    let list: Vec<serde_json::Value> = pairs.iter().map(|(exe, png)| serde_json::json!({ "exe": exe.display().to_string(), "png": png.display().to_string() })).collect();
    let script = "Add-Type -AssemblyName System.Drawing; \
        foreach ($p in ($env:DIGITIFY_ICON_LIST | ConvertFrom-Json)) { \
          try { $i = [System.Drawing.Icon]::ExtractAssociatedIcon($p.exe); \
                if ($i) { $b = $i.ToBitmap(); $b.Save($p.png, [System.Drawing.Imaging.ImageFormat]::Png); $b.Dispose(); $i.Dispose() } } catch {} }";
    let encoded: Vec<u8> = script.encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
    let result = crate::tools::command(Path::new("powershell"))
        .args(["-NoProfile", "-NonInteractive", "-EncodedCommand", &crate::tools::base64(&encoded)])
        .env("DIGITIFY_ICON_LIST", serde_json::Value::Array(list).to_string())
        .output();
    if let Err(e) = result {
        log::warn!("arcade: couldn't read the emulators' icons: {e}");
    }
}

/// A program's icon on Linux as a data URL (D-183's list of programs).
#[cfg(not(windows))]
pub(super) fn linux_program_icon(program: &Path) -> Option<String> {
    linux_icon(&Program::Native(program.to_path_buf())).and_then(|p| data_url(&p))
}

/// A Linux program's icon: a Flatpak's exported one, or the one its desktop entry names.
#[cfg(not(windows))]
fn linux_icon(program: &Program) -> Option<PathBuf> {
    let home = std::env::var_os("HOME").map(PathBuf::from).unwrap_or_default();
    let themes = [
        PathBuf::from("/var/lib/flatpak/exports/share/icons/hicolor"),
        home.join(".local/share/flatpak/exports/share/icons/hicolor"),
        home.join(".local/share/icons/hicolor"),
        PathBuf::from("/usr/share/icons/hicolor"),
    ];
    let find = |name: &str| -> Option<PathBuf> {
        if Path::new(name).is_absolute() {
            return Some(PathBuf::from(name)).filter(|p| p.is_file());
        }
        for theme in &themes {
            for size in ["scalable", "256x256", "128x128", "96x96", "64x64", "48x48"] {
                for ext in ["svg", "png"] {
                    let path = theme.join(size).join("apps").join(format!("{name}.{ext}"));
                    if path.is_file() {
                        return Some(path);
                    }
                }
            }
        }
        ["png", "svg"].iter().map(|ext| PathBuf::from(format!("/usr/share/pixmaps/{name}.{ext}"))).find(|p| p.is_file())
    };
    match program {
        Program::Flatpak(id) => find(id),
        Program::Native(exe) => {
            let binary = exe.file_name()?.to_string_lossy().into_owned();
            let entries = [PathBuf::from("/usr/share/applications"), home.join(".local/share/applications")];
            for dir in entries {
                let Ok(files) = std::fs::read_dir(dir) else { continue };
                for file in files.filter_map(Result::ok).map(|e| e.path()).filter(|p| super::games::extension(p) == "desktop") {
                    let Ok(text) = std::fs::read_to_string(&file) else { continue };
                    let exec = text.lines().find_map(|l| l.strip_prefix("Exec=")).and_then(|e| e.split_whitespace().next()).map(|e| e.rsplit('/').next().unwrap_or(e).to_string());
                    if exec.as_deref() == Some(binary.as_str()) {
                        if let Some(icon) = text.lines().find_map(|l| l.strip_prefix("Icon=")).and_then(|name| find(name.trim())) {
                            return Some(icon);
                        }
                    }
                }
            }
            find(&binary.to_lowercase())
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Games' icons (D-199), for Arcade's list: the user's own; else, for a PC game, the one its launcher
// keeps on this computer (Steam's library cache, GOG's goggame-….ico, an Xbox or Minecraft package's
// logo) or its program's (on Windows, from its .exe, taken once and kept). The others show their
// console's symbol, drawn by the interface.

/// Every game's icon found here or chosen, as a data URL, by game id.
pub fn game_icons(library: &crate::Library, cache: &Path) -> crate::error::AppResult<HashMap<i64, String>> {
    type Row = (i64, String, String, Option<String>, Option<String>, Option<String>, Option<String>);
    let rows: Vec<Row> = library.db.with(|conn| {
        let rows = conn
            .prepare("SELECT id, platform, path, store, store_key, install_dir, icon FROM arcade_games WHERE hidden = 0 AND missing = 0")?
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?, row.get(6)?)))?
            .collect::<Result<_, _>>()?;
        Ok(rows)
    })?;
    let mut out = HashMap::new();
    let mut packages: Option<HashMap<String, PathBuf>> = None;
    #[cfg(windows)]
    let mut programs: Vec<(i64, PathBuf)> = Vec::new();
    for (id, platform, path, store, store_key, install_dir, own) in rows {
        if let Some(own) = own {
            out.insert(id, own);
            continue;
        }
        if platform != "pc" {
            continue;
        }
        let dir = install_dir.as_deref().map(PathBuf::from);
        let found = match store.as_deref() {
            Some("steam") => store_key.as_deref().and_then(steam_icon),
            Some("gog") => dir.as_deref().and_then(gog_icon),
            Some("xbox") | Some("minecraft") => packages
                .get_or_insert_with(|| {
                    super::stores::scan_all_cached().into_iter().flat_map(|s| s.games).filter_map(|g| Some((format!("store://{}/{}", g.store.key(), g.key), g.cover?))).collect()
                })
                .get(&path)
                .cloned(),
            _ => None,
        };
        if let Some(url) = found.as_deref().and_then(data_url) {
            out.insert(id, url);
            continue;
        }
        // Its program's own icon: the game's .exe when added by it, else the one guessed in its folder.
        #[cfg(windows)]
        {
            let program = match store {
                None => Some(PathBuf::from(&path)).filter(|p| super::games::extension(p) == "exe"),
                Some(_) => dir.as_deref().and_then(main_program),
            };
            if let Some(program) = program {
                programs.push((id, program));
            }
        }
        #[cfg(not(windows))]
        if store.is_none() {
            if let Some(url) = linux_program_icon(Path::new(&path)) {
                out.insert(id, url);
            }
        }
    }
    #[cfg(windows)]
    {
        let folder = cache.join("game-icons");
        let _ = std::fs::create_dir_all(&folder);
        let wanted: Vec<(i64, PathBuf, PathBuf)> = programs
            .into_iter()
            .map(|(id, exe)| {
                let png = folder.join(format!("{}.png", &blake3::hash(exe.to_string_lossy().as_bytes()).to_hex()[..24]));
                (id, exe, png)
            })
            .collect();
        let stale = |exe: &Path, png: &Path| {
            let modified = |p: &Path| std::fs::metadata(p).and_then(|m| m.modified()).ok();
            match (modified(exe), modified(png)) {
                (Some(program), Some(icon)) => program > icon,
                (_, None) => true,
                _ => false,
            }
        };
        let missing: Vec<(&Path, &Path)> = wanted.iter().filter(|(_, exe, png)| stale(exe, png)).map(|(_, exe, png)| (exe.as_path(), png.as_path())).collect();
        if !missing.is_empty() {
            extract_windows(&missing);
            // One that couldn't be read leaves an empty file, so it isn't tried every time (D-152).
            for (_, png) in &missing {
                if !png.is_file() {
                    let _ = std::fs::write(png, b"");
                }
            }
        }
        for (id, _, png) in &wanted {
            if let Some(url) = data_url(png) {
                out.insert(*id, url);
            }
        }
    }
    #[cfg(not(windows))]
    let _ = cache;
    Ok(out)
}

/// A Steam game's icon in Steam's own library cache: the small square picture Steam's list shows,
/// named by its hash in the game's folder there (`{app}_icon.jpg` beside the others before 2024).
fn steam_icon(app: &str) -> Option<PathBuf> {
    for root in super::stores::steam_roots() {
        let cache = root.join("appcache").join("librarycache");
        let flat = cache.join(format!("{app}_icon.jpg"));
        if flat.is_file() {
            return Some(flat);
        }
        let Ok(entries) = std::fs::read_dir(cache.join(app)) else { continue };
        for path in entries.filter_map(Result::ok).map(|e| e.path()) {
            let hashed = path.file_stem().map(|s| s.to_string_lossy().into_owned()).is_some_and(|s| s.len() == 40 && s.chars().all(|c| c.is_ascii_hexdigit()));
            if hashed && super::games::extension(&path) == "jpg" {
                return Some(path);
            }
        }
    }
    None
}

/// A GOG game's icon: the `goggame-….ico` its installer leaves in its folder.
fn gog_icon(dir: &Path) -> Option<PathBuf> {
    std::fs::read_dir(dir)
        .ok()?
        .filter_map(Result::ok)
        .map(|e| e.path())
        .find(|p| p.file_name().map(|n| n.to_string_lossy().to_ascii_lowercase()).is_some_and(|n| n.starts_with("goggame-") && n.ends_with(".ico")))
}

/// A game's own program, guessed in its folder: the biggest .exe in it or a few levels down
/// (Unreal games keep theirs in `Binaries\Win64`), leaving out installers, uninstallers, crash
/// reporters, anti-cheat and other helpers.
#[cfg(windows)]
fn main_program(dir: &Path) -> Option<PathBuf> {
    const HELPERS: [&str; 24] = [
        "unins", "setup", "install", "redist", "vcredist", "vc_redist", "dxsetup", "directx", "dotnet", "crash", "report", "uploader", "updater", "helper", "prereq",
        "easyanticheat", "battleye", "cefprocess", "webhelper", "touchup", "cleanup", "overlay", "sandbox", "eac_",
    ];
    walkdir::WalkDir::new(dir)
        .max_depth(4)
        .into_iter()
        .filter_map(Result::ok)
        .take(6000)
        .filter(|e| e.file_type().is_file() && super::games::extension(e.path()) == "exe")
        .filter(|e| {
            let name = e.file_name().to_string_lossy().to_ascii_lowercase();
            !HELPERS.iter().any(|h| name.contains(h))
        })
        .filter_map(|e| Some((e.metadata().ok()?.len(), e.into_path())))
        .max_by_key(|(size, _)| *size)
        .map(|(_, path)| path)
}

/// A picture made into a game's icon (D-199): at most 64 pixels on its longer side, its
/// transparency kept, as a PNG data URL. On Windows a program's or an .ico's own icon too.
pub fn icon_from_file(path: &Path, scratch: &Path) -> crate::error::AppResult<String> {
    #[cfg(windows)]
    use crate::error::AppError;
    let ext = super::games::extension(path);
    #[cfg(windows)]
    let bytes = if ext == "exe" || ext == "ico" {
        let _ = std::fs::create_dir_all(scratch);
        let png = scratch.join(format!("chosen-{}.png", std::process::id()));
        let _ = std::fs::remove_file(&png);
        extract_windows(&[(path, png.as_path())]);
        let bytes = std::fs::read(&png).map_err(|_| AppError::msg("Couldn't read that program's icon."))?;
        let _ = std::fs::remove_file(&png);
        bytes
    } else {
        std::fs::read(path)?
    };
    #[cfg(not(windows))]
    let bytes = {
        let _ = (scratch, &ext);
        std::fs::read(path)?
    };
    Ok(format!("data:image/png;base64,{}", crate::tools::base64(&icon_png(&bytes)?)))
}

/// A picture as a list icon: a PNG at most 64 pixels on its longer side, its shape kept (D-199).
fn icon_png(bytes: &[u8]) -> crate::error::AppResult<Vec<u8>> {
    use crate::error::AppError;
    let picture = image::load_from_memory(bytes).map_err(|_| AppError::msg("That isn't a picture Digitify can read."))?;
    let small = if picture.width().max(picture.height()) > 64 { picture.thumbnail(64, 64) } else { picture };
    let mut png = Vec::new();
    small.to_rgba8().write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png).map_err(|e| AppError::msg(e.to_string()))?;
    Ok(png)
}

#[cfg(test)]
mod tests {
    use super::icon_png;

    fn png(width: u32, height: u32) -> Vec<u8> {
        let mut out = Vec::new();
        image::RgbaImage::from_pixel(width, height, image::Rgba([120, 80, 200, 255])).write_to(&mut std::io::Cursor::new(&mut out), image::ImageFormat::Png).unwrap();
        out
    }

    #[test]
    fn an_icon_of_ones_own_is_kept_small_in_its_shape() {
        let big = image::load_from_memory(&icon_png(&png(256, 128)).unwrap()).unwrap();
        assert_eq!((big.width(), big.height()), (64, 32));
        let small = image::load_from_memory(&icon_png(&png(32, 32)).unwrap()).unwrap();
        assert_eq!((small.width(), small.height()), (32, 32));
        assert!(icon_png(b"not a picture").is_err());
    }
}
