//! Whether Digitify is the program in front (D-395). A controller reaches every program at once, so with
//! a game (or anything else) in front, what it presses isn't Digitify's: the page only listens to it
//! while this says so. Asked of Windows itself several times a second, since the page isn't always told
//! when another program's window takes its place; on Linux the window says it.

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, Emitter};

static FRONT: AtomicBool = AtomicBool::new(true);

fn set(app: &AppHandle, now: bool) {
    if FRONT.swap(now, Ordering::Relaxed) != now {
        let _ = app.emit("in-front", now);
    }
}

#[tauri::command]
pub fn in_front() -> bool {
    FRONT.load(Ordering::Relaxed)
}

/// Whether the window in front is one of Digitify's own; none while Windows goes from one to another.
#[cfg(windows)]
fn ours_in_front() -> Option<bool> {
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
    let mut process = 0u32;
    // SAFETY: plain Win32 calls; the id is written before it's read.
    unsafe {
        let window = GetForegroundWindow();
        if window.is_null() {
            return None;
        }
        GetWindowThreadProcessId(window, &mut process);
    }
    Some(process == std::process::id())
}

#[cfg(windows)]
pub fn watch(app: AppHandle) {
    std::thread::spawn(move || loop {
        if let Some(now) = ours_in_front() {
            set(&app, now);
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    });
}

#[cfg(not(windows))]
pub fn watch(_app: AppHandle) {}

/// A window of Digitify's was given the keyboard, or lost it (Linux).
pub fn focused(app: &AppHandle, now: bool) {
    #[cfg(not(windows))]
    set(app, now || tauri::Manager::webview_windows(app).values().any(|window| window.is_focused().unwrap_or(false)));
    #[cfg(windows)]
    let _ = (app, now);
}
