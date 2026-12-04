//! The video a Chromecast plays, served to it over the network (D-202). It fetches the video
//! itself, from an address on this computer: the file as it is when the Chromecast can play it,
//! else converted by FFmpeg as it plays (H.264 and AAC in fragmented MP4).
//!
//! The server answers only the Chromecast being cast to, only at an address with a random part
//! made for this video, and only for that one video; it serves nothing else of the computer.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::net::{IpAddr, TcpListener};
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::sync::{Arc, Mutex, OnceLock};

use serde_json::Value;

use crate::error::{AppError, AppResult};
use crate::tools;

/// How a video goes to the Chromecast.
#[derive(Debug, Clone, PartialEq)]
pub enum Plan {
    /// As it is (the Chromecast plays it).
    Direct { content_type: &'static str },
    /// Through FFmpeg; the video stream copied when the Chromecast plays it, else encoded.
    Convert { copy_video: bool },
}

/// What ffprobe says of the video, and how it'll be sent.
#[derive(Debug, Clone)]
pub struct Probed {
    pub plan: Plan,
    pub duration: f64,
}

/// Chromecasts (all of them, the first included) play H.264 up to 1080p in 8-bit 4:2:0, AAC and
/// MP3 in MP4, and VP8 or VP9 with Opus or Vorbis in WebM.
pub fn decide(path: &Path, probe: &Value) -> Probed {
    let streams = probe["streams"].as_array().cloned().unwrap_or_default();
    let video = streams.iter().find(|s| s["codec_type"] == "video" && s["disposition"]["attached_pic"] != 1);
    let audio = streams.iter().find(|s| s["codec_type"] == "audio");
    let duration = probe["format"]["duration"].as_str().and_then(|d| d.parse::<f64>().ok()).filter(|d| d.is_finite()).unwrap_or(0.0);
    let codec = |s: Option<&Value>| s.and_then(|s| s["codec_name"].as_str()).unwrap_or_default().to_string();
    let (video_codec, audio_codec) = (codec(video), codec(audio));
    let height = video.and_then(|v| v["height"].as_u64()).unwrap_or(0);
    let pixels = video.and_then(|v| v["pix_fmt"].as_str()).unwrap_or_default();
    let extension = path.extension().and_then(|e| e.to_str()).unwrap_or_default().to_ascii_lowercase();
    let h264_ok = video_codec == "h264" && matches!(pixels, "yuv420p" | "yuvj420p") && height > 0 && height <= 1080;
    let mp4 = matches!(extension.as_str(), "mp4" | "m4v" | "mov");
    let webm = extension == "webm";
    let plan = if mp4 && h264_ok && (audio.is_none() || matches!(audio_codec.as_str(), "aac" | "mp3")) {
        Plan::Direct { content_type: "video/mp4" }
    } else if webm
        && (video_codec == "vp8" || (video_codec == "vp9" && height <= 1080 && pixels == "yuv420p"))
        && (audio.is_none() || matches!(audio_codec.as_str(), "opus" | "vorbis"))
    {
        Plan::Direct { content_type: "video/webm" }
    } else {
        Plan::Convert { copy_video: h264_ok }
    };
    Probed { plan, duration }
}

pub fn probe(path: &Path) -> AppResult<Probed> {
    let ffprobe = tools::find("ffprobe").ok_or_else(|| AppError::msg("FFmpeg is missing, so the video can't be read."))?;
    let output = tools::command(&ffprobe)
        .args(["-v", "error", "-print_format", "json", "-show_format", "-show_streams"])
        .arg(path)
        .output()?;
    if !output.status.success() {
        return Err(AppError::msg("This video can't be read."));
    }
    let probe: Value = serde_json::from_slice(&output.stdout).map_err(|_| AppError::msg("This video can't be read."))?;
    Ok(decide(path, &probe))
}

/// An H.264 encoder: the graphics card's when there's one, else in software.
struct Encoder {
    name: &'static str,
    args: &'static [&'static str],
    pixels: &'static str,
}

const ENCODERS: &[Encoder] = &[
    #[cfg(target_os = "linux")]
    Encoder { name: "libx264", args: &["-preset", "veryfast", "-crf", "21", "-profile:v", "high"], pixels: "yuv420p" },
    Encoder { name: "h264_nvenc", args: &["-preset", "p4", "-rc", "vbr", "-cq", "23", "-b:v", "8M", "-maxrate", "12M", "-bufsize", "16M", "-profile:v", "high"], pixels: "yuv420p" },
    Encoder { name: "h264_amf", args: &["-quality", "speed", "-rc", "vbr_peak", "-b:v", "8M", "-maxrate", "12M"], pixels: "nv12" },
    Encoder { name: "h264_qsv", args: &["-preset", "veryfast", "-b:v", "8M", "-maxrate", "12M"], pixels: "nv12" },
    #[cfg(windows)]
    Encoder { name: "h264_mf", args: &["-b:v", "8M", "-rate_control", "u_vbr"], pixels: "nv12" },
    Encoder { name: "libopenh264", args: &["-b:v", "8M", "-maxrate", "12M"], pixels: "yuv420p" },
];

/// The first encoder that works here: tried on a short black clip, once per run.
fn encoder() -> Option<&'static Encoder> {
    static FOUND: OnceLock<Option<usize>> = OnceLock::new();
    let index = *FOUND.get_or_init(|| {
        let ffmpeg = tools::find("ffmpeg")?;
        ENCODERS.iter().position(|encoder| {
            let works = tools::command(&ffmpeg)
                .args(["-hide_banner", "-v", "error", "-nostdin", "-f", "lavfi", "-i", "color=c=black:s=640x360:r=24:d=0.5"])
                .args(["-pix_fmt", encoder.pixels, "-c:v", encoder.name])
                .args(encoder.args)
                .args(["-f", "null", "-"])
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status()
                .is_ok_and(|s| s.success());
            log::info!("cast: H.264 encoder {} {}", encoder.name, if works { "works" } else { "isn't available" });
            works
        })
    });
    index.map(|i| &ENCODERS[i])
}

/// Whether the video can be sent at all: copied, or with an encoder that works here.
pub fn can_convert(copy_video: bool) -> bool {
    copy_video || encoder().is_some()
}

/// FFmpeg's arguments for a converted stream from `start` seconds in.
fn convert_args(path: &Path, start: f64, copy_video: bool) -> Option<Vec<String>> {
    let mut args: Vec<String> = ["-hide_banner", "-v", "error", "-nostdin"].iter().map(|s| s.to_string()).collect();
    if start > 0.0 {
        args.extend(["-ss".into(), format!("{start:.3}")]);
    }
    args.extend(["-i".into(), path.to_string_lossy().into_owned()]);
    args.extend(["-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn"].iter().map(|s| s.to_string()));
    if copy_video {
        args.extend(["-c:v".into(), "copy".into()]);
    } else {
        let encoder = encoder()?;
        // At most 1080 lines, even width, in the pixels the encoder takes; a keyframe every 2 s.
        args.extend(["-vf".into(), format!("scale=-2:'min(1080,ih)',format={}", encoder.pixels)]);
        args.extend(["-c:v".into(), encoder.name.into()]);
        args.extend(encoder.args.iter().map(|s| s.to_string()));
        args.extend(["-g".into(), "48".into()]);
    }
    args.extend(
        ["-c:a", "aac", "-ac", "2", "-b:a", "192k", "-max_muxing_queue_size", "1024", "-movflags", "frag_keyframe+empty_moov+default_base_moof", "-f", "mp4", "pipe:1"]
            .iter()
            .map(|s| s.to_string()),
    );
    Some(args)
}

/// The video being served.
struct Served {
    token: String,
    path: PathBuf,
    plan: Plan,
    /// The Chromecast's address: no one else is answered.
    device: IpAddr,
    /// The FFmpeg converting it now: one at a time.
    live: Option<Child>,
}

struct Server {
    port: u16,
    served: Arc<Mutex<Option<Served>>>,
}

static SERVER: Mutex<Option<Server>> = Mutex::new(None);

fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

/// A fresh random part for the video's address.
fn token() -> String {
    use std::hash::{BuildHasher, Hasher};
    let part = |salt: u64| {
        let mut hasher = std::collections::hash_map::RandomState::new().build_hasher();
        hasher.write_u64(salt);
        hasher.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
        hasher.finish()
    };
    format!("{:016x}{:016x}", part(1), part(2))
}

/// The address this computer has toward the Chromecast (the network card that reaches it).
fn local_address(device: IpAddr) -> AppResult<IpAddr> {
    let socket = std::net::UdpSocket::bind((if device.is_ipv4() { "0.0.0.0" } else { "::" }, 0))?;
    socket.connect((device, 8009))?;
    Ok(socket.local_addr()?.ip())
}

/// Serves `path` to the Chromecast at `device` from now on (the previous video no longer); its
/// base address, to which `url` adds what's asked for.
pub fn offer(path: &Path, plan: Plan, device: IpAddr) -> AppResult<String> {
    let mut server = lock(&SERVER);
    if server.is_none() {
        *server = Some(start()?);
    }
    let server = server.as_ref().expect("started above");
    let token = token();
    let mut served = lock(&server.served);
    if let Some(mut old) = served.take() {
        stop_child(&mut old.live);
    }
    *served = Some(Served { token: token.clone(), path: path.to_path_buf(), plan, device, live: None });
    let host = local_address(device)?;
    let host = match host {
        IpAddr::V6(v6) => format!("[{v6}]"),
        IpAddr::V4(v4) => v4.to_string(),
    };
    Ok(format!("http://{host}:{}/cast/{token}", server.port))
}

/// The address of the video as it is, or converted from `start` seconds in.
pub fn url(base: &str, plan: &Plan, start: f64) -> String {
    match plan {
        Plan::Direct { .. } => format!("{base}/file"),
        Plan::Convert { .. } => format!("{base}/live/{}", (start.max(0.0) * 1000.0).round() as u64),
    }
}

/// Nothing is served any more, and the conversion stops; with `only`, only if that address (from
/// `offer`) is still the one served, so a casting that ends doesn't take away the next one's video.
pub fn withdraw(only: Option<&str>) {
    if let Some(server) = lock(&SERVER).as_ref() {
        let mut served = lock(&server.served);
        if only.is_some_and(|base| !served.as_ref().is_some_and(|s| base.ends_with(&format!("/cast/{}", s.token)))) {
            return;
        }
        if let Some(mut old) = served.take() {
            stop_child(&mut old.live);
        }
    }
}

fn stop_child(child: &mut Option<Child>) {
    if let Some(mut child) = child.take() {
        let _ = child.kill();
        let _ = child.wait();
    }
}

/// On every network card, on a port the system picks: the Chromecast is another device. Windows
/// asks once whether Digitify may be reached on the network; on Private networks is enough.
fn start() -> AppResult<Server> {
    let listener = TcpListener::bind(("0.0.0.0", 0))?;
    let port = listener.local_addr()?.port();
    let server = tiny_http::Server::from_listener(listener, None).map_err(|e| AppError::msg(format!("Couldn't start serving the video: {e}")))?;
    let served: Arc<Mutex<Option<Served>>> = Arc::default();
    let shared = served.clone();
    std::thread::Builder::new().name("cast-server".into()).spawn(move || {
        for request in server.incoming_requests() {
            let shared = shared.clone();
            let _ = std::thread::Builder::new().name("cast-request".into()).spawn(move || answer(request, &shared));
        }
    })?;
    log::info!("cast: serving on port {port}");
    Ok(Server { port, served })
}

/// What a request asks for, from its path: the file, or the conversion from a time (in ms).
#[derive(Debug, PartialEq)]
enum Wanted {
    File,
    Live(f64),
}

fn wanted(url: &str, token: &str) -> Option<Wanted> {
    let rest = url.split('?').next()?.strip_prefix("/cast/")?.strip_prefix(token)?;
    match rest {
        "/file" => Some(Wanted::File),
        _ => rest.strip_prefix("/live/")?.parse::<u64>().ok().map(|ms| Wanted::Live(ms as f64 / 1000.0)),
    }
}

/// A byte range ("bytes=a-b", "bytes=a-" or "bytes=-n") within a file of `size` bytes.
fn range(header: &str, size: u64) -> Option<(u64, u64)> {
    let spec = header.trim().strip_prefix("bytes=")?.split(',').next()?.trim();
    let (from, to) = spec.split_once('-')?;
    let (start, end) = match (from.trim(), to.trim()) {
        ("", n) => {
            let n: u64 = n.parse().ok()?;
            (size.saturating_sub(n), size.checked_sub(1)?)
        }
        (a, "") => (a.parse().ok()?, size.checked_sub(1)?),
        (a, b) => (a.parse().ok()?, b.parse::<u64>().ok()?.min(size.checked_sub(1)?)),
    };
    (start <= end && end < size).then_some((start, end))
}

fn header(name: &str, value: &str) -> tiny_http::Header {
    tiny_http::Header::from_bytes(name.as_bytes(), value.as_bytes()).expect("valid header")
}

fn plain(request: tiny_http::Request, status: u16) {
    let _ = request.respond(tiny_http::Response::empty(status));
}

fn answer(request: tiny_http::Request, shared: &Arc<Mutex<Option<Served>>>) {
    if !matches!(request.method(), tiny_http::Method::Get | tiny_http::Method::Head) {
        return plain(request, 405);
    }
    let from = request.remote_addr().map(|a| a.ip());
    let (path, plan, what) = {
        let served = lock(shared);
        let Some(served) = served.as_ref() else { return plain(request, 404) };
        // Only the Chromecast (an IPv4 address may arrive written as IPv6).
        let from_device = from.is_some_and(|ip| match ip {
            IpAddr::V6(v6) => v6.to_ipv4_mapped().map(IpAddr::V4) == Some(served.device) || ip == served.device,
            ip => ip == served.device,
        });
        if !from_device {
            return plain(request, 403);
        }
        let Some(what) = wanted(request.url(), &served.token) else { return plain(request, 404) };
        (served.path.clone(), served.plan.clone(), what)
    };
    let cors = header("Access-Control-Allow-Origin", "*");
    match (what, plan) {
        (Wanted::File, Plan::Direct { content_type }) => {
            let Ok(mut file) = File::open(&path) else { return plain(request, 404) };
            let size = file.metadata().map(|m| m.len()).unwrap_or(0);
            let asked = request.headers().iter().find(|h| h.field.equiv("Range")).map(|h| h.value.as_str().to_string());
            let common = [header("Content-Type", content_type), header("Accept-Ranges", "bytes"), cors];
            match asked {
                Some(asked) => {
                    let Some((start, end)) = range(&asked, size) else {
                        let response = tiny_http::Response::empty(416).with_header(header("Content-Range", &format!("bytes */{size}")));
                        let _ = request.respond(response);
                        return;
                    };
                    if file.seek(SeekFrom::Start(start)).is_err() {
                        return plain(request, 500);
                    }
                    let len = end - start + 1;
                    let mut headers = common.to_vec();
                    headers.push(header("Content-Range", &format!("bytes {start}-{end}/{size}")));
                    let _ = request.respond(tiny_http::Response::new(206.into(), headers, file.take(len), Some(len as usize), None));
                }
                None => {
                    let _ = request.respond(tiny_http::Response::new(200.into(), common.to_vec(), file, Some(size as usize), None));
                }
            }
        }
        (Wanted::Live(start), Plan::Convert { copy_video }) => {
            if *request.method() == tiny_http::Method::Head {
                let _ = request.respond(tiny_http::Response::empty(200).with_header(header("Content-Type", "video/mp4")).with_header(cors));
                return;
            }
            let Some(args) = convert_args(&path, start, copy_video) else { return plain(request, 500) };
            let Some(ffmpeg) = tools::find("ffmpeg") else { return plain(request, 500) };
            let child = tools::command(&ffmpeg).args(&args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn();
            let Ok(mut child) = child else { return plain(request, 500) };
            let Some(stdout) = child.stdout.take() else { return plain(request, 500) };
            let id = child.id();
            // A new conversion (a seek, another video) replaces the one before.
            {
                let mut served = lock(shared);
                match served.as_mut() {
                    Some(served) => {
                        stop_child(&mut served.live);
                        served.live = Some(child);
                    }
                    None => {
                        let _ = child.kill();
                        return plain(request, 404);
                    }
                }
            }
            let headers = vec![header("Content-Type", "video/mp4"), cors];
            let _ = request.respond(tiny_http::Response::new(200.into(), headers, stdout, None, None));
            // The Chromecast stopped reading (or the video ended): its conversion ends with it.
            let mut served = lock(shared);
            if let Some(served) = served.as_mut() {
                if served.live.as_ref().is_some_and(|c| c.id() == id) {
                    stop_child(&mut served.live);
                }
            }
        }
        _ => plain(request, 404),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn probe(video: &str, pixels: &str, height: u64, audio: Option<&str>) -> Value {
        let mut streams = vec![json!({ "codec_type": "video", "codec_name": video, "pix_fmt": pixels, "height": height, "disposition": { "attached_pic": 0 } })];
        if let Some(audio) = audio {
            streams.push(json!({ "codec_type": "audio", "codec_name": audio }));
        }
        json!({ "streams": streams, "format": { "duration": "5400.5" } })
    }

    #[test]
    fn what_a_chromecast_plays_goes_as_it_is_and_the_rest_is_converted() {
        let mp4 = Path::new("film.mp4");
        let mkv = Path::new("film.mkv");
        let webm = Path::new("clip.webm");
        let direct = decide(mp4, &probe("h264", "yuv420p", 1080, Some("aac")));
        assert_eq!(direct.plan, Plan::Direct { content_type: "video/mp4" });
        assert_eq!(direct.duration, 5400.5);
        assert_eq!(decide(webm, &probe("vp9", "yuv420p", 720, Some("opus"))).plan, Plan::Direct { content_type: "video/webm" });
        // H.264 in Matroska, or with AC-3 sound: the picture is copied, the sound made AAC.
        assert_eq!(decide(mkv, &probe("h264", "yuv420p", 1080, Some("aac"))).plan, Plan::Convert { copy_video: true });
        assert_eq!(decide(mp4, &probe("h264", "yuv420p", 720, Some("ac3"))).plan, Plan::Convert { copy_video: true });
        // HEVC, 10-bit or 4K: encoded again.
        assert_eq!(decide(mkv, &probe("hevc", "yuv420p10le", 2160, Some("eac3"))).plan, Plan::Convert { copy_video: false });
        assert_eq!(decide(mp4, &probe("h264", "yuv420p10le", 1080, Some("aac"))).plan, Plan::Convert { copy_video: false });
        assert_eq!(decide(mp4, &probe("h264", "yuv420p", 2160, Some("aac"))).plan, Plan::Convert { copy_video: false });
    }

    #[test]
    fn only_this_videos_address_is_answered() {
        let token = "0123456789abcdef0123456789abcdef";
        assert_eq!(wanted(&format!("/cast/{token}/file"), token), Some(Wanted::File));
        assert_eq!(wanted(&format!("/cast/{token}/live/90500"), token), Some(Wanted::Live(90.5)));
        assert_eq!(wanted(&format!("/cast/{token}/live/x"), token), None);
        assert_eq!(wanted("/cast/ffff/file", token), None);
        assert_eq!(wanted(&format!("/cast/{token}/../etc"), token), None);
        assert_eq!(wanted("/", token), None);
    }

    #[test]
    fn byte_ranges_are_read_as_browsers_send_them() {
        assert_eq!(range("bytes=0-", 1000), Some((0, 999)));
        assert_eq!(range("bytes=100-199", 1000), Some((100, 199)));
        assert_eq!(range("bytes=900-5000", 1000), Some((900, 999)));
        assert_eq!(range("bytes=-100", 1000), Some((900, 999)));
        assert_eq!(range("bytes=1000-", 1000), None);
        assert_eq!(range("items=0-1", 1000), None);
    }

    /// The server end to end, with this computer standing in for the Chromecast: the file in parts,
    /// and a conversion that comes out as fragmented MP4. Skipped where there's no FFmpeg.
    #[test]
    fn the_video_is_served_whole_in_parts_and_converted() {
        let Some(ffmpeg) = tools::find("ffmpeg") else { return };
        let dir = std::env::temp_dir().join(format!("digitify-cast-{}", token()));
        std::fs::create_dir_all(&dir).unwrap();
        let clip = dir.join("clip.mkv");
        let made = tools::command(&ffmpeg)
            .args(["-hide_banner", "-v", "error", "-nostdin", "-f", "lavfi", "-i", "testsrc=s=320x240:r=24:d=4", "-f", "lavfi", "-i", "sine=d=4"])
            .args(["-c:v", "mpeg4", "-c:a", "mp2", "-shortest"])
            .arg(&clip)
            .status()
            .unwrap();
        assert!(made.success());
        let size = std::fs::metadata(&clip).unwrap().len();
        let device: IpAddr = "127.0.0.1".parse().unwrap();

        let base = offer(&clip, Plan::Direct { content_type: "video/mp4" }, device).unwrap();
        let part = ureq::get(&format!("{base}/file")).set("Range", "bytes=10-109").call().unwrap();
        assert_eq!(part.status(), 206);
        assert_eq!(part.header("Content-Range"), Some(format!("bytes 10-109/{size}").as_str()));
        let mut bytes = Vec::new();
        part.into_reader().read_to_end(&mut bytes).unwrap();
        assert_eq!(bytes, std::fs::read(&clip).unwrap()[10..110]);
        assert!(ureq::get(&format!("{base}/live/0")).call().is_err(), "a direct video isn't converted");
        assert!(ureq::get(&base.replace("/cast/", "/cast/0")).call().is_err());

        let probed = super::probe(&clip).unwrap();
        assert_eq!(probed.plan, Plan::Convert { copy_video: false });
        assert!((probed.duration - 4.0).abs() < 0.2);
        if can_convert(false) {
            let base = offer(&clip, probed.plan.clone(), device).unwrap();
            let live = ureq::get(&url(&base, &probed.plan, 1.0)).call().unwrap();
            assert_eq!(live.header("Content-Type"), Some("video/mp4"));
            let mut bytes = Vec::new();
            live.into_reader().read_to_end(&mut bytes).unwrap();
            let has = |tag: &[u8]| bytes.windows(4).any(|w| w == tag);
            assert!(has(b"ftyp") && has(b"moof") && has(b"avc1") && has(b"mp4a"), "fragmented MP4 with H.264 and AAC");
        }
        withdraw(Some(&base));
        assert!(ureq::get(&format!("{base}/file")).call().is_err(), "nothing is served once withdrawn");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_conversion_starts_where_asked_and_is_streamed_as_fragmented_mp4() {
        let args = convert_args(Path::new("film.mkv"), 61.5, true).unwrap();
        let at = |flag: &str| args.iter().position(|a| a == flag).map(|i| args[i + 1].as_str());
        assert_eq!(at("-ss"), Some("61.500"));
        assert_eq!(at("-c:v"), Some("copy"));
        assert_eq!(at("-c:a"), Some("aac"));
        assert_eq!(at("-movflags"), Some("frag_keyframe+empty_moov+default_base_moof"));
        assert_eq!(args.last().map(String::as_str), Some("pipe:1"));
        assert!(args.iter().position(|a| a == "-ss") < args.iter().position(|a| a == "-i"));
        assert!(convert_args(Path::new("film.mkv"), 0.0, true).unwrap().iter().all(|a| a != "-ss"));
    }
}
