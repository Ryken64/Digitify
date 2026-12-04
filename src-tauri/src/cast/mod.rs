//! Casting films, series and videos to a Chromecast (D-202): the devices found on the network,
//! the Cast connection to one, and the video served to it from this computer, converted as it plays
//! when the Chromecast can't play the file as it is. Subtitles stay on the computer.

mod discover;
mod proto;
mod serve;
mod session;

use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, State};

use crate::error::{AppError, AppResult};
use crate::library::blocking;
use crate::watch::{self, WatchTarget};
use crate::AppState;
pub use discover::Device;
use serve::Plan;
pub use session::CastStatus;
use session::{Command, Load};

struct Active {
    device: Device,
    commands: Sender<Command>,
    status: Arc<Mutex<CastStatus>>,
    /// The video's base address (shared with the thread, which withdraws it when the casting ends),
    /// and how it's sent.
    base: Arc<Mutex<String>>,
    plan: Plan,
    load: Load,
}

#[derive(Default)]
pub struct CastState {
    devices: Mutex<Vec<Device>>,
    active: Mutex<Option<Active>>,
}

fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

impl Active {
    fn alive(&self) -> bool {
        !matches!(lock(&self.status).state.as_str(), "stopped" | "error")
    }
}

/// The Chromecasts on the network (about three seconds of listening).
#[tauri::command]
pub async fn cast_devices(state: State<'_, CastState>) -> AppResult<Vec<Device>> {
    let devices = blocking(|| discover::find(Duration::from_secs(3))).await?;
    *lock(&state.devices) = devices.clone();
    Ok(devices)
}

/// Plays a film, or an episode (the next one to watch when `part` is empty), on a Chromecast: from
/// `start` (where the player was), else from where it stopped last time.
#[tauri::command]
pub async fn cast_start(
    app: AppHandle,
    state: State<'_, CastState>,
    device: String,
    id: i64,
    part: Option<i64>,
    start: Option<f64>,
) -> AppResult<WatchTarget> {
    let found = lock(&state.devices).iter().find(|d| d.id == device).cloned().ok_or_else(|| AppError::msg("That Chromecast is no longer on the network."))?;
    let library = app.state::<AppState>().library()?;
    let (target, path, probed) = blocking(move || {
        let (target, path) = watch::resolve(&library, id, part)?;
        let probed = serve::probe(&path)?;
        if let Plan::Convert { copy_video } = probed.plan {
            if !serve::can_convert(copy_video) {
                return Err(AppError::msg("The Chromecast can't play this video, and it can't be converted on this computer."));
            }
        }
        Ok((target, path, probed))
    })
    .await?;
    let base = serve::offer(&path, probed.plan.clone(), found.address)?;
    let converting = matches!(probed.plan, Plan::Convert { .. });
    let start = start.filter(|s| s.is_finite() && *s >= 0.0 && (probed.duration <= 0.0 || *s < probed.duration - 1.0)).unwrap_or(target.start);
    let load = Load {
        url: serve::url(&base, &probed.plan, start),
        content_type: match probed.plan {
            Plan::Direct { content_type } => content_type.to_string(),
            Plan::Convert { .. } => "video/mp4".into(),
        },
        title: target.title.clone(),
        episode: target.episode.clone(),
        item_id: target.item_id,
        part_id: target.part_id,
        next: target.next,
        next_label: target.next_label.clone(),
        current_time: if converting { 0.0 } else { start },
        offset: if converting { start } else { 0.0 },
        duration: probed.duration,
        converting,
    };

    {
        let mut active = lock(&state.active);
        // The same Chromecast, still connected: the next video goes on it (Next episode).
        if let Some(current) = active.as_mut().filter(|a| a.device.id == found.id && a.alive()) {
            *lock(&current.base) = base;
            current.plan = probed.plan;
            current.load = load.clone();
            let _ = current.commands.send(Command::Load(Box::new(load)));
            return Ok(target);
        }
        if let Some(old) = active.take() {
            let _ = old.commands.send(Command::Stop);
        }
    }
    let status = Arc::new(Mutex::new(CastStatus {
        device: found.name.clone(),
        device_id: found.id.clone(),
        item_id: target.item_id,
        part_id: target.part_id,
        title: target.title.clone(),
        episode: target.episode.clone(),
        next: target.next,
        next_label: target.next_label.clone(),
        state: "connecting".into(),
        time: start,
        duration: probed.duration,
        volume: 1.0,
        converting,
        ..CastStatus::default()
    }));
    let _ = app.emit("cast-status", lock(&status).clone());
    let connect_to = found.clone();
    let stream = blocking(move || {
        session::connect(&connect_to).map_err(|e| {
            log::warn!("cast: couldn't connect: {e}");
            AppError::msg("Couldn't connect to the Chromecast. Check that it's on, and on the same network as this computer.")
        })
    })
    .await;
    let stream = match stream {
        Ok(stream) => stream,
        Err(e) => {
            serve::withdraw(Some(&base));
            let _ = app.emit("cast-status", CastStatus { state: "stopped".into(), ..lock(&status).clone() });
            return Err(e);
        }
    };
    let (commands, receiver) = mpsc::channel();
    let _ = commands.send(Command::Load(Box::new(load.clone())));
    let thread_status = status.clone();
    let thread_app = app.clone();
    let base = Arc::new(Mutex::new(base));
    let thread_base = base.clone();
    std::thread::Builder::new().name("cast".into()).spawn(move || {
        session::run(stream, thread_app, thread_status, receiver);
        let base = lock(&thread_base).clone();
        serve::withdraw(Some(&base));
    })?;
    *lock(&state.active) = Some(Active { device: found, commands, status, base, plan: probed.plan, load });
    Ok(target)
}

/// Play, pause, seek (seconds), volume (0 to 1) or mute (1 or 0) on the Chromecast.
#[tauri::command]
pub fn cast_control(state: State<'_, CastState>, action: String, value: Option<f64>) -> AppResult<()> {
    let mut active = lock(&state.active);
    let Some(current) = active.as_mut().filter(|a| a.alive()) else { return Err(AppError::msg("Nothing is being cast.")) };
    let value = value.filter(|v| v.is_finite()).unwrap_or(0.0);
    let command = match action.as_str() {
        "play" => Command::Play,
        "pause" => Command::Pause,
        "volume" => Command::Volume(value),
        "mute" => Command::Mute(value != 0.0),
        "seek" => {
            let to = value.max(0.0);
            match current.plan {
                // A converted video is converted again from there.
                Plan::Convert { .. } => {
                    let mut load = current.load.clone();
                    load.url = serve::url(&lock(&current.base), &current.plan, to);
                    load.offset = to;
                    load.current_time = 0.0;
                    current.load = load.clone();
                    Command::Load(Box::new(load))
                }
                Plan::Direct { .. } => Command::Seek(to),
            }
        }
        _ => return Err(AppError::msg("Unknown cast action.")),
    };
    current.commands.send(command).map_err(|_| AppError::msg("The casting has stopped."))
}

/// What's being cast, if anything.
#[tauri::command]
pub fn cast_status(state: State<'_, CastState>) -> Option<CastStatus> {
    lock(&state.active).as_ref().filter(|a| a.alive()).map(|a| lock(&a.status).clone())
}

/// Stops casting: the Chromecast's player closes.
#[tauri::command]
pub fn cast_stop(state: State<'_, CastState>) {
    if let Some(old) = lock(&state.active).take() {
        let _ = old.commands.send(Command::Stop);
    }
}

/// When Digitify closes, the casting stops with it (the video is served from here).
pub fn shutdown(app: &AppHandle) {
    if let Some(state) = app.try_state::<CastState>() {
        if let Some(old) = lock(&state.active).take() {
            let _ = old.commands.send(Command::Stop);
            std::thread::sleep(Duration::from_millis(300));
        }
    }
    serve::withdraw(None);
}
