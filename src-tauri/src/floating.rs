//! The floating music player (D-328) and the global shortcuts (D-329).
//!
//! The floating player is a second, small window over everything, games in a window or borderless
//! included (not over exclusive full screen: that needs hooking into the game, which anti-cheat
//! treats as cheating, so it isn't done). It never takes the focus from the window in front, so a
//! game keeps its keyboard. It holds no player of its own: the main window's music sends it what
//! plays and does what its buttons ask (`floating-music` and `floating-music-do` events).
//!
//! Global shortcuts are a set of their own, off until switched on in Settings › Keyboard; only
//! combinations with Ctrl, Alt or Win, since the system gives such a key to Digitify alone, the
//! game in front included. The plugin starts only then, so a system without them (Wayland with no
//! X11) never fails to open Digitify.

use std::collections::HashMap;
use std::str::FromStr;
use std::sync::atomic::{AtomicU32, AtomicU8, Ordering};
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::error::{AppError, AppResult};

/// The floating player's window.
pub const FLOATING: &str = "music";
/// The capsule's size, logical pixels, with the room for its shadow. Closed (D-333) it shows the
/// cover and the song; open, its controls and the song's bar below them too.
const WIDTH: f64 = 284.0;
const HEIGHT: f64 = 72.0;
const OPEN_HEIGHT: f64 = 134.0;
/// Its size in Settings (D-340), in percent of the sizes above: 100 as it came, up to 140.
static SIZE: AtomicU32 = AtomicU32::new(100);
/// Its controls: hidden, shown below the song, or shown above it (no room below on the screen).
const CLOSED: u8 = 0;
const OPEN_DOWN: u8 = 1;
const OPEN_UP: u8 = 2;
static CONTROLS: AtomicU8 = AtomicU8::new(CLOSED);

fn zoom() -> f64 {
    SIZE.load(Ordering::Relaxed) as f64 / 100.0
}
fn width() -> f64 {
    (WIDTH * zoom()).round()
}
fn height_of(open: bool) -> f64 {
    (if open { OPEN_HEIGHT } else { HEIGHT } * zoom()).round()
}
/// How much the capsule grows to show its controls.
fn grow() -> f64 {
    height_of(true) - height_of(false)
}
/// The window (D-346): the closed capsule with room above and below it to grow into, so showing the
/// controls never moves or resizes the window (which made the capsule jump for a moment when it
/// grew upward). Only the capsule's part takes the pointer; the room around it lets clicks through.
fn window_height() -> f64 {
    height_of(false) + 2.0 * grow()
}

/// Lets the pointer reach the window only where the capsule is (D-346), its controls as they are:
/// clicks elsewhere go to what's under it.
fn clip(window: &tauri::WebviewWindow) {
    let (top, height) = match CONTROLS.load(Ordering::Relaxed) {
        OPEN_DOWN => (grow(), height_of(true)),
        OPEN_UP => (0.0, height_of(true)),
        _ => (grow(), height_of(false)),
    };
    #[cfg(windows)]
    {
        use windows_sys::Win32::Graphics::Gdi::{CreateRectRgn, SetWindowRgn};
        let Ok(hwnd) = window.hwnd() else { return };
        let scale = window.scale_factor().unwrap_or(1.0);
        let px = |v: f64| (v * scale).round() as i32;
        // The window keeps the region it's given.
        unsafe {
            let region = CreateRectRgn(0, px(top), px(width()), px(top + height));
            SetWindowRgn(hwnd.0 as _, region, 1);
        }
    }
    #[cfg(target_os = "linux")]
    {
        let shown = window.clone();
        let _ = window.run_on_main_thread(move || {
            use gtk::prelude::*;
            let Some(gdk_window) = shown.gtk_window().ok().and_then(|w| w.window()) else { return };
            let area = gtk::cairo::RectangleInt::new(0, top as i32, width() as i32, height as i32);
            gdk_window.input_shape_combine_region(&gtk::cairo::Region::create_rectangle(&area), 0, 0);
        });
    }
}

/// Opens the floating player (at `x`, `y` if that's on a screen, else at the bottom right of the
/// main window's screen), its controls hidden, or closes it. Gives whether it's open.
#[tauri::command]
pub async fn music_float(app: AppHandle, open: bool, x: Option<f64>, y: Option<f64>) -> AppResult<bool> {
    if let Some(window) = app.get_webview_window(FLOATING) {
        if open {
            let _ = window.show();
            return Ok(true);
        }
        window.destroy().map_err(|e| AppError::msg(e.to_string()))?;
        return Ok(false);
    }
    if !open {
        return Ok(false);
    }
    let (x, y) = place(&app, x, y);
    CONTROLS.store(CLOSED, Ordering::Relaxed);
    let window = WebviewWindowBuilder::new(&app, FLOATING, WebviewUrl::App("index.html".into()))
        .title("Digitify music")
        .inner_size(width(), window_height())
        // `x`, `y` are the capsule's; the room above it goes above.
        .position(x, y - grow())
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        // Never the window in front: a click on it leaves the keyboard to the game.
        .focused(false)
        .focusable(false)
        .build()
        .map_err(|e| AppError::msg(format!("The floating player couldn't open: {e}")))?;
    let _ = window.set_always_on_top(true);
    clip(&window);
    Ok(true)
}

/// The floating player's controls shown or hidden (D-333): the capsule grows down to show them, or
/// up when the screen ends below it (D-335). The window has the room already (D-346): only the part
/// that takes the pointer changes. Gives whether they open upward (the capsule then grows from its foot).
#[tauri::command]
pub fn music_float_controls(app: AppHandle, open: bool) -> AppResult<bool> {
    let Some(window) = app.get_webview_window(FLOATING) else {
        return Ok(false);
    };
    let state = if open {
        let scale = window.scale_factor().unwrap_or(1.0);
        let at = window.outer_position().map_err(|e| AppError::msg(e.to_string()))?;
        // Room below the capsule on its screen, or they open upward.
        let capsule_top = at.y as f64 / scale + grow();
        let bottom = window.current_monitor().ok().flatten().map(|m| (m.work_area().position.y as f64 + m.work_area().size.height as f64) / scale);
        if bottom.is_some_and(|bottom| capsule_top + height_of(true) > bottom) {
            OPEN_UP
        } else {
            OPEN_DOWN
        }
    } else {
        CLOSED
    };
    CONTROLS.store(state, Ordering::Relaxed);
    clip(&window);
    Ok(state == OPEN_UP)
}

/// The floating player's size from Settings (D-340), in percent (100 to 140): kept for when it opens,
/// and an open one takes it at once, its controls open or closed as they were, keeping its capsule's
/// bottom right corner where it was (so it stays clear of the screen's edges).
#[tauri::command]
pub fn music_float_size(app: AppHandle, percent: u32) -> AppResult<()> {
    let percent = percent.clamp(100, 140);
    let before = SIZE.swap(percent, Ordering::Relaxed);
    if before == percent {
        return Ok(());
    }
    let Some(window) = app.get_webview_window(FLOATING) else {
        return Ok(());
    };
    let Ok(at) = window.outer_position() else {
        return Ok(());
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    // The closed capsule's bottom right corner in the window, at the size before and now: the room
    // above it and itself come to the open capsule's height.
    let corner = |percent: u32| {
        let z = percent as f64 / 100.0;
        ((WIDTH * z).round(), (OPEN_HEIGHT * z).round())
    };
    let (was_right, was_bottom) = corner(before);
    let (right, bottom) = corner(percent);
    window.set_size(tauri::LogicalSize::new(width(), window_height())).map_err(|e| AppError::msg(e.to_string()))?;
    let x = at.x + ((was_right - right) * scale).round() as i32;
    let y = at.y + ((was_bottom - bottom) * scale).round() as i32;
    let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
    clip(&window);
    Ok(())
}

/// Hides the floating player while it's set aside (Now playing open in Digitify, D-332) and shows it
/// again after, where it was; nothing when it isn't open.
#[tauri::command]
pub fn music_float_shown(app: AppHandle, shown: bool) {
    if let Some(window) = app.get_webview_window(FLOATING) {
        let _ = if shown { window.show() } else { window.hide() };
    }
}

/// Digitify's window back in front, from the floating player (D-328).
#[tauri::command]
pub fn app_show(app: AppHandle) {
    crate::tray::show_main(&app);
}

/// Where the floating player opens: where it was left, if that's still on a screen.
fn place(app: &AppHandle, x: Option<f64>, y: Option<f64>) -> (f64, f64) {
    let main = app.get_webview_window("main");
    let monitors = main.as_ref().and_then(|w| w.available_monitors().ok()).unwrap_or_default();
    if let (Some(x), Some(y)) = (x, y) {
        let seen = monitors.iter().any(|m| {
            let scale = m.scale_factor();
            let (left, top) = (m.position().x as f64 / scale, m.position().y as f64 / scale);
            let (width, screen_height) = (m.size().width as f64 / scale, m.size().height as f64 / scale);
            // Most of it on that screen.
            x >= left - WIDTH / 2.0 && x + WIDTH / 2.0 <= left + width && y >= top && y + HEIGHT / 2.0 <= top + screen_height
        });
        if seen {
            return (x, y);
        }
    }
    let monitor = main.as_ref().and_then(|w| w.current_monitor().ok().flatten()).or_else(|| monitors.into_iter().next());
    match monitor {
        Some(m) => {
            let scale = m.scale_factor();
            let area = m.work_area();
            let right = (area.position.x as f64 + area.size.width as f64) / scale;
            let bottom = (area.position.y as f64 + area.size.height as f64) / scale;
            (right - width() - 16.0, bottom - height_of(false) - 16.0)
        }
        None => (100.0, 100.0),
    }
}

/// The action of each global shortcut registered, by the shortcut's id.
#[derive(Default)]
pub struct GlobalShortcuts {
    actions: Mutex<HashMap<u32, String>>,
}

/// A key as Settings › Keyboard writes it ("Ctrl+Alt+ArrowRight", "Ctrl+Alt+,") as a system-wide
/// shortcut; None when it can't be one: no Ctrl, Alt or Win in it, or a key the system can't take.
pub fn global_shortcut(combo: &str) -> Option<Shortcut> {
    // The key is last; "+" itself can be one ("Ctrl+Alt++").
    let (mods, key) = match combo.strip_suffix("++") {
        Some(rest) => (rest, "+"),
        None => match combo.rsplit_once('+') {
            Some((mods, key)) => (mods, key),
            None => ("", combo),
        },
    };
    let mut parts = Vec::new();
    let mut held = false;
    for part in mods.split('+').filter(|p| !p.is_empty()) {
        parts.push(match part {
            "Ctrl" => "Control",
            "Alt" => "Alt",
            "Win" => "Super",
            "Shift" => "Shift",
            _ => return None,
        });
        held |= part != "Shift";
    }
    if !held {
        return None;
    }
    let key = match key {
        "," => "Comma",
        "." => "Period",
        "-" => "Minus",
        "=" | "+" => "Equal",
        ";" => "Semicolon",
        "/" => "Slash",
        "'" => "Quote",
        "`" => "Backquote",
        "[" => "BracketLeft",
        "]" => "BracketRight",
        "\\" => "Backslash",
        other => other,
    };
    parts.push(key);
    Shortcut::from_str(&parts.join("+")).ok()
}

/// Registers these global shortcuts (action, key) in place of the ones before; an empty list
/// switches them off. Gives the keys that couldn't be taken (another program has them, or the
/// key can't be global), for Settings to show.
#[tauri::command]
pub async fn global_shortcuts_set(app: AppHandle, shortcuts: Vec<(String, String)>) -> AppResult<Vec<String>> {
    if shortcuts.is_empty() && app.try_state::<tauri_plugin_global_shortcut::GlobalShortcut<tauri::Wry>>().is_none() {
        return Ok(Vec::new());
    }
    start_plugin(&app).await?;
    let global = app.global_shortcut();
    let state = app.state::<GlobalShortcuts>();
    let _ = global.unregister_all();
    state.actions.lock().map_err(|_| AppError::msg("global shortcuts are busy"))?.clear();
    let mut refused = Vec::new();
    for (action, combo) in shortcuts {
        let Some(shortcut) = global_shortcut(&combo) else {
            refused.push(combo);
            continue;
        };
        match global.register(shortcut) {
            Ok(()) => {
                if let Ok(mut actions) = state.actions.lock() {
                    actions.insert(shortcut.id(), action);
                }
            }
            Err(e) => {
                log::warn!("global shortcut {combo} not taken: {e}");
                refused.push(combo);
            }
        }
    }
    Ok(refused)
}

/// The plugin, started the first time global shortcuts are switched on, on the main thread (the
/// system sends the keys to the thread that asked for them).
async fn start_plugin(app: &AppHandle) -> AppResult<()> {
    if app.try_state::<tauri_plugin_global_shortcut::GlobalShortcut<tauri::Wry>>().is_some() {
        return Ok(());
    }
    let (tx, rx) = tokio::sync::oneshot::channel();
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let plugin = tauri_plugin_global_shortcut::Builder::new()
            .with_handler(|app, shortcut, event| {
                if event.state != ShortcutState::Pressed {
                    return;
                }
                let action = app.state::<GlobalShortcuts>().actions.lock().ok().and_then(|a| a.get(&shortcut.id()).cloned());
                if let Some(action) = action {
                    let _ = app.emit_to("main", "global-shortcut", action);
                }
            })
            .build();
        let _ = tx.send(handle.plugin(plugin).map_err(|e| e.to_string()));
    })
    .map_err(|e| AppError::msg(e.to_string()))?;
    match rx.await {
        Ok(Ok(())) => Ok(()),
        Ok(Err(e)) => {
            log::warn!("global shortcuts unavailable: {e}");
            Err(AppError::msg("Global shortcuts aren't available on this system (on Linux they need X11)."))
        }
        Err(_) => Err(AppError::msg("Global shortcuts couldn't start.")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri_plugin_global_shortcut::{Code, Modifiers};

    #[test]
    fn keys_as_global_shortcuts() {
        let key = |combo: &str| global_shortcut(combo).map(|s| (s.mods, s.key));
        assert_eq!(key("Ctrl+Alt+ArrowRight"), Some((Modifiers::CONTROL | Modifiers::ALT, Code::ArrowRight)));
        assert_eq!(key("Ctrl+Alt+P"), Some((Modifiers::CONTROL | Modifiers::ALT, Code::KeyP)));
        assert_eq!(key("Win+Shift+M"), Some((Modifiers::SUPER | Modifiers::SHIFT, Code::KeyM)));
        assert_eq!(key("Ctrl+Alt+,"), Some((Modifiers::CONTROL | Modifiers::ALT, Code::Comma)));
        assert_eq!(key("Ctrl+Alt++"), Some((Modifiers::CONTROL | Modifiers::ALT, Code::Equal)));
        assert_eq!(key("Alt+Space"), Some((Modifiers::ALT, Code::Space)));
        // A game's own keys: never global.
        assert_eq!(key("P"), None);
        assert_eq!(key("Shift+P"), None);
        assert_eq!(key("Space"), None);
        assert_eq!(key("Ctrl+Alt+Nonsense"), None);
    }
}
