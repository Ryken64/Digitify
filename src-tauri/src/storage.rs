//! The computer's storage, for Downloads & imports (D-218): each disk's size and free space, the one
//! holding the library (where imports and downloads go), whether it's running out of room, and how
//! much of each disk is Digitify's: the media copied into the library, the files left where they
//! are, the covers and thumbnails, the catalog and its backups.

use std::path::Path;

use serde::Serialize;
use sysinfo::{DiskKind, Disks};
use tauri::State;

use crate::error::AppResult;
use crate::AppState;

const GB: u64 = 1024 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskView {
    /// What it's called, with where it is: "Windows (C:)", "System (/)".
    pub label: String,
    pub mount: String,
    /// "ssd", "hdd" or "unknown".
    pub kind: &'static str,
    pub removable: bool,
    pub total: u64,
    pub available: u64,
    /// The library (and so imports and downloads) is on it.
    pub library: bool,
    /// Little room left: under 10 GB, or under 5% and 50 GB.
    pub low: bool,
}

/// What Digitify takes on one disk.
#[derive(Debug, Default, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageView {
    pub mount: String,
    /// Media copied into the library.
    pub library: u64,
    /// Files left where they are (imported without copying, watched folders).
    pub linked: u64,
    /// Covers, thumbnails and previews.
    pub artwork: u64,
    /// The catalog.
    pub database: u64,
    pub backups: u64,
}

/// File systems that aren't disks one keeps things on (Linux).
const NOT_DISKS: &[&str] = &["tmpfs", "devtmpfs", "squashfs", "overlay", "proc", "sysfs", "efivarfs", "ramfs", "autofs", "nsfs", "cgroup", "cgroup2", "fuse.snapfuse", "fuse.portal", "fuse.gvfsd-fuse"];
/// Places under which a mount is the system's own, not a disk (Linux, WSL).
const NOT_PLACES: &[&str] = &["/snap/", "/dev", "/sys", "/proc", "/boot", "/usr/lib/wsl", "/mnt/wsl", "/run/user", "/var/lib/docker", "/init"];

fn disks() -> Vec<DiskView> {
    let list = Disks::new_with_refreshed_list();
    let mut views: Vec<DiskView> = Vec::new();
    for disk in list.list() {
        let mount = disk.mount_point().to_string_lossy().to_string();
        let system = disk.file_system().to_string_lossy().to_ascii_lowercase();
        if disk.total_space() == 0 || NOT_DISKS.contains(&system.as_str()) || (cfg!(unix) && mount != "/" && NOT_PLACES.iter().any(|p| mount.starts_with(p))) {
            continue;
        }
        // The same disk mounted twice (bind mounts) shows once, at its shortest place.
        let name = disk.name().to_string_lossy().to_string();
        if let Some(same) = views.iter_mut().find(|v| v.total == disk.total_space() && v.available == disk.available_space() && cfg!(unix)) {
            if mount.len() < same.mount.len() {
                same.mount = mount.clone();
                same.label = label(&name, &mount, disk.is_removable());
            }
            continue;
        }
        let (total, available) = (disk.total_space(), disk.available_space());
        views.push(DiskView {
            label: label(&name, &mount, disk.is_removable()),
            mount,
            kind: match disk.kind() {
                DiskKind::SSD => "ssd",
                DiskKind::HDD => "hdd",
                _ => "unknown",
            },
            removable: disk.is_removable(),
            total,
            available,
            library: false,
            low: available < 10 * GB || (available.saturating_mul(20) < total && available < 50 * GB),
        });
    }
    views.sort_by(|a, b| a.mount.to_lowercase().cmp(&b.mount.to_lowercase()));
    views
}

fn label(name: &str, mount: &str, removable: bool) -> String {
    if cfg!(windows) {
        let letter = mount.trim_end_matches(['\\', '/']);
        let name = if name.trim().is_empty() { if removable { "USB drive" } else { "Local disk" } } else { name.trim() };
        format!("{name} ({letter})")
    } else if mount == "/" {
        "System (/)".to_string()
    } else {
        let last = Path::new(mount).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| mount.to_string());
        format!("{last} ({mount})")
    }
}

/// The text a path is compared by: on Windows, without case and with its own slashes.
fn comparable(path: &str) -> String {
    if cfg!(windows) {
        path.replace('/', "\\").to_lowercase()
    } else {
        path.to_string()
    }
}

/// The disk a path is on: the one mounted at the longest start of it.
fn disk_of(mounts: &[String], path: &str) -> Option<usize> {
    let path = comparable(path);
    let separator = if cfg!(windows) { '\\' } else { '/' };
    mounts
        .iter()
        .enumerate()
        .filter(|(_, mount)| path.starts_with(mount.as_str()) && (mount.ends_with(separator) || path.len() == mount.len() || path[mount.len()..].starts_with(separator)))
        .max_by_key(|(_, mount)| mount.len())
        .map(|(i, _)| i)
}

fn size_of_folder(folder: &Path) -> u64 {
    walkdir::WalkDir::new(folder).into_iter().filter_map(Result::ok).filter(|e| e.file_type().is_file()).filter_map(|e| e.metadata().ok()).map(|m| m.len()).sum()
}

/// The disks, the library's marked.
#[tauri::command]
pub async fn storage_disks(state: State<'_, AppState>) -> AppResult<Vec<DiskView>> {
    let root = state.library().ok().map(|library| library.folder.root.to_string_lossy().to_string());
    crate::library::blocking(move || {
        let mut views = disks();
        let mounts: Vec<String> = views.iter().map(|v| comparable(&v.mount)).collect();
        if let Some(at) = root.as_deref().and_then(|root| disk_of(&mounts, root)) {
            views[at].library = true;
        }
        Ok(views)
    })
    .await
}

/// What Digitify takes on each disk it's on (counting covers and backups takes a moment).
#[tauri::command]
pub async fn storage_usage(state: State<'_, AppState>) -> AppResult<Vec<UsageView>> {
    let library = state.library()?;
    crate::library::blocking(move || {
        let views = disks();
        let mounts: Vec<String> = views.iter().map(|v| comparable(&v.mount)).collect();
        let mut usage: Vec<UsageView> = views.iter().map(|v| UsageView { mount: v.mount.clone(), ..Default::default() }).collect();
        let files: Vec<(String, String, i64)> = library.db.with(|conn| {
            let mut stmt = conn.prepare("SELECT path, storage, coalesce(size, 0) FROM files WHERE status != 'missing'")?;
            let rows = stmt.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?.collect::<Result<_, _>>()?;
            Ok(rows)
        })?;
        for (path, storage, size) in files {
            let full = library.folder.resolve(&path, &storage);
            if let Some(at) = disk_of(&mounts, &full.to_string_lossy()) {
                let size = size.max(0) as u64;
                if storage == "managed" {
                    usage[at].library += size;
                } else {
                    usage[at].linked += size;
                }
            }
        }
        let root = &library.folder.root;
        if let Some(at) = disk_of(&mounts, &root.to_string_lossy()) {
            usage[at].artwork = size_of_folder(&root.join("cache"));
            usage[at].backups = size_of_folder(&library.folder.backups_dir());
            let db = library.folder.db_path();
            usage[at].database = ["", "-wal", "-shm"].iter().filter_map(|end| std::fs::metadata(format!("{}{end}", db.display())).ok()).map(|m| m.len()).sum();
        }
        Ok(usage.into_iter().filter(|u| u.library + u.linked + u.artwork + u.database + u.backups > 0).collect())
    })
    .await
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_path_is_on_the_disk_mounted_at_the_longest_start_of_it() {
        if cfg!(windows) {
            let mounts = vec![super::comparable("C:\\"), super::comparable("D:\\")];
            assert_eq!(super::disk_of(&mounts, "C:\\Users\\me\\Digitify Library"), Some(0));
            assert_eq!(super::disk_of(&mounts, "d:/Films/a.mkv"), Some(1));
            assert_eq!(super::disk_of(&mounts, "E:\\x"), None);
        } else {
            let mounts = vec!["/".to_string(), "/media/usb".to_string(), "/home".to_string()];
            assert_eq!(super::disk_of(&mounts, "/media/usb/Films/a.mkv"), Some(1));
            assert_eq!(super::disk_of(&mounts, "/media/usb2/a.mkv"), Some(0), "not a start of a folder's name");
            assert_eq!(super::disk_of(&mounts, "/home/me/Digitify Library"), Some(2));
        }
    }
}
