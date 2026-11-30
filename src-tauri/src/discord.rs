//! Discord activity (D-186): what plays in Digitify, shown on the person's Discord profile for their
//! friends, as other apps do ("Listening to Digitify"). Off unless turned on in Settings.
//!
//! Digitify only talks to the Discord app on this same computer, through its local channel (a named
//! pipe on Windows, a socket on Linux; Discord's own "Rich Presence" protocol): Digitify itself goes
//! nowhere online, signs in to nothing and holds no token. The Discord app shows the activity with
//! the person's own account. Nothing happens when Discord isn't open, and the activity goes when
//! Digitify stops sending it (paused, turned off) or quits.

use std::io::{Read, Write};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::Deserialize;
use serde_json::{json, Value};

use crate::error::AppResult;

/// Digitify's application in Discord's developer portal: its public id (not a secret), which tells
/// Discord the activity is Digitify's (its name and logo). Tests point it elsewhere.
const CLIENT_ID: &str = "1576801721769000990";

/// The logo uploaded to that application as a Rich Presence asset, under this name.
const LOGO: &str = "digitify";

/// At most one update every two seconds (Discord allows five every twenty).
const MIN_GAP: Duration = Duration::from_secs(2);

fn client_id() -> Option<String> {
    std::env::var("DIGITIFY_DISCORD_CLIENT_ID")
        .ok()
        .filter(|id| !id.trim().is_empty())
        .or_else(|| (!CLIENT_ID.is_empty()).then(|| CLIENT_ID.to_string()))
}

/// What the app says is playing: listening (music) or watching (a video), with what to show.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Presence {
    /// `listening` or `watching`.
    pub kind: String,
    /// The first line (a song's or video's title); none when titles are hidden.
    pub details: Option<String>,
    /// The second line (by whom, which episode).
    pub state: Option<String>,
    /// When it started and when it ends (milliseconds since 1970), for Discord's time bar.
    pub start_ms: Option<i64>,
    pub end_ms: Option<i64>,
}

/// A text Discord takes: 2 to 128 characters, or none.
fn fit(text: Option<&str>) -> Option<String> {
    let text = text?.trim();
    if text.is_empty() {
        return None;
    }
    let mut out: String = text.chars().take(128).collect();
    if out.chars().count() < 2 {
        out.push(' ');
    }
    Some(out)
}

/// The activity Discord is sent for a presence.
pub fn activity(presence: &Presence) -> Value {
    let mut activity = json!({
        // 2: Listening to, 3: Watching.
        "type": if presence.kind == "watching" { 3 } else { 2 },
        "assets": { "large_image": LOGO, "large_text": "Digitify" },
        "instance": false,
    });
    if let Some(details) = fit(presence.details.as_deref()) {
        activity["details"] = json!(details);
    }
    if let Some(state) = fit(presence.state.as_deref()) {
        activity["state"] = json!(state);
    }
    if presence.start_ms.is_some() || presence.end_ms.is_some() {
        let mut stamps = json!({});
        if let Some(start) = presence.start_ms {
            stamps["start"] = json!(start);
        }
        if let Some(end) = presence.end_ms {
            stamps["end"] = json!(end);
        }
        activity["timestamps"] = stamps;
    }
    activity
}

// ---------------------------------------------------------------------------------------------
// The local channel: frames of an opcode, a length and JSON (Discord's IPC).

const OP_HANDSHAKE: u32 = 0;
const OP_FRAME: u32 = 1;
const OP_CLOSE: u32 = 2;

pub fn write_frame(out: &mut impl Write, op: u32, payload: &Value) -> std::io::Result<()> {
    let body = serde_json::to_vec(payload)?;
    let mut frame = Vec::with_capacity(8 + body.len());
    frame.extend_from_slice(&op.to_le_bytes());
    frame.extend_from_slice(&(body.len() as u32).to_le_bytes());
    frame.extend_from_slice(&body);
    out.write_all(&frame)?;
    out.flush()
}

pub fn read_frame(input: &mut impl Read) -> std::io::Result<(u32, Value)> {
    let mut head = [0u8; 8];
    input.read_exact(&mut head)?;
    let op = u32::from_le_bytes([head[0], head[1], head[2], head[3]]);
    let len = u32::from_le_bytes([head[4], head[5], head[6], head[7]]) as usize;
    if len > 1 << 20 {
        return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, "frame too large"));
    }
    let mut body = vec![0u8; len];
    input.read_exact(&mut body)?;
    Ok((op, serde_json::from_slice(&body).unwrap_or(Value::Null)))
}

trait Channel: Read + Write + Send {}
impl<T: Read + Write + Send> Channel for T {}

/// Where the Discord app listens: `discord-ipc-0` to `-9`, as a pipe on Windows or a socket on
/// Linux (also where Flatpak and Snap Discord keep theirs).
fn candidates() -> Vec<String> {
    if let Ok(path) = std::env::var("DIGITIFY_DISCORD_PIPE") {
        return vec![path];
    }
    let mut out = Vec::new();
    #[cfg(windows)]
    for n in 0..10 {
        out.push(format!(r"\\.\pipe\discord-ipc-{n}"));
    }
    #[cfg(not(windows))]
    {
        let mut dirs: Vec<String> = ["XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"].iter().filter_map(|v| std::env::var(v).ok()).collect();
        dirs.push("/tmp".into());
        for dir in dirs {
            for sub in ["", "app/com.discordapp.Discord/", "snap.discord/", ".flatpak/com.discordapp.Discord/xdg-run/"] {
                for n in 0..10 {
                    out.push(format!("{}/{sub}discord-ipc-{n}", dir.trim_end_matches('/')));
                }
            }
        }
    }
    out
}

fn open(path: &str) -> Option<Box<dyn Channel>> {
    #[cfg(windows)]
    {
        std::fs::OpenOptions::new().read(true).write(true).open(path).ok().map(|f| Box::new(f) as Box<dyn Channel>)
    }
    #[cfg(not(windows))]
    {
        let stream = std::os::unix::net::UnixStream::connect(path).ok()?;
        let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
        let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));
        Some(Box::new(stream))
    }
}

/// Opens the Discord app's channel and says who's talking; none when Discord isn't open.
fn connect(id: &str) -> Option<Box<dyn Channel>> {
    for path in candidates() {
        let Some(mut channel) = open(&path) else { continue };
        if write_frame(&mut channel, OP_HANDSHAKE, &json!({ "v": 1, "client_id": id })).is_err() {
            continue;
        }
        // Discord answers READY, or closes it (a wrong id).
        match read_frame(&mut channel) {
            Ok((OP_FRAME, _)) => return Some(channel),
            _ => continue,
        }
    }
    None
}

/// One request: the activity set, or cleared with none.
fn request(nonce: u64, presence: Option<&Presence>) -> Value {
    let mut args = json!({ "pid": std::process::id() });
    if let Some(presence) = presence {
        args["activity"] = activity(presence);
    }
    json!({ "cmd": "SET_ACTIVITY", "args": args, "nonce": nonce.to_string() })
}

fn send(channel: &mut Box<dyn Channel>, nonce: u64, presence: Option<&Presence>) -> std::io::Result<()> {
    write_frame(channel, OP_FRAME, &request(nonce, presence))?;
    let (op, answer) = read_frame(channel)?;
    if op == OP_CLOSE {
        return Err(std::io::Error::new(std::io::ErrorKind::ConnectionAborted, "closed by Discord"));
    }
    // Discord says when it won't take an activity (and why); otherwise it echoes what it shows.
    if answer["evt"] == "ERROR" {
        let why = answer["data"]["message"].as_str().unwrap_or("refused").to_string();
        trace(&format!("Discord refused it: {why}"));
        return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, why));
    }
    trace(&format!("Discord took it: {}", if answer["data"].is_null() { "cleared".to_string() } else { answer["data"]["type"].to_string() }));
    Ok(())
}

/// The worker: keeps the channel, sends the latest activity (at most every two seconds), and opens
/// the channel again when Discord comes back.
fn run(updates: Receiver<Option<Presence>>) {
    let mut channel: Option<Box<dyn Channel>> = None;
    let mut sent: Option<Option<Presence>> = None;
    let mut last: Option<Instant> = None;
    let mut nonce = 0u64;
    while let Ok(mut next) = updates.recv() {
        trace(&format!("update: {}", next.as_ref().map(|p| p.kind.as_str()).unwrap_or("clear")));
        // Only the latest counts, after the gap.
        if let Some(wait) = last.map(|at| MIN_GAP.saturating_sub(at.elapsed())).filter(|w| !w.is_zero()) {
            std::thread::sleep(wait);
        }
        while let Ok(later) = updates.try_recv() {
            next = later;
        }
        if sent.as_ref() == Some(&next) {
            continue;
        }
        let Some(id) = client_id() else { continue };
        if channel.is_none() && next.is_none() {
            // Nothing to clear: Discord dropped it with the channel.
            sent = Some(None);
            continue;
        }
        // Twice at most: a channel Discord closed (it restarted) is opened again once.
        for _ in 0..2 {
            if channel.is_none() {
                channel = connect(&id);
            }
            let Some(open) = channel.as_mut() else {
                trace("Discord isn't open");
                break;
            };
            nonce += 1;
            last = Some(Instant::now());
            match send(open, nonce, next.as_ref()) {
                Ok(()) => {
                    sent = Some(next.clone());
                    break;
                }
                Err(error) => {
                    trace(&format!("send failed: {error}"));
                    channel = None;
                    sent = None;
                }
            }
        }
    }
}

/// For tests: what the worker does, in the file DIGITIFY_DISCORD_LOG names.
fn trace(line: &str) {
    if let Ok(path) = std::env::var("DIGITIFY_DISCORD_LOG") {
        if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
            let _ = writeln!(file, "{line}");
        }
    }
}

fn worker() -> &'static Mutex<Sender<Option<Presence>>> {
    static WORKER: OnceLock<Mutex<Sender<Option<Presence>>>> = OnceLock::new();
    WORKER.get_or_init(|| {
        let (tx, rx) = channel();
        std::thread::Builder::new().name("discord".into()).spawn(move || run(rx)).expect("discord thread");
        Mutex::new(tx)
    })
}

/// Whether this build can show an activity on Discord (it carries Digitify's application id).
#[tauri::command]
pub fn discord_available() -> bool {
    client_id().is_some()
}

/// The activity to show, or none to clear it.
#[tauri::command]
pub fn discord_presence(presence: Option<Presence>) -> AppResult<()> {
    if client_id().is_none() {
        return Ok(());
    }
    let _ = worker().lock().map(|tx| tx.send(presence));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    /// Against a stand-in Discord on DIGITIFY_DISCORD_PIPE (run by hand: `--ignored`).
    #[test]
    #[ignore]
    fn talks_to_a_stand_in() {
        let mut channel = connect("1234567890").expect("connects");
        let song = Presence { kind: "listening".into(), details: Some("Probe".into()), state: None, start_ms: None, end_ms: None };
        send(&mut channel, 1, Some(&song)).expect("sends");
    }

    #[test]
    fn frames_go_both_ways() {
        let mut buffer = Vec::new();
        write_frame(&mut buffer, OP_HANDSHAKE, &json!({ "v": 1, "client_id": "123" })).unwrap();
        assert_eq!(&buffer[..4], &0u32.to_le_bytes());
        assert_eq!(u32::from_le_bytes(buffer[4..8].try_into().unwrap()) as usize, buffer.len() - 8);
        let (op, body) = read_frame(&mut Cursor::new(buffer)).unwrap();
        assert_eq!((op, body["client_id"].as_str()), (0, Some("123")));
    }

    #[test]
    fn activities_fit_discord() {
        let song = Presence { kind: "listening".into(), details: Some("A".into()), state: Some("by Someone".into()), start_ms: Some(1000), end_ms: Some(5000) };
        let a = activity(&song);
        assert_eq!(a["type"], 2);
        // At least two characters, at most 128.
        assert_eq!(a["details"], "A ");
        assert_eq!(a["timestamps"]["end"], 5000);
        let long = Presence { kind: "watching".into(), details: Some("x".repeat(300)), state: None, start_ms: None, end_ms: None };
        let a = activity(&long);
        assert_eq!(a["type"], 3);
        assert_eq!(a["details"].as_str().unwrap().chars().count(), 128);
        assert!(a.get("state").is_none() && a.get("timestamps").is_none());
        // Titles hidden: only the kind, Digitify's name and logo.
        let hidden = Presence { kind: "listening".into(), details: None, state: None, start_ms: None, end_ms: None };
        assert!(activity(&hidden).get("details").is_none());
        // Cleared: no activity at all.
        assert!(request(1, None)["args"].get("activity").is_none());
        assert_eq!(request(2, Some(&song))["cmd"], "SET_ACTIVITY");
    }
}
