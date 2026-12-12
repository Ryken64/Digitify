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
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::error::{AppError, AppResult};

/// The floating player's window.
pub const FLOATING: &str = "music";
/// Its size, logical pixels: the capsule and the room for its shadow.
const WIDTH: f64 = 336.0;
const HEIGHT: f64 = 100.0;

/// Opens the floating player (at `x`, `y` if that's on a screen, else at the bottom right of the
/// main window's screen) or closes it. Gives whether it's open.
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
    let window = WebviewWindowBuilder::new(&app, FLOATING, WebviewUrl::App("index.html".into()))
        .title("Digitify music")
        .inner_size(WIDTH, HEIGHT)
        .position(x, y)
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
    Ok(true)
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
            let (width, height) = (m.size().width as f64 / scale, m.size().height as f64 / scale);
            // Most of it on that screen.
            x >= left - WIDTH / 2.0 && x + WIDTH / 2.0 <= left + width && y >= top && y + HEIGHT / 2.0 <= top + height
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
            (right - WIDTH - 16.0, bottom - HEIGHT - 16.0)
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
