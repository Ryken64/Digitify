//! A connection to one Chromecast (D-202), on its own thread: TLS to port 8009, the Default Media
//! Receiver launched on it, the video loaded there, and its state read back every second and sent
//! to the interface as `cast-status`.

use std::io::{ErrorKind, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::sync::mpsc::{Receiver, TryRecvError};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};

use super::discover::Device;
use super::proto::{self, Message};

const CONNECTION: &str = "urn:x-cast:com.google.cast.tp.connection";
const HEARTBEAT: &str = "urn:x-cast:com.google.cast.tp.heartbeat";
const RECEIVER: &str = "urn:x-cast:com.google.cast.receiver";
const MEDIA: &str = "urn:x-cast:com.google.cast.media";
/// Google's Default Media Receiver, which plays a video from an address.
const DEFAULT_RECEIVER: &str = "CC1AD845";
const SENDER: &str = "sender-0";

/// What's playing on the Chromecast, as the interface shows it.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CastStatus {
    pub device: String,
    pub device_id: String,
    pub item_id: i64,
    pub part_id: Option<i64>,
    pub title: String,
    pub episode: Option<String>,
    /// The episode after this one, for Next episode.
    pub next: Option<i64>,
    pub next_label: Option<String>,
    /// connecting, buffering, playing, paused, ended, stopped or error.
    pub state: String,
    /// Where it is in the video, in seconds from its start.
    pub time: f64,
    pub duration: f64,
    pub volume: f64,
    pub muted: bool,
    /// Converted as it plays (seeking reloads it from there).
    pub converting: bool,
    pub message: Option<String>,
}

/// A video to play on it.
#[derive(Debug, Clone)]
pub struct Load {
    pub url: String,
    pub content_type: String,
    pub title: String,
    pub episode: Option<String>,
    pub item_id: i64,
    pub part_id: Option<i64>,
    pub next: Option<i64>,
    pub next_label: Option<String>,
    /// Where the Chromecast starts in what it's sent.
    pub current_time: f64,
    /// Where what it's sent starts in the video (converted from there on).
    pub offset: f64,
    pub duration: f64,
    pub converting: bool,
}

pub enum Command {
    Load(Box<Load>),
    Play,
    Pause,
    Seek(f64),
    Volume(f64),
    Mute(bool),
    Stop,
}

type Tls = native_tls::TlsStream<TcpStream>;

/// The Chromecast couldn't play what it was sent: most often it couldn't reach this computer.
fn cant_play() -> String {
    if cfg!(windows) {
        "The Chromecast couldn't play this video. It fetches it from this computer: if Windows asked whether Digitify may use the network, allow it (Windows Security › Firewall › Allow an app).".into()
    } else {
        "The Chromecast couldn't play this video. It fetches it from this computer: a firewall here must let it in.".into()
    }
}

struct Session {
    stream: Tls,
    app: AppHandle,
    status: Arc<Mutex<CastStatus>>,
    request: u64,
    /// The receiver app's channel and session, once it's running.
    transport: Option<String>,
    session: Option<String>,
    media_session: Option<i64>,
    pending: Option<Box<Load>>,
    offset: f64,
    /// Whether the receiver has been seen running, so its going away means it was closed.
    launched: bool,
}

fn status_of(status: &Arc<Mutex<CastStatus>>) -> std::sync::MutexGuard<'_, CastStatus> {
    status.lock().unwrap_or_else(|e| e.into_inner())
}

impl Session {
    fn send(&mut self, destination: &str, namespace: &str, payload: Value) -> std::io::Result<()> {
        let message = Message { source: SENDER.into(), destination: destination.into(), namespace: namespace.into(), payload: payload.to_string() };
        self.stream.write_all(&proto::encode(&message))?;
        self.stream.flush()
    }

    fn next_request(&mut self) -> u64 {
        self.request += 1;
        self.request
    }

    fn emit(&self) {
        let status = status_of(&self.status).clone();
        let _ = self.app.emit("cast-status", status);
    }

    fn set(&self, change: impl FnOnce(&mut CastStatus)) {
        change(&mut status_of(&self.status));
        self.emit();
    }

    fn media(&mut self, mut payload: Value) -> std::io::Result<()> {
        let (Some(transport), Some(media_session)) = (self.transport.clone(), self.media_session) else { return Ok(()) };
        payload["mediaSessionId"] = json!(media_session);
        payload["requestId"] = json!(self.next_request());
        self.send(&transport, MEDIA, payload)
    }

    fn load(&mut self, load: Box<Load>) -> std::io::Result<()> {
        let Some(transport) = self.transport.clone() else {
            self.pending = Some(load);
            return Ok(());
        };
        let Some(session) = self.session.clone() else { return Ok(()) };
        self.offset = load.offset;
        self.media_session = None;
        let mut media = json!({
            "contentId": load.url,
            "streamType": "BUFFERED",
            "contentType": load.content_type,
            "metadata": { "metadataType": 0, "title": load.title },
        });
        if let Some(episode) = &load.episode {
            media["metadata"]["subtitle"] = json!(episode);
        }
        if load.duration > 0.0 && !load.converting {
            media["duration"] = json!(load.duration);
        }
        let request = self.next_request();
        self.set(|s| {
            s.item_id = load.item_id;
            s.part_id = load.part_id;
            s.title = load.title.clone();
            s.episode = load.episode.clone();
            s.next = load.next;
            s.next_label = load.next_label.clone();
            s.duration = load.duration;
            s.time = load.offset + load.current_time;
            s.converting = load.converting;
            s.state = "buffering".into();
            s.message = None;
        });
        self.send(
            &transport,
            MEDIA,
            json!({ "type": "LOAD", "requestId": request, "sessionId": session, "media": media, "autoplay": true, "currentTime": load.current_time }),
        )
    }

    fn command(&mut self, command: Command) -> std::io::Result<bool> {
        match command {
            Command::Load(load) => self.load(load)?,
            Command::Play => self.media(json!({ "type": "PLAY" }))?,
            Command::Pause => self.media(json!({ "type": "PAUSE" }))?,
            Command::Seek(to) => {
                let at = (to - self.offset).max(0.0);
                self.media(json!({ "type": "SEEK", "currentTime": at }))?;
                self.set(|s| s.time = to);
            }
            Command::Volume(level) => {
                let request = self.next_request();
                self.send("receiver-0", RECEIVER, json!({ "type": "SET_VOLUME", "requestId": request, "volume": { "level": level.clamp(0.0, 1.0) } }))?;
            }
            Command::Mute(muted) => {
                let request = self.next_request();
                self.send("receiver-0", RECEIVER, json!({ "type": "SET_VOLUME", "requestId": request, "volume": { "muted": muted } }))?;
            }
            Command::Stop => {
                // Closes the receiver on the TV, as Stop casting does in Chrome.
                if let Some(session) = self.session.clone() {
                    let request = self.next_request();
                    let _ = self.send("receiver-0", RECEIVER, json!({ "type": "STOP", "requestId": request, "sessionId": session }));
                }
                self.set(|s| s.state = "stopped".into());
                return Ok(false);
            }
        }
        Ok(true)
    }

    /// Handles one message; false when the casting is over.
    fn receive(&mut self, message: Message) -> std::io::Result<bool> {
        let Ok(payload) = serde_json::from_str::<Value>(&message.payload) else { return Ok(true) };
        let kind = payload["type"].as_str().unwrap_or_default();
        match (message.namespace.as_str(), kind) {
            (HEARTBEAT, "PING") => self.send(&message.source, HEARTBEAT, json!({ "type": "PONG" }))?,
            (CONNECTION, "CLOSE") if Some(&message.source) == self.transport.as_ref() => {
                self.set(|s| s.state = "stopped".into());
                return Ok(false);
            }
            (RECEIVER, "RECEIVER_STATUS") => return self.receiver_status(&payload["status"]),
            (RECEIVER, "LAUNCH_ERROR") => {
                self.set(|s| {
                    s.state = "error".into();
                    s.message = Some("The Chromecast couldn't open its player.".into());
                });
                return Ok(false);
            }
            (MEDIA, "MEDIA_STATUS") => {
                if let Some(entry) = payload["status"].as_array().and_then(|list| list.first()) {
                    self.media_status(entry);
                }
            }
            (MEDIA, "LOAD_FAILED") => {
                self.set(|s| {
                    s.state = "error".into();
                    s.message = Some(cant_play());
                });
            }
            _ => {}
        }
        Ok(true)
    }

    fn receiver_status(&mut self, status: &Value) -> std::io::Result<bool> {
        let level = status["volume"]["level"].as_f64();
        let muted = status["volume"]["muted"].as_bool();
        {
            let mut s = status_of(&self.status);
            if let Some(level) = level {
                s.volume = level;
            }
            if let Some(muted) = muted {
                s.muted = muted;
            }
        }
        let app = status["applications"].as_array().and_then(|apps| apps.iter().find(|a| a["appId"] == DEFAULT_RECEIVER));
        match app {
            Some(app) => {
                self.launched = true;
                let transport = app["transportId"].as_str().map(str::to_string);
                let session = app["sessionId"].as_str().map(str::to_string);
                if transport.is_some() && transport != self.transport {
                    self.transport = transport.clone();
                    self.session = session;
                    let transport = transport.unwrap_or_default();
                    self.send(&transport, CONNECTION, json!({ "type": "CONNECT" }))?;
                    if let Some(load) = self.pending.take() {
                        self.load(load)?;
                    }
                }
            }
            // Someone else's app took the screen, or the TV's own remote closed it.
            None if self.launched => {
                self.set(|s| s.state = "stopped".into());
                return Ok(false);
            }
            None => {}
        }
        self.emit();
        Ok(true)
    }

    fn media_status(&mut self, entry: &Value) {
        if let Some(id) = entry["mediaSessionId"].as_i64() {
            self.media_session = Some(id);
        }
        let player = entry["playerState"].as_str().unwrap_or_default();
        let idle_reason = entry["idleReason"].as_str().unwrap_or_default();
        let time = entry["currentTime"].as_f64();
        let duration = entry["media"]["duration"].as_f64();
        let offset = self.offset;
        self.set(|s| {
            if let Some(time) = time {
                s.time = offset + time;
            }
            if let Some(duration) = duration.filter(|d| d.is_finite() && *d > 0.0 && !s.converting) {
                s.duration = duration;
            }
            match (player, idle_reason) {
                ("PLAYING", _) => s.state = "playing".into(),
                ("PAUSED", _) => s.state = "paused".into(),
                ("BUFFERING", _) => s.state = "buffering".into(),
                ("IDLE", "FINISHED") => s.state = "ended".into(),
                ("IDLE", "ERROR") => {
                    s.state = "error".into();
                    s.message = Some(cant_play());
                }
                _ => {}
            }
        });
    }
}

/// Connects to the device; the thread then runs until the casting stops.
pub fn connect(device: &Device) -> std::io::Result<Tls> {
    let address = SocketAddr::new(device.address, device.port);
    let tcp = TcpStream::connect_timeout(&address, Duration::from_secs(5))?;
    tcp.set_write_timeout(Some(Duration::from_secs(5)))?;
    // Chromecasts present a certificate of their own, signed by Google's device CA, for an
    // address rather than a name: there is no name to check it against (D-202).
    let connector = native_tls::TlsConnector::builder()
        .danger_accept_invalid_certs(true)
        .danger_accept_invalid_hostnames(true)
        .build()
        .map_err(std::io::Error::other)?;
    let stream = connector.connect(&device.address.to_string(), tcp).map_err(|e| std::io::Error::other(e.to_string()))?;
    stream.get_ref().set_read_timeout(Some(Duration::from_millis(200)))?;
    Ok(stream)
}

pub fn run(stream: Tls, app: AppHandle, status: Arc<Mutex<CastStatus>>, commands: Receiver<Command>) {
    let mut session = Session {
        stream,
        app,
        status,
        request: 0,
        transport: None,
        session: None,
        media_session: None,
        pending: None,
        offset: 0.0,
        launched: false,
    };
    if let Err(e) = session.go(&commands) {
        log::warn!("casting stopped: {e}");
        session.set(|s| {
            if !matches!(s.state.as_str(), "stopped" | "ended" | "error") {
                s.state = "error".into();
                s.message = Some("The connection to the Chromecast was lost.".into());
            }
        });
    }
}

impl Session {
    fn go(&mut self, commands: &Receiver<Command>) -> std::io::Result<()> {
        self.send("receiver-0", CONNECTION, json!({ "type": "CONNECT" }))?;
        let request = self.next_request();
        self.send("receiver-0", RECEIVER, json!({ "type": "LAUNCH", "appId": DEFAULT_RECEIVER, "requestId": request }))?;
        let started = Instant::now();
        let mut last_ping = Instant::now();
        let mut last_poll = Instant::now();
        let mut last_heard = Instant::now();
        let mut buffer = Vec::new();
        let mut chunk = [0u8; 16 * 1024];
        loop {
            loop {
                match commands.try_recv() {
                    Ok(command) => {
                        if !self.command(command)? {
                            return Ok(());
                        }
                    }
                    Err(TryRecvError::Empty) => break,
                    // Digitify is closing, or the casting was replaced.
                    Err(TryRecvError::Disconnected) => return Ok(()),
                }
            }
            if self.transport.is_none() && started.elapsed() > Duration::from_secs(20) {
                self.set(|s| {
                    s.state = "error".into();
                    s.message = Some("The Chromecast didn't answer.".into());
                });
                return Ok(());
            }
            if last_ping.elapsed() >= Duration::from_secs(5) {
                self.send("receiver-0", HEARTBEAT, json!({ "type": "PING" }))?;
                last_ping = Instant::now();
            }
            if last_poll.elapsed() >= Duration::from_secs(1) {
                last_poll = Instant::now();
                if self.media_session.is_some() {
                    self.media(json!({ "type": "GET_STATUS" }))?;
                }
            }
            if last_heard.elapsed() > Duration::from_secs(20) {
                return Err(std::io::Error::new(ErrorKind::TimedOut, "no answer for 20 seconds"));
            }
            match self.stream.read(&mut chunk) {
                Ok(0) => return Err(std::io::Error::new(ErrorKind::UnexpectedEof, "the Chromecast closed the connection")),
                Ok(n) => {
                    last_heard = Instant::now();
                    buffer.extend_from_slice(&chunk[..n]);
                    let messages = proto::take_frames(&mut buffer).map_err(|()| std::io::Error::new(ErrorKind::InvalidData, "not the Cast protocol"))?;
                    for message in messages {
                        if !self.receive(message)? {
                            return Ok(());
                        }
                    }
                }
                Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut | ErrorKind::Interrupted) => {}
                Err(e) => return Err(e),
            }
        }
    }
}
