//! What's coming in, measured (D-218): the bytes downloaded since Digitify started, for the
//! Downloads & imports page's speed; and the download speed limit chosen there, kept by every
//! download: a direct one waits as it reads, and yt-dlp is told its share of it as it starts.

use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::State;

use crate::online::OnlineState;

/// Bytes downloaded since Digitify started (links' files, by yt-dlp or directly).
static DOWNLOADED: AtomicU64 = AtomicU64::new(0);
/// The most bytes a second downloads may take together; 0 is no limit.
static LIMIT: AtomicU64 = AtomicU64::new(0);
/// Downloads running now, which share the limit.
static ACTIVE: AtomicUsize = AtomicUsize::new(0);
/// What a direct download may still take before it waits: (when it was last filled, bytes).
static BUCKET: Mutex<Option<(Instant, f64)>> = Mutex::new(None);

/// Counts bytes downloaded.
pub fn downloaded(bytes: u64) {
    DOWNLOADED.fetch_add(bytes, Ordering::Relaxed);
}

/// Counts bytes a direct download read, then waits as long as the limit asks.
pub fn took(bytes: u64) {
    downloaded(bytes);
    let limit = LIMIT.load(Ordering::Relaxed);
    if limit == 0 {
        return;
    }
    let wait = {
        let mut bucket = BUCKET.lock().unwrap_or_else(|e| e.into_inner());
        let now = Instant::now();
        // Filled at the limit's pace, never holding more than a quarter of a second's worth: a
        // download starting (or going on) doesn't rush past the limit.
        let most = (limit as f64 / 4.0).max(64.0 * 1024.0);
        let (last, room) = bucket.get_or_insert((now, most));
        *room = (*room + now.duration_since(*last).as_secs_f64() * limit as f64).min(most);
        *last = now;
        *room -= bytes as f64;
        if *room < 0.0 {
            Duration::from_secs_f64(-*room / limit as f64)
        } else {
            Duration::ZERO
        }
    };
    if !wait.is_zero() {
        std::thread::sleep(wait.min(Duration::from_secs(2)));
    }
}

/// A download running: it shares the limit with the others until it ends.
pub struct Running;

impl Running {
    pub fn start() -> Self {
        ACTIVE.fetch_add(1, Ordering::Relaxed);
        Running
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        ACTIVE.fetch_sub(1, Ordering::Relaxed);
    }
}

/// The bytes a second one yt-dlp download may take: its share of the limit, as it starts.
pub fn share() -> Option<u64> {
    let limit = LIMIT.load(Ordering::Relaxed);
    (limit > 0).then(|| (limit / ACTIVE.load(Ordering::Relaxed).max(1) as u64).max(16 * 1024))
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferStats {
    /// Bytes downloaded since Digitify started; the page reads it every second for the speed.
    pub downloaded: u64,
    /// The speed limit, in bytes a second (0: none).
    pub limit: u64,
    /// Downloads paused.
    pub paused: bool,
}

#[tauri::command]
pub fn transfers_stats(online: State<'_, OnlineState>) -> TransferStats {
    TransferStats { downloaded: DOWNLOADED.load(Ordering::Relaxed), limit: LIMIT.load(Ordering::Relaxed), paused: online.paused() }
}

/// Sets the speed limit (from the preference, at start and when it changes).
#[tauri::command]
pub fn transfers_set_limit(bytes_per_second: u64) {
    LIMIT.store(bytes_per_second, Ordering::Relaxed);
    *BUCKET.lock().unwrap_or_else(|e| e.into_inner()) = None;
}

#[cfg(test)]
mod tests {
    use std::time::Instant;

    #[test]
    fn the_limit_holds_a_direct_download_back() {
        super::transfers_set_limit(400 * 1024);
        let start = Instant::now();
        // A quarter of a second's worth goes at once; the rest waits.
        for _ in 0..30 {
            super::took(20 * 1024);
        }
        let took = start.elapsed().as_secs_f64();
        super::transfers_set_limit(0);
        assert!(took > 1.1 && took < 1.8, "600 KB at 400 KB/s after a quarter second's worth: {took}s");
        let start = Instant::now();
        for _ in 0..30 {
            super::took(20 * 1024);
        }
        assert!(start.elapsed().as_secs_f64() < 0.1, "no limit, no waiting");
    }
}

// ---------------------------------------------------------------------------------------------
// Other work coming in (D-272): downloads that aren't a link's or an import's, such as LaunchBox's
// database, shown in Downloads & imports' Coming in with how far along they are.

/// One piece of work coming in.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub title: String,
    /// What it's doing now ("Downloading", "Indexing the games").
    pub detail: String,
    /// How far along, 0 to 1, when known.
    pub fraction: Option<f64>,
}

static TASKS: Mutex<Vec<Task>> = Mutex::new(Vec::new());

fn tasks_changed(app: &tauri::AppHandle) {
    let list = TASKS.lock().map(|t| t.clone()).unwrap_or_default();
    let _ = tauri::Emitter::emit(app, "transfers-tasks", list);
}

/// Starts or updates a piece of work, and tells the app.
pub fn task(app: &tauri::AppHandle, id: &str, title: &str, detail: &str, fraction: Option<f64>) {
    if let Ok(mut tasks) = TASKS.lock() {
        let entry = Task { id: id.into(), title: title.into(), detail: detail.into(), fraction };
        match tasks.iter_mut().find(|t| t.id == id) {
            Some(existing) => *existing = entry,
            None => tasks.push(entry),
        }
    }
    tasks_changed(app);
}

/// A piece of work done (or given up).
pub fn task_done(app: &tauri::AppHandle, id: &str) {
    if let Ok(mut tasks) = TASKS.lock() {
        tasks.retain(|t| t.id != id);
    }
    tasks_changed(app);
}

/// The work coming in now, besides links and imports.
#[tauri::command]
pub fn transfers_tasks() -> Vec<Task> {
    TASKS.lock().map(|t| t.clone()).unwrap_or_default()
}
