//! Crossfade (D-266): the end of one song and the start of the next sound together for a few
//! seconds (Settings › Sound). The queue's own mpv (D-020) goes on to the next song at once and
//! rises from silence; a second, short-lived mpv plays the rest of the song that's ending and falls
//! to silence. The queue, the controls and the media keys stay with the queue's player throughout.
//!
//! The fades use mpv's `volume-gain`, apart from the volume the app shows and remembers, so the
//! volume slider never moves during a crossfade and a change to it mid-fade still applies. An mpv
//! without `volume-gain` (older than 0.38, as some Linux systems have) starts the next song at full
//! volume while the ending one still falls. Equal-power curves, so the two together keep the level.

use std::process::Child;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use serde_json::{json, Value};
use tauri::{AppHandle, Manager, State};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt};

use crate::error::{AppError, AppResult};
use crate::player;

/// The quietest a fade goes, in dB: silence, for the ear.
const FLOOR_DB: f64 = -60.0;
const STEP: Duration = Duration::from_millis(50);

static NEXT_PIPE: AtomicU32 = AtomicU32::new(1);

struct Fade {
    child: Arc<Mutex<Child>>,
    stop: Arc<AtomicBool>,
    started: std::time::Instant,
}

/// The crossfade under way, if any.
#[derive(Default)]
pub struct CrossfadeState {
    fade: Mutex<Option<Fade>>,
}

/// An amplitude (0 to 1) as mpv's `volume-gain` in dB.
fn gain_db(amplitude: f64) -> f64 {
    if amplitude <= 0.001 {
        FLOOR_DB
    } else {
        (20.0 * amplitude.log10()).max(FLOOR_DB)
    }
}

/// The ending song's and the next song's amplitudes at `t` (0 to 1) through the crossfade.
fn curves(t: f64) -> (f64, f64) {
    let t = t.clamp(0.0, 1.0) * std::f64::consts::FRAC_PI_2;
    (t.cos(), t.sin())
}

/// Whether this mpv has `volume-gain`.
fn has_gain() -> bool {
    static KNOWN: OnceLock<bool> = OnceLock::new();
    *KNOWN.get_or_init(|| {
        player::mpv_path()
            .ok()
            .and_then(|mpv| crate::tools::host_command(mpv).arg("--list-options").output().ok())
            .is_some_and(|out| String::from_utf8_lossy(&out.stdout).contains("--volume-gain"))
    })
}

/// Learns, away from the UI, whether this mpv has `volume-gain`, before the first crossfade.
pub fn warm() {
    std::thread::spawn(has_gain);
}

/// Ends the crossfade under way at once: the ending song stops, the next one at full volume.
pub fn cancel(app: &AppHandle) {
    let Some(state) = app.try_state::<CrossfadeState>() else { return };
    let Some(fade) = state.fade.lock().ok().and_then(|mut guard| guard.take()) else { return };
    fade.stop.store(true, Ordering::Relaxed);
    if let Ok(mut child) = fade.child.lock() {
        let _ = child.kill();
        let _ = child.wait();
    }
    if has_gain() {
        crate::music::send_main(app, json!({ "command": ["set_property", "volume-gain", 0] }));
    }
    let _ = tauri::Emitter::emit(app, "music-crossfade", Value::Null);
}

/// Asks the second player where it is until it answers with a time: it has the song loaded.
async fn loaded<R, W>(lines: &mut tokio::io::Lines<tokio::io::BufReader<R>>, writer: &mut W) -> bool
where
    R: tokio::io::AsyncRead + Unpin,
    W: tokio::io::AsyncWrite + Unpin,
{
    let deadline = std::time::Instant::now() + Duration::from_millis(1500);
    while std::time::Instant::now() < deadline {
        if writer.write_all(b"{\"command\":[\"get_property\",\"time-pos\"],\"request_id\":7}
").await.is_err() {
            return false;
        }
        let until = tokio::time::Instant::now() + Duration::from_millis(120);
        loop {
            match tokio::time::timeout_at(until, lines.next_line()).await {
                Ok(Ok(Some(line))) => {
                    let Ok(answer) = serde_json::from_str::<Value>(&line) else { continue };
                    if answer.get("request_id").and_then(Value::as_i64) == Some(7) {
                        if answer.get("data").is_some_and(Value::is_number) {
                            return true;
                        }
                        break;
                    }
                }
                Ok(_) => return false,
                Err(_) => break,
            }
        }
        tokio::time::sleep(Duration::from_millis(40)).await;
    }
    false
}

/// Starts a crossfade: `path` (the song playing, at `from` seconds) goes on in a second player,
/// falling silent over `seconds`, while the queue's player moves to the next song and rises.
#[tauri::command]
pub async fn music_crossfade(app: AppHandle, state: State<'_, CrossfadeState>, path: String, from: f64, seconds: f64, volume: f64, muted: bool) -> AppResult<()> {
    let seconds = seconds.clamp(1.0, 12.0);
    let asked = std::time::Instant::now();
    // One just started is the one asked for (the next song's time arrives after it does).
    if state.fade.lock().ok().and_then(|guard| guard.as_ref().map(|fade| fade.started.elapsed())).is_some_and(|age| age < Duration::from_millis(1500)) {
        return Ok(());
    }
    let gain = tauri::async_runtime::spawn_blocking(has_gain).await.unwrap_or(false);
    cancel(&app);
    let pipe = player::ipc_name("crossfade", NEXT_PIPE.fetch_add(1, Ordering::Relaxed));
    let mut command = crate::tools::host_command(player::mpv_path()?);
    command.args([
        "--no-config".to_string(),
        format!("--input-ipc-server={pipe}"),
        "--no-video".into(),
        "--audio-display=no".into(),
        "--force-window=no".into(),
        "--idle=no".into(),
        // Loaded and waiting, so it starts the moment the queue's player moves on: no gap (D-273).
        "--pause=yes".into(),
        format!("--start={from:.3}"),
        format!("--length={:.3}", seconds + 3.0),
        format!("--volume={}", volume.clamp(0.0, 100.0).round()),
        format!("--mute={}", if muted { "yes" } else { "no" }),
        "--input-default-bindings=no".into(),
        "--load-scripts=no".into(),
        "--ytdl=no".into(),
        "--terminal=no".into(),
    ]);
    if cfg!(windows) {
        command.arg("--media-controls=no");
    }
    let child = command.arg(&path).spawn().map_err(|e| AppError::msg(format!("could not start mpv: {e}")))?;
    log::info!("crossfade over {seconds} s, from {from:.1} s (volume-gain: {gain})");
    let child = Arc::new(Mutex::new(child));
    let stop = Arc::new(AtomicBool::new(false));
    *state.fade.lock().map_err(|_| AppError::msg("music state is unavailable"))? = Some(Fade { child: child.clone(), stop: stop.clone(), started: std::time::Instant::now() });

    let client = match player::connect(&pipe).await {
        Ok(client) => client,
        Err(error) => {
            cancel(&app);
            return Err(error);
        }
    };
    let (reader, mut writer) = tokio::io::split(client);
    let mut lines = tokio::io::BufReader::new(reader).lines();
    if !loaded(&mut lines, &mut writer).await {
        // The song stays as it is, playing to its end.
        cancel(&app);
        return Err(AppError::msg("the crossfade's second player didn't start"));
    }
    // Where the queue's player is now, then on from there; the queue's player moves on as it starts.
    let at = from + asked.elapsed().as_secs_f64();
    let start = format!("{}
{}
", json!({ "command": ["seek", at, "absolute+exact"] }), json!({ "command": ["set_property", "pause", false] }));
    if writer.write_all(start.as_bytes()).await.is_err() {
        cancel(&app);
        return Err(AppError::msg("the crossfade's second player didn't start"));
    }
    tokio::time::sleep(Duration::from_millis(60)).await;
    // The next song, from silence.
    if gain {
        crate::music::send_main(&app, json!({ "command": ["set_property", "volume-gain", FLOOR_DB] }));
    }
    crate::music::send_main(&app, json!({ "command": ["playlist-next", "force"] }));
    // For the players' transition (D-273): the song ending, over how long.
    let _ = tauri::Emitter::emit(&app, "music-crossfade", json!({ "path": path, "seconds": seconds }));
    // What mpv answers is read and dropped, so its pipe never fills.
    tauri::async_runtime::spawn(async move { while let Ok(Some(_)) = lines.next_line().await {} });
    let volume = volume.clamp(0.0, 100.0);
    tauri::async_runtime::spawn(async move {
        let steps = (seconds / STEP.as_secs_f64()).ceil() as u32;
        for step in 0..=steps {
            if stop.load(Ordering::Relaxed) {
                return;
            }
            let (ending, next) = curves(step as f64 / steps as f64);
            // The ending song by its own gain, or (without one) by its volume, which mpv makes cubic.
            let line = if gain {
                json!({ "command": ["set_property", "volume-gain", gain_db(ending)] })
            } else {
                json!({ "command": ["set_property", "volume", volume * ending.cbrt()] })
            };
            if writer.write_all(format!("{line}\n").as_bytes()).await.is_err() {
                break;
            }
            if gain {
                crate::music::send_main(&app, json!({ "command": ["set_property", "volume-gain", gain_db(next)] }));
            }
            tokio::time::sleep(STEP).await;
        }
        if gain {
            crate::music::send_main(&app, json!({ "command": ["set_property", "volume-gain", 0] }));
        }
        // The ending song is over; its player goes.
        if let Some(state) = app.try_state::<CrossfadeState>() {
            if let Ok(mut guard) = state.fade.lock() {
                if guard.as_ref().is_some_and(|fade| Arc::ptr_eq(&fade.stop, &stop)) {
                    *guard = None;
                }
            }
        }
        let _ = tauri::Emitter::emit(&app, "music-crossfade", Value::Null);
        let _ = writer.write_all(b"{\"command\":[\"quit\"]}\n").await;
        tokio::time::sleep(Duration::from_millis(500)).await;
        if let Ok(mut child) = child.lock() {
            let _ = child.kill();
            let _ = child.wait();
        }
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_two_songs_keep_the_level_between_them() {
        assert_eq!(curves(0.0), (1.0, 0.0));
        let (ending, next) = curves(1.0);
        assert!(ending.abs() < 1e-9 && (next - 1.0).abs() < 1e-9);
        for i in 0..=10 {
            let (a, b) = curves(i as f64 / 10.0);
            assert!((a * a + b * b - 1.0).abs() < 1e-9, "equal power at {i}");
        }
    }

    #[test]
    fn gains_run_from_silence_to_full() {
        assert_eq!(gain_db(0.0), FLOOR_DB);
        assert_eq!(gain_db(1.0), 0.0);
        assert!((gain_db(0.5) + 6.02).abs() < 0.01);
    }
}
